"""Connects to MongoDB. Keep this file as it is: the tests use get_db() too.

MONGODB_URI is set for you here. On your own computer it's usually mongodb://localhost:27017.
"""
import os

from pymongo import MongoClient

_client = MongoClient(os.environ["MONGODB_URI"])


def get_db():
    return _client.shop


def add_examples():
    """A few orders for trying things out."""
    from datetime import datetime

    def order(_id, customer, city, status, at, *items):
        return {"_id": _id, "customer": customer, "city": city, "status": status, "at": at, "shipping": 50,
                "items": [{"sku": sku, "qty": qty, "price": price} for sku, qty, price in items]}
    db = get_db()
    db.products.delete_many({})
    db.orders.delete_many({})
    db.products.insert_many([
        {"_id": "pen", "name": "Blue pen", "group": "office"}, {"_id": "mug", "name": "Big mug", "group": "kitchen"},
        {"_id": "bag", "name": "Bag", "group": "travel"}, {"_id": "cap", "name": "Red cap", "group": "travel"},
    ])
    db.orders.insert_many([
        order(1, "asha", "Pune", "paid", datetime(2026, 1, 5, 10, 0), ("pen", 3, 20), ("mug", 1, 90)),
        order(2, "ben", "Delhi", "paid", datetime(2026, 1, 20, 18, 30), ("pen", 3, 20)),
        order(3, "asha", "Pune", "paid", datetime(2026, 2, 7, 9, 0), ("bag", 1, 600)),
        order(4, "chen", "Delhi", "cancelled", datetime(2026, 2, 8, 9, 0), ("cap", 2, 150)),
    ])
