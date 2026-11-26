"""Resilience Toolkit — reference solution."""
import math
import random
import threading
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


class CircuitOpenError(Exception):
    pass


class CircuitBreaker:
    def __init__(self, failure_threshold: int = 5, recovery_timeout: float = 30.0,
                 clock: Callable[[], float] = time.monotonic):
        self._threshold, self._recovery, self._clock = failure_threshold, recovery_timeout, clock
        self._state = "closed"
        self._failures = 0
        self._opened_at = 0.0

    @property
    def state(self) -> str:
        if self._state == "open" and self._clock() - self._opened_at >= self._recovery:
            return "half_open"
        return self._state

    def _open(self) -> None:
        self._state = "open"
        self._opened_at = self._clock()

    def call(self, fn: Callable[[], Any]) -> Any:
        state = self.state
        if state == "open":
            raise CircuitOpenError("circuit is open")
        try:
            result = fn()
        except Exception:
            if state == "half_open":
                self._open()
            else:
                self._failures += 1
                if self._failures >= self._threshold:
                    self._open()
            raise
        self._state = "closed"
        self._failures = 0
        return result


def retry(fn: Callable[[], Any], attempts: int = 3, base: float = 0.1, cap: float = 5.0,
          retry_on: tuple[type[BaseException], ...] = (Exception,),
          sleep: Callable[[float], None] = time.sleep, rng: random.Random | None = None) -> Any:
    if attempts < 1:
        raise ValueError("attempts must be >= 1")
    rng = rng or random
    for i in range(attempts):
        try:
            return fn()
        except retry_on:
            if i == attempts - 1:
                raise
            sleep(rng.uniform(0, min(cap, base * 2 ** i)))


class BulkheadFull(Exception):
    pass


class Bulkhead:
    def __init__(self, max_concurrent: int):
        self._max = max_concurrent
        self._active = 0
        self._lock = threading.Lock()

    def run(self, fn: Callable[[], Any]) -> Any:
        with self._lock:
            if self._active >= self._max:
                raise BulkheadFull("too many concurrent calls")
            self._active += 1
        try:
            return fn()
        finally:
            with self._lock:
                self._active -= 1

    @property
    def active(self) -> int:
        with self._lock:
            return self._active
