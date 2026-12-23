"""Makes the shop fast. Only indexes change."""
from db import get_db

db = get_db()


def build():
    db.orders.create_index([("user", 1), ("created_at", -1)])
    db.orders.create_index([("created_at", 1)], name="open_by_age", partialFilterExpression={"status": "open"})
    # equality, sort, range. It also covers suggest(): category and rating are both in it
    db.products.create_index([("category", 1), ("rating", -1), ("price", 1)])
    db.products.create_index("tags")
    db.users.create_index("email", unique=True, partialFilterExpression={"email": {"$type": "string"}})
    db.sessions.create_index("expires_at", expireAfterSeconds=0)


def _stages(stage):
    yield stage["stage"]
    for inner in [stage.get("inputStage"), *stage.get("inputStages", [])]:
        if inner:
            yield from _stages(inner)


def report(cursor):
    plan = cursor.explain()
    winner = plan["queryPlanner"]["winningPlan"]
    stages = set(_stages(winner.get("queryPlan", winner)))
    stats = plan["executionStats"]
    return {
        "scan": "COLLSCAN" in stages,
        "sorted_in_memory": "SORT" in stages,
        "found": stats["nReturned"],
        "read": stats["totalDocsExamined"],
    }


def useless(collection):
    rows = db[collection].aggregate([{"$indexStats": {}}])
    return sorted(row["name"] for row in rows if row["accesses"]["ops"] == 0 and row["name"] != "_id_")
