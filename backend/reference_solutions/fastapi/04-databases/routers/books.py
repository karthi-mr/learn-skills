"""Book endpoints."""

from typing import Annotated

from database import DB
from fastapi import APIRouter, HTTPException, Query
from models import Author, Book
from schemas import BookCreate, BookOut, BookUpdate
from sqlalchemy import select
from sqlalchemy.orm import Session

router = APIRouter()


@router.post("/books", response_model=BookOut, status_code=201)
def create_book(body: BookCreate, db: DB):
    if db.get(Author, body.author_id) is None:
        raise HTTPException(404, "Author not found")
    book = Book(**body.model_dump())
    db.add(book)
    db.commit()
    db.refresh(book)
    return book


@router.get("/books", response_model=list[BookOut])
def list_books(
    db: DB,
    author_id: int | None = None,
    year_from: int | None = None,
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
):
    stmt = select(Book)
    if author_id is not None:
        stmt = stmt.where(Book.author_id == author_id)
    if year_from is not None:
        stmt = stmt.where(Book.year >= year_from)
    return db.scalars(stmt.order_by(Book.id).offset(skip).limit(limit)).all()


def _book(db: Session, book_id: int) -> Book:
    book = db.get(Book, book_id)
    if not book:
        raise HTTPException(404, "Book not found")
    return book


@router.get("/books/{book_id}", response_model=BookOut)
def get_book(book_id: int, db: DB):
    return _book(db, book_id)


@router.put("/books/{book_id}", response_model=BookOut)
def update_book(book_id: int, body: BookUpdate, db: DB):
    book = _book(db, book_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(book, k, v)
    db.commit()
    db.refresh(book)
    return book


@router.delete("/books/{book_id}", status_code=204)
def delete_book(book_id: int, db: DB):
    db.delete(_book(db, book_id))
    db.commit()
