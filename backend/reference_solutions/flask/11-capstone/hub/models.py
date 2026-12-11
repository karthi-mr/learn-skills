from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .extensions import db


class User(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(30), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    bookmarks: Mapped[list["Bookmark"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    def to_dict(self):
        return {"id": self.id, "username": self.username}


class Bookmark(db.Model):
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("user.id"), index=True)
    url: Mapped[str] = mapped_column(String(2000))
    title: Mapped[str] = mapped_column(String(200))
    tags: Mapped[str] = mapped_column(String(1000), default="")   # comma-separated
    user: Mapped[User] = relationship(back_populates="bookmarks")

    @property
    def tag_list(self):
        return [t for t in self.tags.split(",") if t]

    def to_dict(self):
        return {"id": self.id, "url": self.url, "title": self.title, "tags": self.tag_list}
