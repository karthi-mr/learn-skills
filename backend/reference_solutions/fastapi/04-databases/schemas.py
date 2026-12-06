"""Pydantic request / response models."""

from pydantic import BaseModel, ConfigDict, Field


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
