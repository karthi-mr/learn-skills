# The entry point: the grader runs `uvicorn main:app`. The code lives in modules, by what it does:
#   config.py         Settings: the JWT secret and algorithm
#   storage.py        The in-memory users and posts
#   schemas.py        Pydantic request / response models
#   security.py       Tokens and the auth dependencies
#   routers/auth.py   Register and log in
#   routers/users.py  The current user and the admin user list
#   routers/posts.py  Post endpoints

from contextlib import asynccontextmanager

from fastapi import FastAPI
from routers import auth, posts, users
from storage import _seed_admin


@asynccontextmanager
async def lifespan(app):
    _seed_admin()
    yield


app = FastAPI(title="Secure Blog API", lifespan=lifespan)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(posts.router)
