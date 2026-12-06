"""Idempotency keys."""

import time
from typing import Any, Callable


class IdempotencyConflict(Exception):
    pass


class IdempotencyStore:
    def __init__(self, clock: Callable[[], float] = time.monotonic, ttl: float = 24 * 3600):
        self._clock = clock
        self._ttl = ttl
        self._entries: dict[str, tuple[Any, Any, float]] = {}

    def execute(self, key: str, request: Any, handler: Callable[[], Any]) -> Any:
        now = self._clock()
        entry = self._entries.get(key)
        if entry is not None and now >= entry[2]:
            del self._entries[key]
            entry = None
        if entry is not None:
            stored_request, result, _ = entry
            if stored_request != request:
                raise IdempotencyConflict(f"key {key!r} was used with a different request")
            return result
        result = handler()
        self._entries[key] = (request, result, now + self._ttl)
        return result
