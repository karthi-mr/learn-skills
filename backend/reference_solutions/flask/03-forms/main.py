"""DevConf 2026 registration (flask --app main run --debug)."""

import os

from flask import Flask, flash, redirect, render_template, request, url_for
from werkzeug.utils import secure_filename

from validators import validate_registration

ATTENDEES = []
ALLOWED = {"png", "jpg", "jpeg"}
UPLOAD_FOLDER = "uploads"

app = Flask(__name__)
app.config["SECRET_KEY"] = "dev-only-change-me"
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024


def find(attendee_id):
    return next((a for a in ATTENDEES if a["id"] == attendee_id), None)


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "GET":
        return render_template("register.html", values={}, errors={})
    clean, errors = validate_registration(request.form)
    if "email" not in errors and any(a["email"] == clean["email"] for a in ATTENDEES):
        errors["email"] = "This email is already registered"
    if errors:
        return render_template("register.html", values=request.form, errors=errors), 400
    ATTENDEES.append({"id": len(ATTENDEES) + 1, **clean, "photo": None})
    flash(f"Thanks {clean['name']}, you are registered!", "success")
    return redirect(url_for("attendees"))


@app.get("/attendees")
def attendees():
    return render_template("attendees.html", attendees=ATTENDEES)


@app.get("/api/attendees")
def api_attendees():
    return ATTENDEES


@app.post("/attendees/<int:attendee_id>/photo")
def upload_photo(attendee_id):
    attendee = find(attendee_id)
    if attendee is None:
        return {"error": "Attendee not found"}, 404
    file = request.files.get("photo")
    if file is None or not file.filename:
        return {"error": "No file uploaded"}, 400
    name = secure_filename(file.filename)
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in ALLOWED:
        return {"error": "Only PNG and JPEG images are allowed"}, 400
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    stored = f"{attendee_id}.{ext}"
    file.save(os.path.join(UPLOAD_FOLDER, stored))
    attendee["photo"] = stored
    return {"photo": stored}, 201
