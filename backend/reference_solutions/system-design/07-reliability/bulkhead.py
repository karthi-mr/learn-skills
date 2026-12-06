"""Bulkheads."""

import threading
from typing import Any, Callable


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
