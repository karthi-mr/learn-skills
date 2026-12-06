"""Pydantic request / response models."""

from pydantic import BaseModel, EmailStr, Field


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=30)
    email: EmailStr
    password: str = Field(min_length=8)


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    role: str


class PostIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = ""


class PostUpdate(BaseModel):
    title: str | None = None
    content: str | None = None


class PostOut(BaseModel):
    id: int
    title: str
    content: str
    owner: str
