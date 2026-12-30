"""Pydantic request / response models."""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, EmailStr, Field


def fits_bcrypt(password: str) -> str:
    if len(password.encode()) > 72:  # bytes, not characters: bcrypt raises ValueError above this
        raise ValueError("password is too long (72 bytes at most)")
    return password


Password = Annotated[str, Field(min_length=8), AfterValidator(fits_bcrypt)]


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=30)
    email: EmailStr
    password: Password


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
