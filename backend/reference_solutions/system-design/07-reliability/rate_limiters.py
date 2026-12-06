"""Rate limiters: token bucket, sliding windows."""

import math
import time
from collections import deque
from typing import Any, Callable


class TokenBucket:
    def __init__(self, capacity: float, rate: float, clock: Callable[[], float] = time.monotonic):
        if capacity <= 0 or rate < 0:
            raise ValueError("capacity must be > 0 and rate >= 0")
        self._capacity, self._rate, self._clock = capacity, rate, clock
        self._tokens = float(capacity)
        self._last = clock()

    def _refill(self) -> None:
        now = self._clock()
        self._tokens = min(self._capacity, self._tokens + (now - self._last) * self._rate)
        self._last = now

    def allow(self, cost: float = 1) -> bool:
        self._refill()
        if self._tokens >= cost:
            self._tokens -= cost
            return True
        return False

    @property
    def tokens(self) -> float:
        self._refill()
        return self._tokens


class SlidingWindowLog:
    def __init__(self, limit: int, window: float, clock: Callable[[], float] = time.monotonic):
        self._limit, self._window, self._clock = limit, window, clock
        self._log: deque[float] = deque()

    def allow(self) -> bool:
        now = self._clock()
        while self._log and self._log[0] <= now - self._window:
            self._log.popleft()
        if len(self._log) < self._limit:
            self._log.append(now)
            return True
        return False


class SlidingWindowCounter:
    def __init__(self, limit: int, window: float, clock: Callable[[], float] = time.monotonic):
        self._limit, self._window, self._clock = limit, window, clock
        self._counts: dict[int, int] = {}

    def allow(self) -> bool:
        now = self._clock()
        current = math.floor(now / self._window)
        elapsed = now - current * self._window
        previous = self._counts.get(current - 1, 0)
        count = self._counts.get(current, 0)
        self._counts = {k: v for k, v in self._counts.items() if k >= current - 1}
        estimate = previous * (1 - elapsed / self._window) + count
        if estimate + 1 <= self._limit:
            self._counts[current] = count + 1
            return True
        return False
