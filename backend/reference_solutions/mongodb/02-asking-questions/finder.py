"""The searches of a recipe site."""
import re

from db import get_db

recipes = get_db().recipes


def _ids(cursor):
    return [r["_id"] for r in cursor]


def search(text=None, max_minutes=None, tags=None, without=None, country=None):
    query = {}
    if text:
        query["title"] = {"$regex": re.escape(text), "$options": "i"}
    if max_minutes is not None:
        query["minutes"] = {"$lte": max_minutes}
    if tags:
        query["tags"] = {"$all": tags}
    if without:
        query["ingredients.name"] = {"$nin": without}
    if country:
        query["author.country"] = country
    return _ids(recipes.find(query, {"_id": 1}).sort("title", 1))


def rich_in(ingredient, grams):
    wanted = {"$elemMatch": {"name": ingredient, "grams": {"$gte": grams}}}
    return _ids(recipes.find({"ingredients": wanted}).sort("_id", 1))


def best(n=3):
    rated = {"stars": {"$ne": None}}
    return list(recipes.find(rated, {"_id": 0, "title": 1, "stars": 1}).sort([("stars", -1), ("title", 1)]).limit(n))


def too_heavy():
    return _ids(recipes.find({"$expr": {"$gt": ["$calories", "$max_calories"]}}).sort("_id", 1))


def page(number, size=10):
    return _ids(recipes.find().sort([("minutes", 1), ("_id", 1)]).skip((number - 1) * size).limit(size))


def load_more(last_id=None, size=10):
    query = {} if last_id is None else {"_id": {"$gt": last_id}}
    return _ids(recipes.find(query).sort("_id", 1).limit(size))
