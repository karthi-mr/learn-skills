"""The in-memory users and posts."""

import bcrypt

USERS: dict[str, dict] = {}


def _seed_admin():
    hashed = bcrypt.hashpw(b"admin-password-123", bcrypt.gensalt()).decode()
    USERS["admin"] = {"id": 1, "username": "admin", "email": "admin@example.com", "role": "admin", "hashed_password": hashed}


POSTS: dict[int, dict] = {}
