"""API Toolkit — reference solution."""
import base64
import binascii
import json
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


def encode_cursor(data: dict) -> str:
    raw = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> dict:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        data = json.loads(raw)
    except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
        raise ValueError("invalid cursor") from exc
    if not isinstance(data, dict):
        raise ValueError("invalid cursor")
    return data


def paginate(items: list[dict], limit: int, cursor: str | None = None) -> tuple[list[dict], str | None]:
    if limit < 1:
        raise ValueError("limit must be >= 1")
    after = decode_cursor(cursor).get("after") if cursor else None
    remaining = [x for x in items if after is None or x["id"] > after]
    page = remaining[:limit]
    next_cursor = encode_cursor({"after": page[-1]["id"]}) if len(remaining) > limit else None
    return page, next_cursor


def _directives(headers: dict[str, str]) -> dict[str, str | None]:
    value = next((v for k, v in headers.items() if k.lower() == "cache-control"), "")
    out: dict[str, str | None] = {}
    for part in value.split(","):
        part = part.strip().lower()
        if not part:
            continue
        name, _, arg = part.partition("=")
        out[name.strip()] = arg.strip().strip('"') if arg else None
    return out


def is_fresh(headers: dict[str, str], age_seconds: float) -> bool:
    d = _directives(headers)
    if "no-store" in d or "no-cache" in d:
        return False
    try:
        max_age = float(d["max-age"])
    except (KeyError, TypeError, ValueError):
        return False
    return age_seconds < max_age


def _strip_weak(tag: str) -> str:
    tag = tag.strip()
    return tag[2:] if tag.upper().startswith("W/") else tag


def etag_matches(if_none_match: str | None, etag: str) -> bool:
    if not if_none_match or not if_none_match.strip():
        return False
    if if_none_match.strip() == "*":
        return True
    current = _strip_weak(etag)
    return any(_strip_weak(t) == current for t in if_none_match.split(",") if t.strip())


def _segments(path: str) -> list[str]:
    if len(path) > 1:
        path = path.rstrip("/")
    return [s for s in path.split("/")][1:] if path != "/" else []


class Router:
    def __init__(self) -> None:
        self._routes: list[tuple[str, list[str], str]] = []

    def add(self, method: str, pattern: str, name: str) -> None:
        self._routes.append((method.upper(), _segments(pattern), name))

    @staticmethod
    def _match(pattern: list[str], parts: list[str]) -> dict[str, str] | None:
        if len(pattern) != len(parts):
            return None
        params: dict[str, str] = {}
        for p, s in zip(pattern, parts):
            if p.startswith("{") and p.endswith("}"):
                if not s:
                    return None
                params[p[1:-1]] = s
            elif p != s:
                return None
        return params

    def match(self, method: str, path: str) -> tuple[str, dict[str, str]] | None:
        parts = _segments(path)
        for m, pattern, name in self._routes:
            if m != method.upper():
                continue
            params = self._match(pattern, parts)
            if params is not None:
                return name, params
        return None

    def allowed_methods(self, path: str) -> list[str]:
        parts = _segments(path)
        return sorted({m for m, pattern, _ in self._routes if self._match(pattern, parts) is not None})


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
