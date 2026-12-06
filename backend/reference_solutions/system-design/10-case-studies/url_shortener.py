"""A URL shortener."""

import re
from collections import defaultdict


BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"


_ALIAS = re.compile(r"[A-Za-z0-9_-]{3,30}")


def _base62(n: int) -> str:
    out = []
    while True:
        n, r = divmod(n, 62)
        out.append(BASE62[r])
        if n == 0:
            return "".join(reversed(out))


class UrlShortener:
    def __init__(self, start: int = 100_000):
        self._next = start
        self._links: dict[str, tuple[str, float | None]] = {}
        self._by_url: dict[str, str] = {}
        self._clicks: dict[str, int] = defaultdict(int)

    def _active(self, code: str, now: float) -> bool:
        link = self._links.get(code)
        return link is not None and (link[1] is None or now < link[1])

    def shorten(self, url: str, alias: str | None = None, ttl: float | None = None, now: float = 0) -> str:
        if not url.startswith(("http://", "https://")):
            raise ValueError("url must start with http:// or https://")
        expires = None if ttl is None else now + ttl
        if alias is not None:
            if not _ALIAS.fullmatch(alias):
                raise ValueError("alias must be 3-30 characters of letters, digits, _ or -")
            if alias in self._links:
                raise ValueError("alias already in use")
            self._links[alias] = (url, expires)
            return alias
        existing = self._by_url.get(url)
        if existing and self._active(existing, now):
            return existing
        code = _base62(self._next)
        self._next += 1
        self._links[code] = (url, expires)
        self._by_url[url] = code
        return code

    def resolve(self, code: str, now: float = 0) -> str | None:
        if not self._active(code, now):
            return None
        self._clicks[code] += 1
        return self._links[code][0]

    def clicks(self, code: str) -> int:
        return self._clicks.get(code, 0)
