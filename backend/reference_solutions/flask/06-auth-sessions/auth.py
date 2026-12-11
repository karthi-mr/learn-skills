"""Password helpers and route decorators."""

import functools

from flask import g
from werkzeug.security import check_password_hash, generate_password_hash


def password_problems(password):
    problems = []
    if len(password) < 8:
        problems.append("Password must be at least 8 characters")
    if not any(c.isdigit() for c in password):
        problems.append("Password must contain a digit")
    if not any(c.isalpha() for c in password):
        problems.append("Password must contain a letter")
    return problems


def hash_password(password):
    return generate_password_hash(password)


def verify_password(password_hash, password):
    return check_password_hash(password_hash, password)


def login_required(view):
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        if g.user is None:
            return {"error": "Login required"}, 401
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    @functools.wraps(view)
    @login_required
    def wrapped(*args, **kwargs):
        if not g.user["is_admin"]:
            return {"error": "Admins only"}, 403
        return view(*args, **kwargs)
    return wrapped
