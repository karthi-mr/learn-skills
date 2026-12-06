"""Author endpoints."""

from database import DB
from fastapi import APIRouter, HTTPException
from models import Author
from schemas import AuthorCreate, AuthorOut, AuthorWithBooks
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

router = APIRouter()


@router.post("/authors", response_model=AuthorOut, status_code=201)
def create_author(body: AuthorCreate, db: DB):
    if db.scalar(select(Author).where(Author.name == body.name)):
        raise HTTPException(409, "Author already exists")
    author = Author(**body.model_dump())
    db.add(author)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Author already exists")
    db.refresh(author)
    return author


@router.get("/authors/{author_id}", response_model=AuthorWithBooks)
def get_author(author_id: int, db: DB):
    author = db.get(Author, author_id)
    if not author:
        raise HTTPException(404, "Author not found")
    return author
