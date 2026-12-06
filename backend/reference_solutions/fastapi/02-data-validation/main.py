# The entry point: the grader runs `uvicorn main:app`. The code lives in modules, by what it does:
#   errors.py   Custom exceptions
#   schemas.py  Pydantic models and their validators

from datetime import datetime, timezone
from typing import Annotated

from errors import TaskNotFound
from fastapi import FastAPI, Path, Query, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from schemas import Priority, Summary, Task, TaskCreate, TaskUpdate

app = FastAPI(title="Task Manager API")


@app.exception_handler(TaskNotFound)
async def task_not_found(request: Request, exc: TaskNotFound):
    return JSONResponse(status_code=404, content={"error": "task_not_found", "task_id": exc.task_id})


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": "validation_error", "details": jsonable_encoder(exc.errors())})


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
