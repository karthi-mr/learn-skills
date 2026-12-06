"""The cache-aside pattern."""

from typing import Any, Callable, Hashable
from eviction import LRUCache, _MISSING


class CacheAside:
    def __init__(self, cache: LRUCache, loader: Callable[[Hashable], Any], ttl: float | None = None):
        self._cache, self._loader, self._ttl = cache, loader, ttl

    def get(self, key: Hashable) -> Any:
        value = self._cache.get(key, _MISSING)
        if value is not _MISSING:
            return value
        value = self._loader(key)
        if value is not None:
            self._cache.put(key, value, ttl=self._ttl)
        return value

    def invalidate(self, key: Hashable) -> None:
        self._cache.delete(key)
