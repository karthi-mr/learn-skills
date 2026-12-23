"""A contact book on MongoDB."""
from datetime import datetime, timezone

from bson import ObjectId

from db import get_db

contacts = get_db().contacts


def _clean(email):
    return email.strip().lower()


def add_contact(name, email, phones=None, city=None):
    email = _clean(email)
    if contacts.find_one({"email": email}):
        raise ValueError(f"{email} is in the book already")
    contact = {"name": name, "email": email, "phones": list(phones or []), "created_at": datetime.now(timezone.utc)}
    if city is not None:
        contact["city"] = city
    return str(contacts.insert_one(contact).inserted_id)


def get_contact(email):
    return contacts.find_one({"email": _clean(email)}, {"_id": 0})


def get_by_id(text):
    if not ObjectId.is_valid(text):
        return None
    return contacts.find_one({"_id": ObjectId(text)}, {"_id": 0})


def names_in(city):
    return sorted(c["name"] for c in contacts.find({"city": city}))


def without_phone():
    return sorted(c["name"] for c in contacts.find({"$or": [{"phones": None}, {"phones": []}]}))


def count():
    return contacts.count_documents({})


def remove(email):
    return contacts.delete_one({"email": _clean(email)}).deleted_count == 1
