import functools
import re

from flask import Blueprint, abort, g, request, session
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db
from .models import User

bp = Blueprint("auth", __name__, url_prefix="/api/auth")
USERNAME = re.compile(r"[A-Za-z0-9_]{3,30}")
DUMMY_HASH = generate_password_hash("nobody-uses-this")     # checked for unknown users, so timing reveals nothing


def json_error(status, message):
    """Abort with a JSON error whose `error` is our own message."""
    exc = HTTPException(description=message)
    exc.code = status
    exc.json_message = True
    raise exc


@bp.before_app_request
def load_user():
    user_id = session.get("user_id")
    g.user = db.session.get(User, user_id) if user_id is not None else None


def login_required(view):
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        if g.user is None:
            abort(401)
        return view(*args, **kwargs)
    return wrapped


def _credentials():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        json_error(400, "Expected a JSON object")
    return data.get("username"), data.get("password")


@bp.post("/register")
def register():
    username, password = _credentials()
    if not isinstance(username, str) or not USERNAME.fullmatch(username):
        json_error(400, "Username must be 3-30 letters, digits or underscores")
    if not isinstance(password, str) or len(password) < 8:
        json_error(400, "Password must be at least 8 characters")
    if db.session.execute(db.select(User).filter_by(username=username)).scalar_one_or_none():
        json_error(409, "Username already taken")
    user = User(username=username, password_hash=generate_password_hash(password))
    db.session.add(user)
    db.session.commit()
    return user.to_dict(), 201


@bp.post("/login")
def login():
    username, password = _credentials()
    user = None
    if isinstance(username, str):
        user = db.session.execute(db.select(User).filter_by(username=username)).scalar_one_or_none()
    password_ok = check_password_hash(user.password_hash if user else DUMMY_HASH,
                                      password if isinstance(password, str) else "")
    if user is None or not password_ok:
        json_error(401, "Invalid username or password")
    session.clear()
    session["user_id"] = user.id
    return user.to_dict()


@bp.post("/logout")
def logout():
    session.clear()
    return "", 204


@bp.get("/me")
@login_required
def me():
    return g.user.to_dict()
