"""Blueprint "pages" — HTML pages and info endpoints."""

from flask import Blueprint, current_app, render_template, url_for

from .store import store

bp = Blueprint("pages", __name__)


@bp.get("/")
def index():
    return render_template("pages/index.html", notes=store.all())


@bp.get("/about")
def about():
    return {"app": current_app.config["APP_NAME"], "blueprints": sorted(current_app.blueprints),
            "max_notes": current_app.config["MAX_NOTES"]}


@bp.get("/links")
def links():
    return {"home": url_for("pages.index"), "notes": url_for("api.list_notes"),
            "first_note": url_for("api.get_note", note_id=1)}
