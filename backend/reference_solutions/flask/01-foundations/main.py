"""Quote Board API — the entry point (flask --app main run --debug)."""

import random

from flask import Flask, redirect, request, url_for

from data import QUOTES

app = Flask(__name__)


def find_quote(quote_id):
    return next((q for q in QUOTES if q["id"] == quote_id), None)


@app.get("/")
def index():
    return {"message": "Welcome to the Quote Board"}


@app.get("/health")
def health():
    return "ok", 200, {"Content-Type": "text/plain; charset=utf-8"}


@app.get("/quotes")
def list_quotes():
    raw = request.args.get("limit", "10")
    if not raw.isdecimal() or len(raw) > 9 or not 1 <= int(raw) <= 50:
        return {"error": "limit must be an integer between 1 and 50"}, 400
    author = request.args.get("author")
    tag = request.args.get("tag")
    found = [
        q for q in QUOTES
        if (author is None or q["author"].lower() == author.strip().lower())
        and (tag is None or tag in q["tags"])
    ]
    return found[: int(raw)]


@app.get("/quotes/random")
def random_quote():
    return random.choice(QUOTES)


@app.get("/quotes/<int:quote_id>")
def get_quote(quote_id):
    quote = find_quote(quote_id)
    if quote is None:
        return {"error": "Quote not found"}, 404
    return quote


@app.get("/authors")
def authors():
    return sorted({q["author"] for q in QUOTES})


@app.post("/quotes")
def create_quote():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "send a JSON object"}, 400
    text, author, tags = data.get("text"), data.get("author"), data.get("tags", [])
    if not isinstance(text, str) or not text.strip():
        return {"error": "text is required"}, 400
    if not isinstance(author, str) or not author.strip():
        return {"error": "author is required"}, 400
    if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
        return {"error": "tags must be a list of strings"}, 400
    quote = {"id": max((q["id"] for q in QUOTES), default=0) + 1, "text": text.strip(),
             "author": author.strip(), "tags": tags}
    QUOTES.append(quote)
    return quote, 201, {"Location": url_for("get_quote", quote_id=quote["id"])}


@app.delete("/quotes/<int:quote_id>")
def delete_quote(quote_id):
    quote = find_quote(quote_id)
    if quote is None:
        return {"error": "Quote not found"}, 404
    QUOTES.remove(quote)
    return "", 204


@app.get("/q/<int:quote_id>")
def short_link(quote_id):
    return redirect(url_for("get_quote", quote_id=quote_id))
