"""Sliding-window rate limiter for brute-force-sensitive and expensive endpoints.

Limits with a window of PERSIST_FROM seconds or more (sign-up, login, password reset, verification emails, project
submissions…) are kept in the database once `use_database` is called at start-up, so a restart doesn't reset them and
every server process shares them. Shorter ones (requests per minute while running code) stay in this process's memory:
writing a row for each would cost more than it protects.
"""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, status

PERSIST_FROM = 300            # seconds: windows this long or longer go to the database
KEEP = timedelta(days=1)      # rows older than this are deleted (every window is shorter)


def _too_many(retry: float, action: str | None) -> HTTPException:
    retry = max(1, math.ceil(retry))
    wait = f"{retry // 60 + 1} minutes" if retry > 60 else f"{retry} second{'' if retry == 1 else 's'}"
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"{action} — please wait {wait}, then try again." if action
        else f"Too many attempts — please wait {wait} and try again.",
        headers={"Retry-After": str(retry)},
    )


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._engine = None
        self._writes = 0

    def use_database(self, engine) -> None:
        """Keep the long-window limits in the rate_limit_hits table (called at start-up)."""
        self._engine = engine

    def hit(self, key: str, limit: int, window_seconds: float, action: str | None = None) -> None:
        """Record one attempt for `key`; raise 429 if more than `limit` happened within the window.
        `action` says what was limited ("You've run code 60 times in the last minute"), so the message isn't
        mistaken for a login problem; without it the message speaks of attempts."""
        if self._engine is not None and window_seconds >= PERSIST_FROM:
            self._hit_db(key[:200], limit, window_seconds, action)
            return
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                raise _too_many(hits[0] + window_seconds - now, action)
            hits.append(now)
            if len(self._hits) > 50_000:  # keep memory bounded under abuse
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= now - 3600]:
                    del self._hits[k]

    def _hit_db(self, key: str, limit: int, window_seconds: float, action: str | None) -> None:
        from sqlalchemy import delete, func, insert, select, text

        from .models import RateLimitHit
        now = datetime.now(UTC)
        since = now - timedelta(seconds=window_seconds)
        with self._engine.begin() as conn:
            if conn.dialect.name == "postgresql":     # one request per key at a time, so two can't both slip under
                conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": key})
            count, first = conn.execute(select(func.count(), func.min(RateLimitHit.at))
                                        .where(RateLimitHit.key == key, RateLimitHit.at > since)).one()
            if count >= limit:
                first = first.replace(tzinfo=UTC) if first.tzinfo is None else first
                raise _too_many((first - since).total_seconds(), action)
            conn.execute(insert(RateLimitHit).values(key=key, at=now))
            self._writes += 1
            if self._writes % 500 == 0:
                conn.execute(delete(RateLimitHit).where(RateLimitHit.at < now - KEEP))

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)
        if self._engine is not None:
            from sqlalchemy import delete

            from .models import RateLimitHit
            with self._engine.begin() as conn:
                conn.execute(delete(RateLimitHit).where(RateLimitHit.key == key[:200]))

    def prune(self) -> int:
        if self._engine is None:
            return 0
        from sqlalchemy import delete

        from .models import RateLimitHit
        with self._engine.begin() as conn:
            return conn.execute(delete(RateLimitHit).where(RateLimitHit.at < datetime.now(UTC) - KEEP)).rowcount or 0


limiter = SlidingWindowLimiter()


def client_ip(request: Request) -> str:
    """The client's IP. nginx overwrites X-Forwarded-For with the real address and uvicorn's
    --proxy-headers puts it in request.client, so it can't be spoofed by the browser."""
    return request.client.host if request.client else "unknown"
