"""Members' Journal (flask --app main run --debug)."""

import re

from flask import Flask, g, request, session

from auth import admin_required, hash_password, login_required, password_problems, verify_password

USERS = {}      # username → {"id", "username", "password_hash", "is_admin"}
ENTRIES = {}    # id → {"id", "text", "owner_id"}
USERNAME = re.compile(r"^[a-z0-9_]{3,20}$")

app = Flask(__name__)
app.config.update(SECRET_KEY="dev-only-change-me", SESSION_COOKIE_SAMESITE="Lax")


def public(user):
    return {"id": user["id"], "username": user["username"], "is_admin": user["is_admin"]}


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@app.before_request
def load_user():
    uid = session.get("user_id")
    g.user = next((u for u in USERS.values() if u["id"] == uid), None)


@app.post("/register")
def register():
    data = body()
    username = str(data.get("username", "")).strip().lower()
    password = data.get("password", "")
    if not USERNAME.match(username):
        return {"error": "Invalid username"}, 400
    if not isinstance(password, str) or password_problems(password):
        return {"error": "Weak password", "problems": password_problems(password if isinstance(password, str) else "")}, 400
    if username in USERS:
        return {"error": "Username taken"}, 409
    user = {"id": len(USERS) + 1, "username": username, "password_hash": hash_password(password),
            "is_admin": not USERS}
    USERS[username] = user
    return public(user), 201


@app.post("/login")
def login():
    data = body()
    user = USERS.get(str(data.get("username", "")).strip().lower())
    password = data.get("password", "")
    if user is None or not isinstance(password, str) or not verify_password(user["password_hash"], password):
        return {"error": "Invalid username or password"}, 401
    session.clear()
    session["user_id"] = user["id"]
    return {"message": "Logged in", "username": user["username"]}


@app.post("/logout")
def logout():
    session.clear()
    return {"message": "Logged out"}


@app.get("/me")
@login_required
def me():
    return public(g.user)


@app.post("/entries")
@login_required
def create_entry():
    text = body().get("text")
    if not isinstance(text, str) or not text.strip():
        return {"error": "text is required"}, 400
    entry = {"id": len(ENTRIES) + 1, "text": text.strip(), "owner_id": g.user["id"]}
    ENTRIES[entry["id"]] = entry
    return as_json(entry), 201


def as_json(entry):
    owner = next(u for u in USERS.values() if u["id"] == entry["owner_id"])
    return {"id": entry["id"], "text": entry["text"], "owner": owner["username"]}


@app.get("/entries")
@login_required
def list_entries():
    return [as_json(e) for e in ENTRIES.values() if e["owner_id"] == g.user["id"]]


@app.get("/entries/<int:entry_id>")
@login_required
def get_entry(entry_id):
    entry = ENTRIES.get(entry_id)
    if entry is None or entry["owner_id"] != g.user["id"]:
        return {"error": "Entry not found"}, 404
    return as_json(entry)


@app.get("/admin/users")
@admin_required
def admin_users():
    users = sorted(USERS.values(), key=lambda u: u["id"])
    return [{**public(u), "entries": sum(e["owner_id"] == u["id"] for e in ENTRIES.values())} for u in users]
