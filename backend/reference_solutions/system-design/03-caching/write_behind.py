"""A write-behind counter."""

import threading
from typing import Any, Callable, Hashable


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
