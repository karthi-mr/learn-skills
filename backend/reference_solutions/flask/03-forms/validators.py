"""Validation for the registration form — plain Python, no Flask, so it is easy to test."""

import re

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$")
TICKETS = {"standard", "vip", "student"}


def validate_registration(form):
    """form: a dict-like of raw strings (request.form). Returns (clean, errors)."""
    clean, errors = {}, {}

    name = (form.get("name") or "").strip()
    if not 2 <= len(name) <= 50:
        errors["name"] = "Name must be 2 to 50 characters"
    clean["name"] = name

    email = (form.get("email") or "").strip().lower()
    if not EMAIL.match(email):
        errors["email"] = "Enter a valid email address"
    clean["email"] = email

    raw_age = (form.get("age") or "").strip()
    if not raw_age.isdecimal() or len(raw_age) > 3 or not 16 <= int(raw_age) <= 120:
        errors["age"] = "Age must be a whole number from 16 to 120"
    else:
        clean["age"] = int(raw_age)

    ticket = (form.get("ticket") or "").strip()
    if ticket not in TICKETS:
        errors["ticket"] = "Choose a valid ticket"
    else:
        clean["ticket"] = ticket

    if "age" in clean and clean.get("ticket") == "student" and clean["age"] >= 26:
        errors["ticket"] = "Student tickets are for under-26s"
    return clean, errors
