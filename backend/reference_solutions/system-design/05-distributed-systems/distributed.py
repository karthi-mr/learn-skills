"""Distributed Primitives — reference solution."""
from collections import OrderedDict
from typing import Any, Callable


class LamportClock:
    def __init__(self) -> None:
        self._t = 0

    @property
    def time(self) -> int:
        return self._t

    def tick(self) -> int:
        self._t += 1
        return self._t

    def receive(self, timestamp: int) -> int:
        self._t = max(self._t, timestamp) + 1
        return self._t


class VectorClock:
    def __init__(self, counters: dict[str, int] | None = None):
        self._c = {k: v for k, v in (counters or {}).items() if v}

    def increment(self, node: str) -> "VectorClock":
        c = dict(self._c)
        c[node] = c.get(node, 0) + 1
        return VectorClock(c)

    def merge(self, other: "VectorClock") -> "VectorClock":
        keys = set(self._c) | set(other._c)
        return VectorClock({k: max(self._c.get(k, 0), other._c.get(k, 0)) for k in keys})

    def compare(self, other: "VectorClock") -> str:
        keys = set(self._c) | set(other._c)
        le = all(self._c.get(k, 0) <= other._c.get(k, 0) for k in keys)
        ge = all(self._c.get(k, 0) >= other._c.get(k, 0) for k in keys)
        if le and ge:
            return "equal"
        if le:
            return "before"
        if ge:
            return "after"
        return "concurrent"

    def as_dict(self) -> dict[str, int]:
        return dict(self._c)


class RaftVoter:
    def __init__(self, current_term: int = 0, last_log_index: int = 0, last_log_term: int = 0):
        self._term = current_term
        self._voted_for: str | None = None
        self._last_index = last_log_index
        self._last_term = last_log_term

    @property
    def current_term(self) -> int:
        return self._term

    @property
    def voted_for(self) -> str | None:
        return self._voted_for

    def request_vote(self, term: int, candidate: str, last_log_index: int, last_log_term: int) -> tuple[int, bool]:
        if term < self._term:
            return self._term, False
        if term > self._term:
            self._term = term
            self._voted_for = None
        up_to_date = last_log_term > self._last_term or (
            last_log_term == self._last_term and last_log_index >= self._last_index)
        if self._voted_for in (None, candidate) and up_to_date:
            self._voted_for = candidate
            return self._term, True
        return self._term, False


def majority(n: int) -> int:
    if n < 1:
        raise ValueError("n must be >= 1")
    return n // 2 + 1


class StaleTokenError(Exception):
    pass


class FencedStorage:
    def __init__(self) -> None:
        self._highest = None
        self._data: dict[str, Any] = {}

    def write(self, token: int, key: str, value: Any) -> None:
        if self._highest is not None and token < self._highest:
            raise StaleTokenError(f"token {token} < {self._highest}")
        self._highest = token
        self._data[key] = value

    def read(self, key: str) -> Any:
        return self._data.get(key)


def run_saga(steps: list[tuple[str, Callable[[], Any], Callable[[], Any]]]) -> dict:
    completed: list[tuple[str, Callable[[], Any]]] = []
    failed_step = None
    for name, action, compensation in steps:
        try:
            action()
        except Exception:
            failed_step = name
            break
        completed.append((name, compensation))
    result = {"status": "completed", "completed": [n for n, _ in completed], "compensated": [],
              "failed_step": failed_step, "failed_compensations": []}
    if failed_step is None:
        return result
    result["status"] = "compensated"
    for name, compensation in reversed(completed):
        try:
            compensation()
            result["compensated"].append(name)
        except Exception:
            result["failed_compensations"].append(name)
    return result


class IdempotentConsumer:
    def __init__(self, window: int = 10_000):
        self._window = window
        self._seen: OrderedDict[str, None] = OrderedDict()

    def process(self, message_id: str, handler: Callable[[], Any]) -> bool:
        if message_id in self._seen:
            return False
        handler()
        self._seen[message_id] = None
        while len(self._seen) > self._window:
            self._seen.popitem(last=False)
        return True
