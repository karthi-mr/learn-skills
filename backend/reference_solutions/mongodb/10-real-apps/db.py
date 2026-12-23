"""Connects to MongoDB. Keep this file as it is: the tests use get_db() too.

MONGODB_URI is set for you here. On your own computer it's usually mongodb://localhost:27017.
"""
import os

from pymongo import MongoClient

_client = MongoClient(os.environ["MONGODB_URI"])


def get_db():
    return _client.delivery


def add_examples():
    """Two restaurants, if there are none yet, so that the app has something to show."""
    db = get_db()
    if db.restaurants.find_one() is None:
        db.restaurants.insert_many([
            {"_id": "spice", "name": "Spice Corner", "about": "South Indian food", "open": True,
             "at": {"type": "Point", "coordinates": [73.856, 18.520]},
             "menu": [{"_id": "dosa", "name": "Dosa", "price": 120}, {"_id": "chai", "name": "Chai", "price": 30}]},
            {"_id": "pizza", "name": "Pizza Point", "about": "Wood oven", "open": True,
             "at": {"type": "Point", "coordinates": [73.860, 18.523]},
             "menu": [{"_id": "marg", "name": "Margherita", "price": 300}]},
        ])
