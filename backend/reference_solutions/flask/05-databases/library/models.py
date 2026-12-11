"""Author and Book models."""

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .extensions import db


class Author(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    books: Mapped[list["Book"]] = relationship(back_populates="author", cascade="all, delete-orphan",
                                               order_by="Book.title")

    def to_dict(self, with_books=False):
        data = {"id": self.id, "name": self.name, "book_count": len(self.books)}
        if with_books:
            data["books"] = [b.to_dict() for b in self.books]
        return data


class Book(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    year: Mapped[int]
    available: Mapped[bool] = mapped_column(default=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("author.id"))
    author: Mapped["Author"] = relationship(back_populates="books")

    def to_dict(self):
        return {"id": self.id, "title": self.title, "year": self.year, "available": self.available,
                "author_id": self.author_id, "author": self.author.name}
