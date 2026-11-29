"""Tiny in-memory sliding-window rate limiter (per process) for brute-force-sensitive endpoints."""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, window_seconds: float, action: str | None = None) -> None:
        """Record one attempt for `key`; raise 429 if more than `limit` happened within the window.
        `action` says what was limited ("You've run code 60 times in the last minute"), so the message isn't
        mistaken for a login problem; without it the message speaks of attempts."""
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                retry = max(1, math.ceil(hits[0] + window_seconds - now))
                wait = f"{retry // 60 + 1} minutes" if retry > 60 else f"{retry} second{'' if retry == 1 else 's'}"
                raise HTTPException(
                    status.HTTP_429_TOO_MANY_REQUESTS,
                    f"{action} — please wait {wait}, then try again." if action
                    else f"Too many attempts — please wait {wait} and try again.",
                    headers={"Retry-After": str(retry)},
                )
            hits.append(now)
            if len(self._hits) > 50_000:  # keep memory bounded under abuse
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= now - 3600]:
                    del self._hits[k]

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)


limiter = SlidingWindowLimiter()


def client_ip(request: Request) -> str:
    """The client's IP. nginx overwrites X-Forwarded-For with the real address and uvicorn's
    --proxy-headers puts it in request.client, so it can't be spoofed by the browser."""
    return request.client.host if request.client else "unknown"
