import datetime as dt
from enum import Enum
from typing import Annotated, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field

T = TypeVar("T")


class Priority(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"


class Status(str, Enum):
    todo = "todo"
    in_progress = "in_progress"
    done = "done"


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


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
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: str
    role: str


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str | None
    owner: str


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    priority: Priority = Priority.medium
    due_date: dt.date | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    priority: Priority | None = None
    status: Status | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    priority: Priority
    status: Status
    due_date: dt.date | None


class ActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    event: str
    task_id: int
