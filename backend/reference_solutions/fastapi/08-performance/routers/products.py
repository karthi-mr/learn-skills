"""Product, cursor and search endpoints."""

import base64
import json
from typing import Annotated

from cache import CACHE_TTL
from deps import Products, RateLimiter
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from schemas import PriceUpdate

router = APIRouter()


@router.get("/health")
def health(p: Products):
    return {"status": "ok", "products_loaded": len(p)}


@router.get("/products")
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


@router.get("/products/cursor")
def by_cursor(p: Products, limit: Annotated[int, Query(ge=1, le=100)] = 20, cursor: str | None = None):
    after = _dec(cursor) if cursor else 0
    rows = [x for _, x in sorted(p.items()) if x["id"] > after][: limit + 1]
    items = rows[:limit]
    return {"items": items, "next_cursor": _enc(items[-1]["id"]) if len(rows) > limit else None}


@router.get("/products/{product_id}")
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


@router.put("/products/{product_id}")
def update_product(product_id: int, body: PriceUpdate, request: Request, p: Products):
    if product_id not in p:
        raise HTTPException(404, "Product not found")
    p[product_id]["price"] = body.price
    request.app.state.cache.delete(f"product:v1:{product_id}")
    return p[product_id]


@router.get("/search", dependencies=[Depends(RateLimiter(5, 60))])
def search(p: Products, q: str = ""):
    return [x for x in p.values() if q.lower() in x["name"].lower()]
