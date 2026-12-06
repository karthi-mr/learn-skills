"""A partitioned log."""

import zlib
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
