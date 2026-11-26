"""Snip — URL shortener service (reference solution)."""
import math
import threading
import time
from collections import OrderedDict, defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field, field_validator

BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
RATE_LIMIT, RATE_WINDOW = 10, 60.0
CACHE_SIZE = 10_000

app = FastAPI(title="Snip")


@dataclass
class Link:
    code: str
    url: str
    owner: str
    expires_at: float | None
    clicks: int = 0

    def expired(self, now: float) -> bool:
        return self.expires_at is not None and now >= self.expires_at


@dataclass
class Store:
    links: dict[str, Link] = field(default_factory=dict)
    by_owner_url: dict[tuple[str, str], str] = field(default_factory=dict)
    counter: int = 100_000
    lock: threading.Lock = field(default_factory=threading.Lock)


store = Store()
cache: OrderedDict[str, Link] = OrderedDict()          # read-through LRU in front of the store
requests_by_key: dict[str, deque] = defaultdict(deque)  # sliding-window log per API key


def base62(n: int) -> str:
    out = []
    while True:
        n, r = divmod(n, 62)
        out.append(BASE62[r])
        if n == 0:
            return "".join(reversed(out))


def api_key(x_api_key: Annotated[str | None, Header()] = None) -> str:
    if not x_api_key or not x_api_key.strip():
        raise HTTPException(401, "X-API-Key header required")
    return x_api_key


def rate_limited_key(key: Annotated[str, Depends(api_key)]) -> str:
    now = time.monotonic()
    log = requests_by_key[key]
    while log and log[0] <= now - RATE_WINDOW:
        log.popleft()
    if len(log) >= RATE_LIMIT:
        retry_after = max(1, math.ceil(log[0] + RATE_WINDOW - now))
        raise HTTPException(429, "rate limit exceeded", headers={"Retry-After": str(retry_after)})
    log.append(now)
    return key


class LinkIn(BaseModel):
    url: str = Field(max_length=2048)
    alias: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{3,30}$")
    ttl_seconds: int | None = Field(default=None, ge=0, le=31_536_000)

    @field_validator("url")
    @classmethod
    def http_url(cls, v: str) -> str:
        if not v.startswith(("http://", "https://")) or len(v) < 11 or " " in v:
            raise ValueError("url must be an http(s) URL")
        return v


def _out(link: Link, request: Request) -> dict:
    expires = (datetime.fromtimestamp(link.expires_at, tz=timezone.utc).isoformat()
               if link.expires_at is not None else None)
    return {"code": link.code, "short_url": f"{str(request.base_url).rstrip('/')}/{link.code}",
            "url": link.url, "expires_at": expires}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/links", status_code=201)
def create_link(body: LinkIn, request: Request, key: Annotated[str, Depends(rate_limited_key)]):
    now = time.time()
    expires = now + body.ttl_seconds if body.ttl_seconds is not None else None
    with store.lock:
        if body.alias:
            if body.alias in store.links:
                raise HTTPException(409, "alias already taken")
            link = Link(body.alias, body.url, key, expires)
            store.links[link.code] = link
            return _out(link, request)
        existing = store.by_owner_url.get((key, body.url))
        if existing and not store.links[existing].expired(now):
            return JSONResponse(_out(store.links[existing], request), status_code=200)
        while (code := base62(store.counter)) in store.links:
            store.counter += 1
        store.counter += 1
        link = Link(code, body.url, key, expires)
        store.links[code] = link
        store.by_owner_url[(key, body.url)] = code
        return _out(link, request)


def _lookup(code: str) -> tuple[Link | None, str]:
    if code in cache:
        cache.move_to_end(code)
        return cache[code], "HIT"
    link = store.links.get(code)
    if link is not None:
        cache[code] = link
        if len(cache) > CACHE_SIZE:
            cache.popitem(last=False)
    return link, "MISS"


@app.get("/api/links/{code}/stats")
def stats(code: str, key: Annotated[str, Depends(api_key)]):
    link = store.links.get(code)
    if link is None:
        raise HTTPException(404, "unknown code")
    if link.owner != key:
        raise HTTPException(403, "not your link")
    return {"code": link.code, "url": link.url, "clicks": link.clicks}


@app.get("/{code}")
def redirect(code: str):
    link, cache_status = _lookup(code)
    if link is None:
        raise HTTPException(404, "unknown code")
    if link.expired(time.time()):
        cache.pop(code, None)
        return Response(status_code=410, headers={"X-Cache": cache_status})
    link.clicks += 1                      # in production: emit an event, aggregate asynchronously
    return RedirectResponse(link.url, status_code=302, headers={"X-Cache": cache_status})
