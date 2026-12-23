"""The API of a food delivery service."""
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import FastAPI, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from db import add_examples, get_db

db = get_db()

# From which status an order may move to which
BEFORE = {"new": [], "cooking": ["new"], "on_the_way": ["cooking"], "delivered": ["on_the_way"], "cancelled": ["new"]}


@asynccontextmanager
async def lifespan(app):
    db.restaurants.create_index([("at", "2dsphere")])
    db.orders.create_index([("user", 1), ("_id", -1)])
    db.orders.create_index([("restaurant", 1), ("created_at", 1)])
    db.orders.create_index([("user", 1), ("key", 1)], unique=True, partialFilterExpression={"key": {"$type": "string"}})
    add_examples()
    yield


app = FastAPI(title="Food Delivery", lifespan=lifespan)


class ItemIn(BaseModel):
    dish: str
    qty: int = Field(ge=1, le=20)


class OrderIn(BaseModel):
    restaurant: str
    items: list[ItemIn] = Field(min_length=1)


class StatusIn(BaseModel):
    status: Literal["new", "cooking", "on_the_way", "delivered", "cancelled"]


def object_id(text, status=404):
    try:
        return ObjectId(text)
    except InvalidId:
        raise HTTPException(status, "This isn't the id of an order") from None


def to_out(order):
    return {
        "id": str(order["_id"]), "restaurant": order["restaurant"], "user": order["user"], "status": order["status"],
        "total": order["total"], "created_at": order["created_at"].replace(tzinfo=timezone.utc), "items": order["items"],
    }


@app.get("/restaurants")
def restaurants(lon: float, lat: float, metres: int = 3000):
    rows = db.restaurants.aggregate([
        {"$geoNear": {
            "near": {"type": "Point", "coordinates": [lon, lat]},
            "distanceField": "metres", "maxDistance": metres, "query": {"open": True},
        }},
        {"$project": {"name": 1, "metres": 1}},
    ])
    return [{"id": r["_id"], "name": r["name"], "metres": round(r["metres"])} for r in rows]


@app.post("/orders", status_code=201)
def create_order(order: OrderIn, response: Response, user: str = Header(alias="X-User"),
                 key: str | None = Header(default=None, alias="Idempotency-Key")):
    if key is not None and (first := db.orders.find_one({"user": user, "key": key})):
        response.status_code = 200
        return to_out(first)
    restaurant = db.restaurants.find_one({"_id": order.restaurant})
    if restaurant is None:
        raise HTTPException(404, "No such restaurant")
    if not restaurant["open"]:
        raise HTTPException(409, "This restaurant is closed")
    menu = {dish["_id"]: dish for dish in restaurant["menu"]}
    items = []
    for item in order.items:
        if item.dish not in menu:
            raise HTTPException(422, f"{item.dish} isn't on the menu")
        dish = menu[item.dish]
        items.append({"dish": item.dish, "name": dish["name"], "price": dish["price"], "qty": item.qty})

    now = datetime.now(timezone.utc)
    doc = {
        "restaurant": order.restaurant, "user": user, "status": "new", "items": items,
        "total": sum(i["price"] * i["qty"] for i in items),
        "created_at": now.replace(microsecond=now.microsecond // 1000 * 1000),  # MongoDB stores milliseconds
    }
    if key is not None:
        doc["key"] = key
    try:
        db.orders.insert_one(doc)
    except DuplicateKeyError:  # the same request arrived twice at the same moment
        response.status_code = 200
        doc = db.orders.find_one({"user": user, "key": key})
    return to_out(doc)


@app.get("/orders")
def my_orders(user: str = Header(alias="X-User"), limit: int = Query(20, ge=1, le=50), before: str | None = None):
    query = {"user": user}
    if before is not None:
        query["_id"] = {"$lt": object_id(before, 422)}
    return [to_out(o) for o in db.orders.find(query).sort("_id", -1).limit(limit)]


@app.get("/orders/{order_id}")
def one_order(order_id: str, user: str = Header(alias="X-User")):
    order = db.orders.find_one({"_id": object_id(order_id), "user": user})
    if order is None:
        raise HTTPException(404, "No such order")
    return to_out(order)


@app.post("/orders/{order_id}/status")
def move_order(order_id: str, change: StatusIn):
    _id = object_id(order_id)
    order = db.orders.find_one_and_update(
        {"_id": _id, "status": {"$in": BEFORE[change.status]}}, {"$set": {"status": change.status}},
        return_document=ReturnDocument.AFTER)
    if order is None:
        if db.orders.find_one({"_id": _id}) is None:
            raise HTTPException(404, "No such order")
        raise HTTPException(409, f"This order can't become {change.status} now")
    return to_out(order)


@app.get("/restaurants/{restaurant_id}/report")
def report(restaurant_id: str, day: date):
    start = datetime(day.year, day.month, day.day)
    [found] = db.orders.aggregate([
        {"$match": {"restaurant": restaurant_id, "created_at": {"$gte": start, "$lt": start + timedelta(days=1)},
                    "status": {"$ne": "cancelled"}}},
        {"$facet": {
            "sums": [{"$group": {"_id": None, "orders": {"$sum": 1}, "revenue": {"$sum": "$total"}}}],
            "dishes": [
                {"$unwind": "$items"},
                {"$group": {"_id": "$items.name", "sold": {"$sum": "$items.qty"}}},
                {"$sort": {"sold": -1, "_id": 1}},
                {"$project": {"_id": 0, "name": "$_id", "sold": 1}},
            ],
        }},
    ])
    sums = found["sums"][0] if found["sums"] else {"orders": 0, "revenue": 0}
    return {"orders": sums["orders"], "revenue": sums["revenue"], "dishes": found["dishes"]}
