"""A shop's basket: every change is one atomic update."""
from datetime import datetime, timezone

from pymongo import ReturnDocument, UpdateOne

from db import get_db

db = get_db()


def _now():
    return {"updated_at": datetime.now(timezone.utc)}


def add(user, sku, qty=1):
    db.baskets.update_one({"_id": user}, {"$setOnInsert": {"lines": []}}, upsert=True)
    raise_qty = {"$inc": {"lines.$.qty": qty}, "$set": _now()}
    while True:
        if db.baskets.update_one({"_id": user, "lines.sku": sku}, raise_qty).matched_count:
            return
        new_line = {"$push": {"lines": {"sku": sku, "qty": qty}}, "$set": _now()}
        if db.baskets.update_one({"_id": user, "lines.sku": {"$ne": sku}}, new_line).matched_count:
            return
        # someone added this product between the two updates: raise it after all


def set_qty(user, sku, qty):
    change = {"$set": {"lines.$.qty": qty}} if qty > 0 else {"$pull": {"lines": {"sku": sku}}}
    return db.baskets.update_one({"_id": user, "lines.sku": sku}, change).matched_count == 1


def reserve(sku, qty):
    return db.products.update_one({"_id": sku, "stock": {"$gte": qty}}, {"$inc": {"stock": -qty}}).matched_count == 1


def next_order_number():
    counter = db.counters.find_one_and_update(
        {"_id": "order"}, {"$inc": {"value": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return counter["value"]


def remember_view(user, sku):
    db.baskets.update_one({"_id": user}, {"$pull": {"viewed": sku}})
    front = {"$each": [sku], "$position": 0, "$slice": 5}
    db.baskets.update_one({"_id": user}, {"$push": {"viewed": front}}, upsert=True)


def change_prices(prices):
    if not prices:
        return 0
    changes = [UpdateOne({"_id": sku}, {"$set": {"price": price}}) for sku, price in prices.items()]
    return db.products.bulk_write(changes, ordered=False).modified_count
