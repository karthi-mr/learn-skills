"""A DNS cache with TTLs."""

import time
from typing import Any, Callable


class DnsCache:
    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self._records: dict[str, tuple[str, float]] = {}

    def put(self, name: str, ip: str, ttl: float) -> None:
        self._records[name.lower()] = (ip, self._clock() + ttl)

    def get(self, name: str) -> str | None:
        key = name.lower()
        record = self._records.get(key)
        if record is None:
            return None
        ip, expires = record
        if self._clock() >= expires:
            del self._records[key]
            return None
        return ip
