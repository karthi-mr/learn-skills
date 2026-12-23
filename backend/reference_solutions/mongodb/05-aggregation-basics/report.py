"""The Monday report."""
from datetime import datetime

from db import get_db

db = get_db()

PAID = {"$match": {"status": "paid"}}
VALUE = {"$sum": {"$map": {"input": "$items", "as": "i", "in": {"$multiply": ["$$i.qty", "$$i.price"]}}}}
ADD_VALUE = {"$set": {"value": VALUE}}


def by_city():
    return list(db.orders.aggregate([
        PAID, ADD_VALUE,
        {"$group": {"_id": "$city", "orders": {"$sum": 1}, "revenue": {"$sum": "$value"}, "shipping": {"$sum": "$shipping"}}},
        {"$sort": {"revenue": -1, "_id": 1}},
        {"$project": {"_id": 0, "city": "$_id", "orders": 1, "revenue": 1, "shipping": 1}},
    ]))


def best_sellers(n=3):
    return list(db.orders.aggregate([
        PAID,
        {"$unwind": "$items"},
        {"$group": {"_id": "$items.sku", "sold": {"$sum": "$items.qty"}}},
        {"$sort": {"sold": -1, "_id": 1}},
        {"$limit": n},
        {"$lookup": {"from": "products", "localField": "_id", "foreignField": "_id", "as": "product"}},
        {"$project": {"_id": 0, "sku": "$_id", "name": {"$ifNull": [{"$first": "$product.name"}, "?"]}, "sold": 1}},
    ]))


def by_month(year):
    return list(db.orders.aggregate([
        PAID,
        {"$match": {"at": {"$gte": datetime(year, 1, 1), "$lt": datetime(year + 1, 1, 1)}}},
        ADD_VALUE,
        {"$group": {"_id": {"$dateToString": {"date": "$at", "format": "%Y-%m"}}, "revenue": {"$sum": "$value"}}},
        {"$sort": {"_id": 1}},
        {"$project": {"_id": 0, "month": "$_id", "revenue": 1}},
    ]))


def loyal(min_orders=2):
    return list(db.orders.aggregate([
        PAID,
        {"$group": {"_id": "$customer", "orders": {"$sum": 1}, "last": {"$max": "$at"}}},
        {"$match": {"orders": {"$gte": min_orders}}},
        {"$sort": {"orders": -1, "_id": 1}},
        {"$project": {"_id": 0, "customer": "$_id", "orders": 1, "last": 1}},
    ]))


def never_sold():
    rows = db.products.aggregate([
        {"$lookup": {"from": "orders", "localField": "_id", "foreignField": "items.sku", "as": "sales", "pipeline": [PAID]}},
        {"$match": {"sales": []}},
        {"$sort": {"_id": 1}},
    ])
    return [row["_id"] for row in rows]


def order_sizes():
    return list(db.orders.aggregate([
        PAID, ADD_VALUE,
        {"$bucket": {"groupBy": "$value", "boundaries": [0, 100, 500, float("inf")], "output": {"orders": {"$sum": 1}}}},
        {"$project": {"_id": 0, "from": "$_id", "orders": 1}},
    ]))
