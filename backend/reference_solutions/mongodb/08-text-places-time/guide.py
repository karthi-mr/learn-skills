"""The queries of a travel app."""
from datetime import timedelta

from pymongo.errors import CollectionInvalid

from db import get_db

db = get_db()


def setup():
    db.places.create_index([("name", "text"), ("about", "text")], weights={"name": 10, "about": 1})
    db.places.create_index([("at", "2dsphere")])
    try:
        db.create_collection("visits", timeseries={"timeField": "at", "metaField": "place"}, expireAfterSeconds=365 * 24 * 3600)
    except CollectionInvalid:
        pass  # it's there already


def search(words, n=10):
    score = {"$meta": "textScore"}
    rows = db.places.find({"$text": {"$search": words}}, {"score": score}).sort([("score", score), ("_id", 1)]).limit(n)
    return [row["_id"] for row in rows]


def nearby(lon, lat, metres, kind=None):
    rows = db.places.aggregate([
        {"$geoNear": {
            "near": {"type": "Point", "coordinates": [lon, lat]},
            "distanceField": "metres", "maxDistance": metres, "query": {"kind": kind} if kind else {},
        }},
    ])
    return [{"id": row["_id"], "metres": round(row["metres"])} for row in rows]


def in_district(district):
    found = db.districts.find_one({"_id": district})
    if found is None:
        raise KeyError(district)
    return [p["_id"] for p in db.places.find({"at": {"$geoWithin": {"$geometry": found["area"]}}}).sort("_id", 1)]


def busy(place, day):
    return list(db.visits.aggregate([
        {"$match": {"place": place, "at": {"$gte": day, "$lt": day + timedelta(days=1)}}},
        {"$group": {"_id": {"$hour": "$at"}, "people": {"$sum": "$people"}}},
        {"$sort": {"_id": 1}},
        {"$project": {"_id": 0, "hour": "$_id", "people": 1}},
    ]))
