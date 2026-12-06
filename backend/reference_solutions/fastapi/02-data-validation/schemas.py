"""Pydantic models and their validators."""

from datetime import date, datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator


class Priority(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"


def _clean_title(v: str | None) -> str | None:
    if v is None:
        return v
    v = v.strip()
    if not v:
        raise ValueError("title must not be blank")
    if not 3 <= len(v) <= 100:
        raise ValueError("title must be 3-100 characters")
    return v


def _clean_tags(v: list[str] | None) -> list[str] | None:
    if v is None:
        return v
    out: list[str] = []
    for t in (x.strip().lower() for x in v):
        if t and t not in out:
            out.append(t)
    return out


def _check_due(v: date | None) -> date | None:
    if v is not None and v < date.today():
        raise ValueError("due_date cannot be in the past")
    return v


class TaskCreate(BaseModel):
    title: str
    description: str | None = Field(default=None, max_length=500)
    priority: Priority = Priority.medium
    due_date: date | None = None
    tags: list[str] = Field(default_factory=list, max_length=5)

    _title = field_validator("title")(classmethod(lambda cls, v: _clean_title(v)))
    _tags = field_validator("tags")(classmethod(lambda cls, v: _clean_tags(v)))
    _due = field_validator("due_date")(classmethod(lambda cls, v: _check_due(v)))


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = Field(default=None, max_length=500)
    priority: Priority | None = None
    due_date: date | None = None
    tags: list[str] | None = Field(default=None, max_length=5)
    completed: bool | None = None

    _title = field_validator("title")(classmethod(lambda cls, v: _clean_title(v)))
    _tags = field_validator("tags")(classmethod(lambda cls, v: _clean_tags(v)))
    _due = field_validator("due_date")(classmethod(lambda cls, v: _check_due(v)))


class Task(BaseModel):
    id: int
    title: str
    description: str | None = None
    priority: Priority
    due_date: date | None = None
    tags: list[str] = []
    completed: bool = False
    created_at: datetime


class Summary(BaseModel):
    total: int
    completed: int
    pending: int
    by_priority: dict[str, int]
