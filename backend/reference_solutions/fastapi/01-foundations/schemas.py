"""Request models and enums."""

from enum import Enum

from pydantic import BaseModel, Field


class Genre(str, Enum):
    fiction = "fiction"
    non_fiction = "non-fiction"
    science = "science"
    history = "history"


class BookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    author: str
    year: int = Field(ge=1450, le=2100)
    genre: Genre
