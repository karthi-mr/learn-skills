"""The dashboard of a music service."""
from datetime import timedelta

from db import get_db

db = get_db()


def search(genre=None, page=1, size=10):
    [found] = db.songs.aggregate([
        {"$match": {"genre": genre} if genre else {}},
        {"$facet": {
            "songs": [{"$sort": {"title": 1}}, {"$skip": (page - 1) * size}, {"$limit": size}],
            "total": [{"$count": "n"}],
            "artists": [
                {"$group": {"_id": "$artist", "songs": {"$sum": 1}}},
                {"$sort": {"songs": -1, "_id": 1}},
                {"$project": {"_id": 0, "artist": "$_id", "songs": 1}},
            ],
        }},
    ])
    return {
        "songs": [song["title"] for song in found["songs"]],
        "total": found["total"][0]["n"] if found["total"] else 0,
        "artists": found["artists"],
    }


def daily(user):
    return list(db.plays.aggregate([
        {"$match": {"user": user}},
        {"$group": {"_id": {"$dateToString": {"date": "$at", "format": "%Y-%m-%d"}}, "plays": {"$sum": 1}}},
        {"$setWindowFields": {"sortBy": {"_id": 1}, "output": {
            "so_far": {"$sum": "$plays", "window": {"documents": ["unbounded", "current"]}}}}},
        {"$project": {"_id": 0, "day": "$_id", "plays": 1, "so_far": 1}},
        {"$sort": {"day": 1}},
    ]))


def charts(n=3):
    return list(db.plays.aggregate([
        {"$group": {"_id": "$song", "plays": {"$sum": 1}}},
        {"$lookup": {"from": "songs", "localField": "_id", "foreignField": "_id", "as": "song"}},
        {"$unwind": "$song"},
        {"$setWindowFields": {"partitionBy": "$song.genre", "sortBy": {"plays": -1}, "output": {"rank": {"$rank": {}}}}},
        {"$match": {"rank": {"$lte": n}}},
        {"$project": {"_id": 0, "genre": "$song.genre", "rank": 1, "title": "$song.title", "plays": 1}},
        {"$sort": {"genre": 1, "rank": 1, "title": 1}},
    ]))


def invited(user):
    return list(db.users.aggregate([
        {"$match": {"_id": user}},
        {"$graphLookup": {
            "from": "users", "startWith": "$_id", "connectFromField": "_id", "connectToField": "invited_by",
            "depthField": "depth", "as": "guests",
        }},
        {"$unwind": "$guests"},
        {"$project": {"_id": 0, "user": "$guests._id", "steps": {"$toInt": {"$add": ["$guests.depth", 1]}}}},
        {"$sort": {"steps": 1, "user": 1}},
    ]))


def nightly(day):
    db.plays.aggregate([
        {"$match": {"at": {"$gte": day, "$lt": day + timedelta(days=1)}}},
        {"$group": {"_id": "$song", "plays": {"$sum": 1}}},
        {"$project": {"_id": {"song": "$_id", "day": {"$literal": day}}, "plays": 1}},
        {"$merge": {"into": "song_days", "on": "_id", "whenMatched": "replace"}},
    ])
