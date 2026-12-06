"""Shared dependencies: products and the rate limiter."""

import time
from collections import defaultdict, deque
from typing import Annotated

from fastapi import Depends, HTTPException, Request


def products(request: Request) -> dict[int, dict]:
    return request.app.state.products


Products = Annotated[dict, Depends(products)]


class RateLimiter:
    def __init__(self, limit: int, window: int):
        self.limit, self.window = limit, window
        self.hits: dict[str, deque] = defaultdict(deque)

    def __call__(self, request: Request):
        key = request.client.host if request.client else "anon"
        now = time.monotonic()
        q = self.hits[key]
        while q and q[0] <= now - self.window:
            q.popleft()
        if len(q) >= self.limit:
            raise HTTPException(429, "Rate limit exceeded", headers={"Retry-After": str(int(self.window - (now - q[0])) + 1)})
        q.append(now)
