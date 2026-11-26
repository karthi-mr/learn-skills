from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import Activity, Project, Task, User
from app.schemas import ActivityOut, Page, Priority, ProjectIn, ProjectOut, Status, TaskIn, TaskOut, TaskUpdate
from app.security import CurrentUser, DbSession

router = APIRouter(tags=["projects"])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


def record_activity(project_id: int, event: str, task_id: int) -> None:
    with SessionLocal() as db:            # fresh session: the request's one is closed
        db.add(Activity(project_id=project_id, event=event, task_id=task_id))
        db.commit()


def get_project_for(db: Session, project_id: int, user: User) -> Project:
    project = db.get(Project, project_id)
    if project is None or (project.owner_id != user.id and user.role != "admin"):
        raise HTTPException(404, "Project not found")
    return project


def paginate(db: Session, stmt, limit: int, offset: int):
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    items = db.scalars(stmt.offset(offset).limit(limit)).all()
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(body: ProjectIn, user: CurrentUser, db: DbSession):
    project = Project(**body.model_dump(), owner_id=user.id)
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.get("/projects", response_model=Page[ProjectOut])
def list_projects(user: CurrentUser, db: DbSession, limit: Limit = 20, offset: Offset = 0):
    stmt = select(Project).order_by(Project.id)
    if user.role != "admin":
        stmt = stmt.where(Project.owner_id == user.id)
    return paginate(db, stmt, limit, offset)


@router.get("/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, user: CurrentUser, db: DbSession):
    return get_project_for(db, project_id, user)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, user: CurrentUser, db: DbSession):
    db.delete(get_project_for(db, project_id, user))
    db.commit()


@router.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=201)
def create_task(project_id: int, body: TaskIn, user: CurrentUser, db: DbSession, background: BackgroundTasks):
    get_project_for(db, project_id, user)
    task = Task(project_id=project_id, title=body.title, priority=body.priority.value, due_date=body.due_date)
    db.add(task)
    db.commit()
    db.refresh(task)
    background.add_task(record_activity, project_id, "task_created", task.id)
    return task


@router.get("/projects/{project_id}/tasks", response_model=Page[TaskOut])
def list_tasks(project_id: int, user: CurrentUser, db: DbSession, status: Status | None = None,
               priority: Priority | None = None, limit: Limit = 20, offset: Offset = 0):
    get_project_for(db, project_id, user)
    stmt = select(Task).where(Task.project_id == project_id).order_by(Task.id)
    if status:
        stmt = stmt.where(Task.status == status.value)
    if priority:
        stmt = stmt.where(Task.priority == priority.value)
    return paginate(db, stmt, limit, offset)


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: int, body: TaskUpdate, user: CurrentUser, db: DbSession, background: BackgroundTasks):
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(404, "Task not found")
    get_project_for(db, task.project_id, user)
    for field, value in body.model_dump(exclude_unset=True, mode="json").items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    background.add_task(record_activity, task.project_id, "task_updated", task.id)
    return task


@router.get("/projects/{project_id}/activity", response_model=list[ActivityOut])
def activity(project_id: int, user: CurrentUser, db: DbSession):
    get_project_for(db, project_id, user)
    return db.scalars(select(Activity).where(Activity.project_id == project_id).order_by(Activity.id)).all()
