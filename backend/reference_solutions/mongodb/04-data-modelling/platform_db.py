"""The database of a learning site."""
from pymongo.errors import CollectionInvalid, DuplicateKeyError

from db import get_db

db = get_db()

LEVELS = ["beginner", "intermediate", "advanced"]
COURSE_RULES = {"$jsonSchema": {
    "bsonType": "object",
    "required": ["title", "level", "teacher"],
    "properties": {
        "title": {"bsonType": "string", "minLength": 1},
        "level": {"enum": LEVELS},
        "teacher": {"bsonType": "object"},
        "total_minutes": {"bsonType": "number", "minimum": 0},
    },
}}


def setup():
    try:
        db.create_collection("courses", validator=COURSE_RULES)
    except CollectionInvalid:
        db.command("collMod", "courses", validator=COURSE_RULES)
    db.reviews.create_index([("course", 1), ("user", 1)], unique=True)


def _teacher(teacher_id):
    teacher = db.teachers.find_one({"_id": teacher_id})
    if teacher is None:
        raise KeyError(teacher_id)
    return {"id": teacher["_id"], "name": teacher["name"]}


def create_course(slug, title, level, teacher_id):
    db.courses.insert_one({
        "_id": slug, "title": title, "level": level, "teacher": _teacher(teacher_id), "lessons": [], "total_minutes": 0,
        "rating": {"count": 0, "sum": 0}, "recent_reviews": [], "v": 2,
    })


def add_lesson(slug, title, minutes):
    change = {"$push": {"lessons": {"title": title, "minutes": minutes}}, "$inc": {"total_minutes": minutes}}
    return db.courses.update_one({"_id": slug}, change).matched_count == 1


def add_review(slug, user, stars, text=""):
    review = {"user": user, "stars": stars, "text": text}
    try:
        db.reviews.insert_one({"course": slug, **review})
    except DuplicateKeyError:
        return False
    db.courses.update_one({"_id": slug}, {
        "$inc": {"rating.count": 1, "rating.sum": stars},
        "$push": {"recent_reviews": {"$each": [review], "$position": 0, "$slice": 3}},
    })
    return True


def rename_teacher(teacher_id, name):
    db.teachers.update_one({"_id": teacher_id}, {"$set": {"name": name}})
    db.courses.update_many({"teacher.id": teacher_id}, {"$set": {"teacher.name": name}})


def course_page(slug):
    course = db.courses.find_one({"_id": slug})
    if course is None:
        return None
    rating = course["rating"]
    return {
        "title": course["title"], "teacher": course["teacher"]["name"], "lessons": course["lessons"],
        "total_minutes": course["total_minutes"],
        "average": round(rating["sum"] / rating["count"], 1) if rating["count"] else None,
        "reviews": course["recent_reviews"],
    }


def upgrade_old():
    old = list(db.courses.find({"v": {"$exists": False}}))
    for course in old:
        stars = [r["stars"] for r in db.reviews.find({"course": course["_id"]})]
        db.courses.update_one({"_id": course["_id"]}, {
            "$set": {
                "teacher": _teacher(course["teacher_id"]),
                "total_minutes": sum(lesson["minutes"] for lesson in course["lessons"]),
                "rating": {"count": len(stars), "sum": sum(stars)}, "recent_reviews": [], "v": 2,
            },
            "$unset": {"teacher_id": ""},
        })
    return len(old)
