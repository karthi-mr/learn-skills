"""All Redis logic for the flash-sale API — no FastAPI imports here. See the brief for keys and rules."""
import json  # noqa: F401 - kept from the starter
import math
import uuid

from redis.exceptions import WatchError

from conn import get_client

r = get_client()
RATE_LIMIT = 3          # orders
RATE_WINDOW = 60        # seconds


class SoldOut(Exception):
    pass


def _product(sku: str, data: dict, stock, views) -> dict:
    return {"sku": sku, "name": data["name"], "price_cents": int(data["price_cents"]),
            "stock": int(stock or 0), "views": int(views or 0)}


def create_product(sku: str, name: str, price_cents: int, stock: int) -> dict | None:
    if r.exists(f"product:{sku}"):
        return None
    pipe = r.pipeline(transaction=True)
    pipe.hset(f"product:{sku}", mapping={"name": name, "price_cents": price_cents})
    pipe.set(f"stock:{sku}", stock)
    pipe.execute()
    return {"sku": sku, "name": name, "price_cents": price_cents, "stock": stock, "views": 0}


def get_product(sku: str) -> dict | None:
    data = r.hgetall(f"product:{sku}")
    if not data:
        return None
    pipe = r.pipeline()
    pipe.incr(f"product:{sku}:views")
    pipe.zincrby("trending", 1, sku)
    pipe.get(f"stock:{sku}")
    views, _, stock = pipe.execute()
    return _product(sku, data, stock, views)


def rate_limit(user: str, now: float) -> int:
    key = f"rl:orders:{user}"
    with r.pipeline() as pipe:
        while True:
            try:
                pipe.watch(key)
                counted = pipe.zrange(key, f"({now - RATE_WINDOW}", "+inf", byscore=True, withscores=True)
                if len(counted) >= RATE_LIMIT:
                    pipe.unwatch()
                    oldest = counted[0][1]
                    return max(1, math.ceil(oldest + RATE_WINDOW - now))
                pipe.multi()
                pipe.zremrangebyscore(key, "-inf", now - RATE_WINDOW)
                pipe.zadd(key, {f"{now}:{uuid.uuid4().hex}": now})
                pipe.expire(key, RATE_WINDOW)
                pipe.execute()
                return 0
            except WatchError:
                continue


def place_order(user: str, sku: str, qty: int) -> dict:
    data = r.hgetall(f"product:{sku}")
    if not data:
        raise KeyError(sku)
    price = int(data["price_cents"])
    total = price * qty
    stock_key = f"stock:{sku}"
    with r.pipeline() as pipe:
        while True:
            try:
                pipe.watch(stock_key)
                if int(pipe.get(stock_key) or 0) < qty:
                    raise SoldOut(sku)
                order_id = f"o{r.incr('orders:next_id')}"
                order = {"order_id": order_id, "user": user, "sku": sku, "qty": qty, "total_cents": total}
                pipe.multi()
                pipe.decrby(stock_key, qty)
                pipe.hset(f"order:{order_id}", mapping=order)
                pipe.lpush(f"user:{user}:orders", order_id)
                pipe.zincrby("buyers", total, user)
                pipe.xadd("orders:events", {"order_id": order_id, "user": user, "sku": sku, "qty": qty},
                          maxlen=10000, approximate=True)
                pipe.execute()
                return order
            except WatchError:
                continue


def _order(data: dict) -> dict:
    return {"order_id": data["order_id"], "user": data["user"], "sku": data["sku"],
            "qty": int(data["qty"]), "total_cents": int(data["total_cents"])}


def user_orders(user: str) -> list[dict]:
    ids = r.lrange(f"user:{user}:orders", 0, -1)
    pipe = r.pipeline()
    for oid in ids:
        pipe.hgetall(f"order:{oid}")
    return [_order(d) for d in pipe.execute() if d]


def leaderboard(limit: int = 10) -> list[dict]:
    return [{"user": u, "spent_cents": int(s)} for u, s in r.zrevrange("buyers", 0, limit - 1, withscores=True)]


def trending(limit: int = 10) -> list[dict]:
    return [{"sku": s, "views": int(v)} for s, v in r.zrevrange("trending", 0, limit - 1, withscores=True)]


def recent_events(count: int = 10) -> list[dict]:
    return [{"id": eid, "order_id": f["order_id"], "user": f["user"], "sku": f["sku"], "qty": int(f["qty"])}
            for eid, f in r.xrevrange("orders:events", count=count)]
