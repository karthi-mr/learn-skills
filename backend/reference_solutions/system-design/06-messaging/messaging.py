"""Message Broker Lab — reference solution."""
import zlib
from collections import deque
from typing import Any, Callable


class PartitionedLog:
    def __init__(self, partitions: int):
        if partitions < 1:
            raise ValueError("partitions must be >= 1")
        self._parts: list[list[Any]] = [[] for _ in range(partitions)]
        self._rr = 0

    @property
    def partitions(self) -> int:
        return len(self._parts)

    def publish(self, key: str | None, value: Any) -> tuple[int, int]:
        if key is None:
            p = self._rr % len(self._parts)
            self._rr += 1
        else:
            p = zlib.crc32(key.encode()) % len(self._parts)
        self._parts[p].append(value)
        return p, len(self._parts[p]) - 1

    def read(self, partition: int, offset: int, max_messages: int = 100) -> list[tuple[int, Any]]:
        chunk = self._parts[partition][offset:offset + max_messages]
        return [(offset + i, v) for i, v in enumerate(chunk)]

    def end_offset(self, partition: int) -> int:
        return len(self._parts[partition])


def range_assign(members: list[str], partitions: int) -> dict[str, list[int]]:
    ordered = sorted(members)
    per, extra = divmod(partitions, len(ordered))
    out, start = {}, 0
    for i, m in enumerate(ordered):
        take = per + (1 if i < extra else 0)
        out[m] = list(range(start, start + take))
        start += take
    return out


class ConsumerGroup:
    def __init__(self, log: PartitionedLog, members: list[str]):
        self._log = log
        self._committed = [0] * log.partitions
        self.set_members(members)

    def set_members(self, members: list[str]) -> None:
        self._assignment = range_assign(members, self._log.partitions)

    def assignment(self, member: str) -> list[int]:
        return list(self._assignment.get(member, []))

    def poll(self, member: str, max_per_partition: int = 100) -> list[tuple[int, int, Any]]:
        out = []
        for p in self.assignment(member):
            for offset, value in self._log.read(p, self._committed[p], max_per_partition):
                out.append((p, offset, value))
        return out

    def commit(self, partition: int, next_offset: int) -> None:
        self._committed[partition] = max(self._committed[partition], next_offset)

    def lag(self) -> int:
        return sum(self._log.end_offset(p) - c for p, c in enumerate(self._committed))


def backoff_delays(base: float, factor: float, max_delay: float, attempts: int) -> list[float]:
    return [min(max_delay, base * factor ** i) for i in range(attempts)]


def process_with_retries(messages: list[Any], handler: Callable[[Any], Any], max_attempts: int = 3
                         ) -> tuple[list[Any], list[tuple[Any, str]]]:
    ok, dead = [], []
    for m in messages:
        last_error = None
        for _ in range(max_attempts):
            try:
                handler(m)
                ok.append(m)
                break
            except Exception as exc:
                last_error = exc
        else:
            dead.append((m, str(last_error)))
    return ok, dead


class BoundedQueue:
    def __init__(self, capacity: int, policy: str = "reject"):
        if capacity < 1:
            raise ValueError("capacity must be >= 1")
        if policy not in ("reject", "drop_oldest"):
            raise ValueError(f"unknown policy {policy!r}")
        self._q: deque = deque()
        self._capacity, self._policy, self._dropped = capacity, policy, 0

    def put(self, item: Any) -> bool:
        if len(self._q) >= self._capacity:
            self._dropped += 1
            if self._policy == "reject":
                return False
            self._q.popleft()
        self._q.append(item)
        return True

    def get(self) -> Any:
        if not self._q:
            raise IndexError("queue is empty")
        return self._q.popleft()

    def __len__(self) -> int:
        return len(self._q)

    @property
    def dropped(self) -> int:
        return self._dropped


class InsufficientFunds(Exception):
    pass


def _apply(balance: int, event: dict) -> int:
    if event["type"] == "deposited":
        return balance + event["amount"]
    if event["type"] == "withdrawn":
        return balance - event["amount"]
    return balance


class Account:
    def __init__(self, events: list[dict] | None = None):
        self._events = [dict(e) for e in (events or [])]
        self._balance = 0
        for e in self._events:
            self._balance = _apply(self._balance, e)

    def _append(self, event: dict) -> None:
        self._events.append(event)
        self._balance = _apply(self._balance, event)

    def deposit(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._append({"type": "deposited", "amount": amount})

    def withdraw(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        if amount > self._balance:
            raise InsufficientFunds(f"balance {self._balance} < {amount}")
        self._append({"type": "withdrawn", "amount": amount})

    @property
    def balance(self) -> int:
        return self._balance

    @property
    def events(self) -> list[dict]:
        return [dict(e) for e in self._events]

    def balance_at(self, version: int) -> int:
        balance = 0
        for e in self._events[:version]:
            balance = _apply(balance, e)
        return balance
