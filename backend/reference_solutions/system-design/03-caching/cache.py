"""Cache Engine — reference solution."""
import random
import threading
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


class _Call:
    def __init__(self) -> None:
        self.done = threading.Event()
        self.result: Any = None
        self.error: BaseException | None = None


class SingleFlight:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._calls: dict[Hashable, _Call] = {}

    def do(self, key: Hashable, fn: Callable[[], Any]) -> Any:
        with self._lock:
            call = self._calls.get(key)
            leader = call is None
            if leader:
                call = self._calls[key] = _Call()
        if leader:
            try:
                call.result = fn()
            except BaseException as exc:          # shared with every waiter
                call.error = exc
            finally:
                with self._lock:
                    del self._calls[key]
                call.done.set()
        else:
            call.done.wait()
        if call.error is not None:
            raise call.error
        return call.result


def jittered_ttl(base: float, jitter: float = 0.1, rng: random.Random | None = None) -> float:
    if base <= 0 or not 0 <= jitter < 1:
        raise ValueError("need base > 0 and 0 <= jitter < 1")
    return (rng or random).uniform(base * (1 - jitter), base * (1 + jitter))


class WriteBehindCounter:
    def __init__(self, flush_fn: Callable[[dict], None], max_keys: int = 1000):
        self._flush_fn = flush_fn
        self._max_keys = max_keys
        self._pending: dict[Hashable, int] = {}
        self._lock = threading.Lock()

    def incr(self, key: Hashable, n: int = 1) -> None:
        with self._lock:
            self._pending[key] = self._pending.get(key, 0) + n
            full = len(self._pending) >= self._max_keys
        if full:
            self.flush()

    def flush(self) -> int:
        with self._lock:
            batch, self._pending = self._pending, {}
        if not batch:
            return 0
        try:
            self._flush_fn(dict(batch))
        except BaseException:
            with self._lock:                       # put everything back, merged with newer increments
                for k, v in batch.items():
                    self._pending[k] = self._pending.get(k, 0) + v
            raise
        return len(batch)

    def pending(self) -> dict:
        with self._lock:
            return dict(self._pending)
