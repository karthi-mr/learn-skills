from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import ForeignKey, String, create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker

engine = create_engine("sqlite:///./library.db", connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Author(Base):
    __tablename__ = "authors"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    bio: Mapped[str | None]
    books: Mapped[list["Book"]] = relationship(back_populates="author", cascade="all, delete-orphan")


class Book(Base):
    __tablename__ = "books"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    year: Mapped[int]
    author_id: Mapped[int] = mapped_column(ForeignKey("authors.id"))
    author: Mapped[Author] = relationship(back_populates="books")


Base.metadata.create_all(engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


DB = Annotated[Session, Depends(get_db)]


class AuthorCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    bio: str | None = None


class BookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    year: int
    author_id: int


class BookUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    year: int | None = None


class BookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    year: int
    author_id: int


class AuthorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    bio: str | None


class AuthorWithBooks(AuthorOut):
    books: list[BookOut] = []


app = FastAPI(title="Library Database API")


@app.post("/authors", response_model=AuthorOut, status_code=201)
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


@app.get("/authors/{author_id}", response_model=AuthorWithBooks)
def get_author(author_id: int, db: DB):
    author = db.get(Author, author_id)
    if not author:
        raise HTTPException(404, "Author not found")
    return author


@app.post("/books", response_model=BookOut, status_code=201)
def create_book(body: BookCreate, db: DB):
    if db.get(Author, body.author_id) is None:
        raise HTTPException(404, "Author not found")
    book = Book(**body.model_dump())
    db.add(book)
    db.commit()
    db.refresh(book)
    return book


@app.get("/books", response_model=list[BookOut])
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


@app.get("/books/{book_id}", response_model=BookOut)
def get_book(book_id: int, db: DB):
    return _book(db, book_id)


@app.put("/books/{book_id}", response_model=BookOut)
def update_book(book_id: int, body: BookUpdate, db: DB):
    book = _book(db, book_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(book, k, v)
    db.commit()
    db.refresh(book)
    return book


@app.delete("/books/{book_id}", status_code=204)
def delete_book(book_id: int, db: DB):
    db.delete(_book(db, book_id))
    db.commit()
