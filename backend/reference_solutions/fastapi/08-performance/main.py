import base64
import json
import os
import time
import uuid
from collections import Counter, defaultdict, deque
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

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


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.products = {
        i: {"id": i, "name": f"Product {i}", "price": round(i * 1.5, 2), "category": ["books", "games", "music"][(i - 1) % 3]}
        for i in range(1, 51)
    }
    app.state.cache = make_cache()
    app.state.jobs = {}
    yield


app = FastAPI(title="High-Performance Catalog API", lifespan=lifespan)


def products(request: Request) -> dict[int, dict]:
    return request.app.state.products


Products = Annotated[dict, Depends(products)]


@app.get("/health")
def health(p: Products):
    return {"status": "ok", "products_loaded": len(p)}


@app.get("/products")
def list_products(
    p: Products,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
    category: str | None = None,
):
    rows = [x for _, x in sorted(p.items()) if category is None or x["category"] == category]
    return {"items": rows[offset : offset + limit], "total": len(rows), "limit": limit, "offset": offset}


def _enc(i: int) -> str:
    return base64.urlsafe_b64encode(json.dumps({"id": i}).encode()).decode()


def _dec(c: str) -> int:
    try:
        return int(json.loads(base64.urlsafe_b64decode(c.encode()))["id"])
    except Exception:
        raise HTTPException(400, "Invalid cursor")


@app.get("/products/cursor")
def by_cursor(p: Products, limit: Annotated[int, Query(ge=1, le=100)] = 20, cursor: str | None = None):
    after = _dec(cursor) if cursor else 0
    rows = [x for _, x in sorted(p.items()) if x["id"] > after][: limit + 1]
    items = rows[:limit]
    return {"items": items, "next_cursor": _enc(items[-1]["id"]) if len(rows) > limit else None}


@app.get("/products/{product_id}")
def get_product(product_id: int, request: Request, response: Response, p: Products):
    cache = request.app.state.cache
    key = f"product:v1:{product_id}"
    if (hit := cache.get(key)) is not None:
        response.headers["X-Cache"] = "HIT"
        return json.loads(hit)
    if product_id not in p:
        raise HTTPException(404, "Product not found")
    cache.set(key, json.dumps(p[product_id]), ex=CACHE_TTL)
    response.headers["X-Cache"] = "MISS"
    return p[product_id]


class PriceUpdate(BaseModel):
    price: float = Field(gt=0)


@app.put("/products/{product_id}")
def update_product(product_id: int, body: PriceUpdate, request: Request, p: Products):
    if product_id not in p:
        raise HTTPException(404, "Product not found")
    p[product_id]["price"] = body.price
    request.app.state.cache.delete(f"product:v1:{product_id}")
    return p[product_id]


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


@app.get("/search", dependencies=[Depends(RateLimiter(5, 60))])
def search(p: Products, q: str = ""):
    return [x for x in p.values() if q.lower() in x["name"].lower()]


def build_report(jobs: dict, job_id: str, items: list[dict]):
    jobs[job_id]["status"] = "running"
    jobs[job_id].update(status="done", result={"total_products": len(items), "by_category": dict(Counter(x["category"] for x in items))})


@app.post("/reports", status_code=202)
def create_report(request: Request, background: BackgroundTasks, p: Products):
    job_id = uuid.uuid4().hex
    jobs = request.app.state.jobs
    jobs[job_id] = {"job_id": job_id, "status": "pending", "result": None}
    background.add_task(build_report, jobs, job_id, list(p.values()))
    return {"job_id": job_id}


@app.get("/jobs/{job_id}")
def job_status(job_id: str, request: Request):
    job = request.app.state.jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Unknown job")
    return job
