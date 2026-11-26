from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

DATABASE_URL = "sqlite:///./todos.db"
API_TOKEN = "secret-token"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Todo(Base):
    __tablename__ = "todos"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(100))
    done: Mapped[bool] = mapped_column(default=False)


Base.metadata.create_all(engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def verify_token(x_token: Annotated[str | None, Header()] = None):
    if x_token != API_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid token")


class TodoIn(BaseModel):
    title: str = Field(min_length=1, max_length=100)


class TodoUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=100)
    done: bool | None = None


class TodoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    done: bool


app = FastAPI(title="Todo API")
DB = Annotated[Session, Depends(get_db)]


def get_todo_or_404(db: Session, todo_id: int) -> Todo:
    todo = db.get(Todo, todo_id)
    if todo is None:
        raise HTTPException(status_code=404, detail="Todo not found")
    return todo


@app.post("/todos", response_model=TodoOut, status_code=201, dependencies=[Depends(verify_token)])
def create_todo(body: TodoIn, db: DB):
    todo = Todo(title=body.title)
    db.add(todo)
    db.commit()
    db.refresh(todo)
    return todo


@app.get("/todos", response_model=list[TodoOut])
def list_todos(db: DB, done: bool | None = None):
    stmt = select(Todo).order_by(Todo.id)
    if done is not None:
        stmt = stmt.where(Todo.done == done)
    return db.scalars(stmt).all()


@app.get("/todos/{todo_id}", response_model=TodoOut)
def get_todo(todo_id: int, db: DB):
    return get_todo_or_404(db, todo_id)


@app.patch("/todos/{todo_id}", response_model=TodoOut, dependencies=[Depends(verify_token)])
def update_todo(todo_id: int, body: TodoUpdate, db: DB):
    todo = get_todo_or_404(db, todo_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(todo, field, value)
    db.commit()
    db.refresh(todo)
    return todo


@app.delete("/todos/{todo_id}", status_code=204, dependencies=[Depends(verify_token)])
def delete_todo(todo_id: int, db: DB):
    todo = get_todo_or_404(db, todo_id)
    db.delete(todo)
    db.commit()
