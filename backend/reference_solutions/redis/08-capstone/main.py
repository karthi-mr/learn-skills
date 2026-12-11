"""HTTP layer of the flash-sale API: parse requests, call store.py, map results to status codes."""
import time

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

import store

app = FastAPI(title="Flash-Sale API")


class ProductIn(BaseModel):
    sku: str = Field(min_length=1)
    name: str = Field(min_length=1)
    price_cents: int = Field(gt=0)
    stock: int = Field(ge=0)


class OrderIn(BaseModel):
    sku: str = Field(min_length=1)
    qty: int = Field(ge=1, le=10)


@app.get("/health")
def health():
    store.r.ping()
    return {"redis": "ok"}


@app.post("/products", status_code=201)
def create_product(body: ProductIn):
    product = store.create_product(body.sku, body.name, body.price_cents, body.stock)
    if product is None:
        raise HTTPException(409, "product already exists")
    return product


@app.get("/products/{sku}")
def read_product(sku: str):
    product = store.get_product(sku)
    if product is None:
        raise HTTPException(404, "product not found")
    return product


@app.post("/orders", status_code=201)
def create_order(body: OrderIn, x_user: str | None = Header(default=None)):
    if not x_user:
        raise HTTPException(401, "X-User header required")
    if not store.r.exists(f"product:{body.sku}"):
        raise HTTPException(404, "product not found")
    wait = store.rate_limit(x_user, time.time())
    if wait:
        return JSONResponse({"detail": "too many orders"}, status_code=429, headers={"Retry-After": str(wait)})
    try:
        return store.place_order(x_user, body.sku, body.qty)
    except KeyError:
        raise HTTPException(404, "product not found") from None
    except store.SoldOut:
        raise HTTPException(409, "sold out") from None


@app.get("/users/{user}/orders")
def orders_of(user: str):
    return store.user_orders(user)


@app.get("/leaderboard")
def leaderboard(limit: int = 10):
    return store.leaderboard(limit)


@app.get("/trending")
def trending(limit: int = 10):
    return store.trending(limit)


@app.get("/events")
def events(count: int = 10):
    return store.recent_events(count)
