"""The shop's queries. Don't change them: make them fast with indexes."""
from db import get_db

db = get_db()


def my_orders(user):
    """The user's 20 newest orders."""
    return db.orders.find({"user": user}).sort("created_at", -1).limit(20)


def open_orders():
    """Everything that still has to be packed, oldest first."""
    return db.orders.find({"status": "open"}).sort("created_at", 1)


def category_page(category, max_price):
    """Products of a category up to a price, best rating first."""
    return db.products.find({"category": category, "price": {"$lte": max_price}}).sort("rating", -1)


def by_tag(tag):
    """Products that have this tag."""
    return db.products.find({"tags": tag})


def suggest(category):
    """Only two fields, for a small chart."""
    return db.products.find({"category": category}, {"_id": 0, "category": 1, "rating": 1})


def login(email):
    """The user with this email."""
    return db.users.find({"email": email})
