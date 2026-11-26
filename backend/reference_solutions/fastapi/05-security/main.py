from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field

SECRET_KEY = "reference-solution-secret-key-at-least-32-bytes"
ALGORITHM = "HS256"

USERS: dict[str, dict] = {}


def _seed_admin():
    hashed = bcrypt.hashpw(b"admin-password-123", bcrypt.gensalt()).decode()
    USERS["admin"] = {"id": 1, "username": "admin", "email": "admin@example.com", "role": "admin", "hashed_password": hashed}


@asynccontextmanager
async def lifespan(app):
    _seed_admin()
    yield


app = FastAPI(title="Secure Blog API", lifespan=lifespan)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")

POSTS: dict[int, dict] = {}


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


def create_token(username: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=30)
    return jwt.encode({"sub": username, "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)]) -> dict:
    error = HTTPException(status.HTTP_401_UNAUTHORIZED, "Could not validate credentials", headers={"WWW-Authenticate": "Bearer"})
    try:
        username = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM]).get("sub")
    except jwt.InvalidTokenError:
        raise error
    user = USERS.get(username)
    if not user:
        raise error
    return user


CurrentUser = Annotated[dict, Depends(get_current_user)]


@app.post("/auth/register", response_model=UserOut, status_code=201)
def register(body: RegisterIn):
    if body.username in USERS:
        raise HTTPException(409, "Username already taken")
    hashed = bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode()
    user = {"id": len(USERS) + 1, "username": body.username, "email": body.email, "role": "user", "hashed_password": hashed}
    USERS[body.username] = user
    return user


@app.post("/auth/token")
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    user = USERS.get(form.username)
    if not user or not bcrypt.checkpw(form.password.encode(), user["hashed_password"].encode()):
        raise HTTPException(401, "Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    return {"access_token": create_token(user["username"]), "token_type": "bearer"}


@app.get("/users/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@app.get("/posts", response_model=list[PostOut])
def list_posts():
    return list(POSTS.values())


@app.post("/posts", response_model=PostOut, status_code=201)
def create_post(body: PostIn, user: CurrentUser):
    post_id = max(POSTS, default=0) + 1
    POSTS[post_id] = {"id": post_id, **body.model_dump(), "owner": user["username"]}
    return POSTS[post_id]


def _own_post(post_id: int, user: dict, admin_ok: bool = False) -> dict:
    post = POSTS.get(post_id)
    if not post:
        raise HTTPException(404, "Post not found")
    if admin_ok and user["role"] == "admin":
        return post
    if post["owner"] != user["username"]:
        raise HTTPException(403, "You can only modify your own posts")
    return post


@app.put("/posts/{post_id}", response_model=PostOut)
def update_post(post_id: int, body: PostUpdate, user: CurrentUser):
    post = _own_post(post_id, user)
    post.update(body.model_dump(exclude_unset=True))
    return post


@app.delete("/posts/{post_id}", status_code=204)
def delete_post(post_id: int, user: CurrentUser):
    _own_post(post_id, user, admin_ok=True)
    del POSTS[post_id]


def require_admin(user: CurrentUser) -> dict:
    if user["role"] != "admin":
        raise HTTPException(403, "Admins only")
    return user


@app.get("/admin/users", response_model=list[UserOut], dependencies=[Depends(require_admin)])
def admin_users():
    return list(USERS.values())
