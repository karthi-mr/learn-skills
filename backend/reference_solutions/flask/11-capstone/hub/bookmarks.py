from flask import Blueprint, abort, g, request

from .auth import login_required
from .extensions import db
from .models import Bookmark

bp = Blueprint("bookmarks", __name__, url_prefix="/api/bookmarks")

MESSAGES = {
    "url": "Must start with http:// or https://",
    "title": "Must be 1-200 characters",
    "tags": "Must be a list of strings",
}


class ValidationFailed(Exception):
    def __init__(self, details):
        super().__init__("Validation failed")
        self.details = details


@bp.errorhandler(ValidationFailed)
def validation_failed(e):
    return {"error": "Validation failed", "status": 422, "details": e.details}, 422


def clean(data, partial=False):
    """Validated, normalised fields from a JSON body (only the present ones when partial)."""
    if not isinstance(data, dict):
        abort(400)
    out, details = {}, {}
    if "url" in data or not partial:
        url = data.get("url")
        if isinstance(url, str) and url.startswith(("http://", "https://")):
            out["url"] = url
        else:
            details["url"] = MESSAGES["url"]
    if "title" in data or not partial:
        title = data.get("title")
        if isinstance(title, str) and 1 <= len(title.strip()) <= 200:
            out["title"] = title.strip()
        else:
            details["title"] = MESSAGES["title"]
    if "tags" in data:
        tags = data["tags"]
        if isinstance(tags, list) and all(isinstance(t, str) for t in tags):
            seen = []
            for tag in (t.strip().lower() for t in tags):
                if tag and tag not in seen:
                    seen.append(tag.replace(",", " "))
            out["tags"] = ",".join(seen)
        else:
            details["tags"] = MESSAGES["tags"]
    elif not partial:
        out["tags"] = ""
    if details:
        raise ValidationFailed(details)
    return out


def get_own_bookmark_or_404(bookmark_id):
    bookmark = db.session.get(Bookmark, bookmark_id)
    if bookmark is None or bookmark.user_id != g.user.id:
        abort(404)
    return bookmark


def positive_int(name, default, maximum=None):
    raw = request.args.get(name)
    if raw is None:
        return default
    if not raw.isdecimal() or len(raw) > 9 or int(raw) < 1 or (maximum is not None and int(raw) > maximum):
        abort(400)
    return int(raw)


@bp.get("")
@login_required
def list_bookmarks():
    page = positive_int("page", 1)
    per_page = positive_int("per_page", 10, maximum=50)
    stmt = db.select(Bookmark).where(Bookmark.user_id == g.user.id).order_by(Bookmark.id)
    items = list(db.session.execute(stmt).scalars())
    if tag := request.args.get("tag"):
        items = [b for b in items if tag.lower() in b.tag_list]
    if q := request.args.get("q"):
        items = [b for b in items if q.lower() in b.title.lower()]
    start = (page - 1) * per_page
    return {"items": [b.to_dict() for b in items[start:start + per_page]],
            "page": page, "per_page": per_page, "total": len(items)}


@bp.post("")
@login_required
def create_bookmark():
    fields = clean(request.get_json(silent=True))
    bookmark = Bookmark(user_id=g.user.id, **fields)
    db.session.add(bookmark)
    db.session.commit()
    return bookmark.to_dict(), 201


@bp.get("/<int:bookmark_id>")
@login_required
def show_bookmark(bookmark_id):
    return get_own_bookmark_or_404(bookmark_id).to_dict()


@bp.patch("/<int:bookmark_id>")
@login_required
def update_bookmark(bookmark_id):
    bookmark = get_own_bookmark_or_404(bookmark_id)
    for key, value in clean(request.get_json(silent=True), partial=True).items():
        setattr(bookmark, key, value)
    db.session.commit()
    return bookmark.to_dict()


@bp.delete("/<int:bookmark_id>")
@login_required
def delete_bookmark(bookmark_id):
    db.session.delete(get_own_bookmark_or_404(bookmark_id))
    db.session.commit()
    return "", 204
