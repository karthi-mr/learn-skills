"""A bounded queue (back-pressure)."""

from collections import deque
from typing import Any, Callable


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
