"""Blueprint "api" — the JSON API under /api/notes."""

from flask import Blueprint, current_app, g, request

from .store import store

bp = Blueprint("api", __name__, url_prefix="/api/notes")


@bp.before_request
def identify_user():
    g.user = (request.headers.get("X-User") or "").strip() or "anonymous"


@bp.after_request
def add_count(response):
    response.headers["X-Notes-Count"] = str(len(store.all()))
    return response


@bp.get("")
def list_notes():
    return store.all()


@bp.post("")
def create_note():
    data = request.get_json(silent=True)
    text = data.get("text") if isinstance(data, dict) else None
    if not isinstance(text, str) or not text.strip():
        return {"error": "text is required"}, 400
    if len(store.all()) >= current_app.config["MAX_NOTES"]:
        return {"error": "Note limit reached"}, 409
    return store.add(text.strip(), g.user), 201


@bp.get("/<int:note_id>")
def get_note(note_id):
    note = store.get(note_id)
    if note is None:
        return {"error": "Note not found"}, 404
    return note


@bp.delete("/<int:note_id>")
def delete_note(note_id):
    if not store.delete(note_id):
        return {"error": "Note not found"}, 404
    return "", 204
