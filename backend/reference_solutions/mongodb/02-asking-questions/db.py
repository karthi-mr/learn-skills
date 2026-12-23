"""Connects to MongoDB. Keep this file as it is: the tests use get_db() too.

MONGODB_URI is set for you here. On your own computer it's usually mongodb://localhost:27017.
"""
import os

from pymongo import MongoClient

_client = MongoClient(os.environ["MONGODB_URI"])


def get_db():
    return _client.kitchen


def add_examples():
    """Five recipes for trying things out: python -c "import db; db.add_examples()" or call it in your own code."""
    def recipe(_id, title, minutes, tags, ingredients, stars, calories, country):
        return {"_id": _id, "title": title, "minutes": minutes, "tags": tags, "stars": stars, "calories": calories, "max_calories": 400,
                "ingredients": [{"name": n, "grams": g} for n, g in ingredients.items()], "author": {"name": "Asha", "country": country}}
    get_db().recipes.delete_many({})
    get_db().recipes.insert_many([
        recipe(1, "Tomato Soup", 25, ["vegetarian", "soup"], {"tomato": 500, "cream": 100}, 4.5, 310, "IN"),
        recipe(2, "Pancakes", 20, ["vegetarian", "sweet"], {"flour": 250, "milk": 400}, 4.1, 390, "US"),
        recipe(3, "Beef Burger", 40, ["meat"], {"beef": 200, "tomato": 50, "rice": 450}, 4.3, 780, "US"),
        recipe(4, "Lentil Soup", 35, ["vegan", "soup"], {"lentils": 300, "carrot": 100}, 4.8, 290, "IN"),
        recipe(5, "Fish Curry", 50, ["fish"], {"fish": 400, "coconut milk": 200}, 4.4, 400, "IN"),
    ])
