"""A circuit breaker."""

import time
from typing import Any, Callable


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
