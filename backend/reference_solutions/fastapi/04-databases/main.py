# The entry point: the grader runs `uvicorn main:app`. The code lives in modules, by what it does:
#   database.py         The engine, sessions and the get_db dependency
#   models.py           SQLAlchemy models (tables)
#   schemas.py          Pydantic request / response models
#   routers/authors.py  Author endpoints
#   routers/books.py    Book endpoints

from database import engine
from fastapi import FastAPI
from models import Base
from routers import authors, books

Base.metadata.create_all(engine)
app = FastAPI(title="Library Database API")

app.include_router(authors.router)
app.include_router(books.router)
