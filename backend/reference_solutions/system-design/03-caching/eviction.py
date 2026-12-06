"""Eviction policies: LRU, LFU."""

import time
from collections import OrderedDict, defaultdict
from typing import Any, Callable, Hashable


_MISSING = object()


class LRUCache:
    def __init__(self, capacity: int, clock: Callable[[], float] = time.monotonic):
        if capacity < 1:
            raise ValueError("capacity must be >= 1")
        self._capacity = capacity
        self._clock = clock
        self._data: OrderedDict[Hashable, tuple[Any, float | None]] = OrderedDict()
        self._hits = self._misses = 0

    def get(self, key: Hashable, default: Any = None) -> Any:
        entry = self._data.get(key, _MISSING)
        if entry is not _MISSING:
            value, expires = entry
            if expires is None or self._clock() < expires:
                self._hits += 1
                self._data.move_to_end(key)
                return value
            del self._data[key]
        self._misses += 1
        return default

    def put(self, key: Hashable, value: Any, ttl: float | None = None) -> None:
        expires = None if ttl is None else self._clock() + ttl
        self._data[key] = (value, expires)
        self._data.move_to_end(key)
        while len(self._data) > self._capacity:
            self._data.popitem(last=False)

    def delete(self, key: Hashable) -> bool:
        return self._data.pop(key, _MISSING) is not _MISSING

    def __len__(self) -> int:
        return len(self._data)

    @property
    def hits(self) -> int:
        return self._hits

    @property
    def misses(self) -> int:
        return self._misses

    def hit_ratio(self) -> float:
        total = self._hits + self._misses
        return self._hits / total if total else 0.0


class LFUCache:
    """O(1) LFU: buckets of keys per frequency, each bucket ordered by recency."""

    def __init__(self, capacity: int):
        if capacity < 1:
            raise ValueError("capacity must be >= 1")
        self._capacity = capacity
        self._values: dict[Hashable, Any] = {}
        self._freq: dict[Hashable, int] = {}
        self._buckets: defaultdict[int, OrderedDict] = defaultdict(OrderedDict)
        self._min = 0

    def _touch(self, key: Hashable) -> None:
        f = self._freq[key]
        del self._buckets[f][key]
        if not self._buckets[f]:
            del self._buckets[f]
            if self._min == f:
                self._min = f + 1
        self._freq[key] = f + 1
        self._buckets[f + 1][key] = None

    def get(self, key: Hashable, default: Any = None) -> Any:
        if key not in self._values:
            return default
        self._touch(key)
        return self._values[key]

    def put(self, key: Hashable, value: Any) -> None:
        if key in self._values:
            self._values[key] = value
            self._touch(key)
            return
        if len(self._values) >= self._capacity:
            victim, _ = self._buckets[self._min].popitem(last=False)
            if not self._buckets[self._min]:
                del self._buckets[self._min]
            del self._values[victim], self._freq[victim]
        self._values[key] = value
        self._freq[key] = 1
        self._buckets[1][key] = None
        self._min = 1

    def __len__(self) -> int:
        return len(self._values)
