from datetime import date, datetime, timezone
from enum import Enum
from typing import Annotated

from fastapi import FastAPI, Path, Query, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="Task Manager API")


class TaskNotFound(Exception):
    def __init__(self, task_id: int):
        self.task_id = task_id


@app.exception_handler(TaskNotFound)
async def task_not_found(request: Request, exc: TaskNotFound):
    return JSONResponse(status_code=404, content={"error": "task_not_found", "task_id": exc.task_id})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": "validation_error", "details": jsonable_encoder(exc.errors())})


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


TASKS: dict[int, Task] = {}
_next_id = 1


def _get(task_id: int) -> Task:
    if task_id not in TASKS:
        raise TaskNotFound(task_id)
    return TASKS[task_id]


@app.post("/tasks", response_model=Task, status_code=status.HTTP_201_CREATED)
def create_task(body: TaskCreate):
    global _next_id
    task = Task(id=_next_id, created_at=datetime.now(timezone.utc), **body.model_dump())
    TASKS[task.id] = task
    _next_id += 1
    return task


@app.get("/tasks", response_model=list[Task])
def list_tasks(
    completed: bool | None = None,
    priority: Priority | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
):
    tasks = list(TASKS.values())
    if completed is not None:
        tasks = [t for t in tasks if t.completed == completed]
    if priority is not None:
        tasks = [t for t in tasks if t.priority == priority]
    return tasks[:limit]


@app.get("/tasks/summary", response_model=Summary)
def summary():
    tasks = list(TASKS.values())
    done = sum(t.completed for t in tasks)
    return Summary(
        total=len(tasks),
        completed=done,
        pending=len(tasks) - done,
        by_priority={p.value: sum(t.priority == p for t in tasks) for p in Priority},
    )


@app.get("/tasks/{task_id}", response_model=Task)
def get_task(task_id: Annotated[int, Path(gt=0)]):
    return _get(task_id)


@app.patch("/tasks/{task_id}", response_model=Task)
def update_task(task_id: Annotated[int, Path(gt=0)], patch: TaskUpdate):
    task = _get(task_id)
    updated = task.model_copy(update=patch.model_dump(exclude_unset=True))
    TASKS[task_id] = updated
    return updated


@app.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: Annotated[int, Path(gt=0)]):
    _get(task_id)
    del TASKS[task_id]
