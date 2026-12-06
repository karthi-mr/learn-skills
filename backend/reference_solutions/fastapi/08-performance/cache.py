"""The cache and its factory."""

import os
import time

CACHE_TTL = 300


class MemoryCache:
    """Tiny Redis-like cache used when REDIS_URL is not configured."""

    def __init__(self):
        self.data: dict[str, tuple[str, float]] = {}

    def get(self, key):
        item = self.data.get(key)
        if not item or item[1] < time.monotonic():
            self.data.pop(key, None)
            return None
        return item[0]

    def set(self, key, value, ex):
        self.data[key] = (value, time.monotonic() + ex)

    def delete(self, key):
        self.data.pop(key, None)


def make_cache():
    url = os.getenv("REDIS_URL")
    if url:
        import redis
        return redis.from_url(url, decode_responses=True)
    return MemoryCache()
