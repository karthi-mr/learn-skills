"""Blueprint "api" — the JSON endpoints."""

from flask import Blueprint, request
from sqlalchemy import func

from .extensions import db
from .models import Author, Book

bp = Blueprint("api", __name__)


def json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def positive_int(name, default):
    raw = request.args.get(name, str(default))
    return int(raw) if raw.isdecimal() and len(raw) <= 9 and int(raw) >= 1 else None


@bp.post("/authors")
def create_author():
    name = json_body().get("name")
    if not isinstance(name, str) or not name.strip():
        return {"error": "name is required"}, 400
    name = name.strip()
    if db.session.scalar(db.select(Author).where(Author.name == name)):
        return {"error": "Author already exists"}, 409
    author = Author(name=name)
    db.session.add(author)
    db.session.commit()
    return author.to_dict(), 201


@bp.get("/authors")
def list_authors():
    return [a.to_dict() for a in db.session.scalars(db.select(Author).order_by(Author.name))]


@bp.get("/authors/<int:author_id>")
def get_author(author_id):
    author = db.session.get(Author, author_id)
    if author is None:
        return {"error": "Author not found"}, 404
    return author.to_dict(with_books=True)


@bp.delete("/authors/<int:author_id>")
def delete_author(author_id):
    author = db.session.get(Author, author_id)
    if author is None:
        return {"error": "Author not found"}, 404
    db.session.delete(author)
    db.session.commit()
    return "", 204


@bp.post("/books")
def create_book():
    data = json_body()
    title, year, author_id = data.get("title"), data.get("year"), data.get("author_id")
    if not isinstance(title, str) or not title.strip():
        return {"error": "title is required"}, 400
    if not isinstance(year, int) or isinstance(year, bool):
        return {"error": "year must be an integer"}, 400
    author = db.session.get(Author, author_id) if isinstance(author_id, int) and not isinstance(author_id, bool) else None
    if author is None:
        return {"error": "Unknown author"}, 400
    book = Book(title=title.strip(), year=year, author=author)
    db.session.add(book)
    db.session.commit()
    return book.to_dict(), 201


@bp.get("/books/<int:book_id>")
def get_book(book_id):
    book = db.session.get(Book, book_id)
    if book is None:
        return {"error": "Book not found"}, 404
    return book.to_dict()


@bp.patch("/books/<int:book_id>")
def update_book(book_id):
    book = db.session.get(Book, book_id)
    if book is None:
        return {"error": "Book not found"}, 404
    data = json_body()
    if "available" in data:
        if not isinstance(data["available"], bool):
            return {"error": "available must be true or false"}, 400
        book.available = data["available"]
    if "title" in data:
        if not isinstance(data["title"], str) or not data["title"].strip():
            return {"error": "title must be a non-empty string"}, 400
        book.title = data["title"].strip()
    db.session.commit()
    return book.to_dict()


@bp.get("/books")
def list_books():
    page, per_page = positive_int("page", 1), positive_int("per_page", 10)
    if page is None or per_page is None:
        return {"error": "page and per_page must be positive integers"}, 400
    stmt = db.select(Book).order_by(Book.title)
    author_id = request.args.get("author_id")
    if author_id is not None:
        if not author_id.isdecimal() or len(author_id) > 9:
            return {"error": "author_id must be an integer"}, 400
        stmt = stmt.where(Book.author_id == int(author_id))
    available = request.args.get("available")
    if available is not None:
        if available.lower() not in ("true", "false"):
            return {"error": "available must be true or false"}, 400
        stmt = stmt.where(Book.available == (available.lower() == "true"))
    if q := request.args.get("q"):
        stmt = stmt.where(Book.title.ilike(f"%{q}%"))
    p = db.paginate(stmt, page=page, per_page=per_page, max_per_page=50, error_out=False)
    return {"items": [b.to_dict() for b in p.items], "page": p.page, "per_page": p.per_page,
            "total": p.total, "pages": p.pages}


@bp.get("/stats")
def stats():
    count = lambda stmt: db.session.scalar(stmt)  # noqa: E731
    return {"authors": count(db.select(func.count(Author.id))),
            "books": count(db.select(func.count(Book.id))),
            "available": count(db.select(func.count(Book.id)).where(Book.available.is_(True)))}
