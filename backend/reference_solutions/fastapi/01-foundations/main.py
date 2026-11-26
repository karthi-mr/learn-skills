from enum import Enum

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

BOOKS = [
    {"id": 1, "title": "Dune", "author": "Frank Herbert", "year": 1965, "genre": "fiction"},
    {"id": 2, "title": "Sapiens", "author": "Yuval Noah Harari", "year": 2011, "genre": "history"},
    {"id": 3, "title": "A Brief History of Time", "author": "Stephen Hawking", "year": 1988, "genre": "science"},
    {"id": 4, "title": "Atomic Habits", "author": "James Clear", "year": 2018, "genre": "non-fiction"},
    {"id": 5, "title": "The Martian", "author": "Andy Weir", "year": 2011, "genre": "fiction"},
]


class Genre(str, Enum):
    fiction = "fiction"
    non_fiction = "non-fiction"
    science = "science"
    history = "history"


app = FastAPI(title="Book Catalog API")


@app.get("/")
def root():
    return {"message": "Welcome to the Book Catalog API"}


@app.get("/books", tags=["books"])
def list_books(genre: Genre | None = None, q: str | None = None, skip: int = 0, limit: int = 10):
    results = BOOKS
    if genre:
        results = [b for b in results if b["genre"] == genre.value]
    if q:
        results = [b for b in results if q.lower() in b["title"].lower()]
    return results[skip : skip + limit]


@app.get("/books/latest", tags=["books"])
def latest_book():
    return max(BOOKS, key=lambda b: b["year"])


@app.get("/books/{book_id}", tags=["books"])
def get_book(book_id: int):
    for book in BOOKS:
        if book["id"] == book_id:
            return book
    raise HTTPException(status_code=404, detail="Book not found")


@app.get("/genres/{genre}", tags=["genres"])
def books_by_genre(genre: Genre):
    books = [b for b in BOOKS if b["genre"] == genre.value]
    return {"genre": genre.value, "count": len(books), "books": books}


class BookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    author: str
    year: int = Field(ge=1450, le=2100)
    genre: Genre


@app.post("/books", status_code=201, tags=["books"])
def create_book(body: BookCreate):
    book = {"id": max(b["id"] for b in BOOKS) + 1, **body.model_dump(mode="json")}
    BOOKS.append(book)
    return book
