import time
from collections import defaultdict, deque
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from app.config import get_settings
from app.models import User
from app.schemas import RegisterIn, UserOut
from app.security import DUMMY_HASH, CurrentUser, DbSession, create_token, hash_password, verify_password

router = APIRouter(tags=["auth"])
FAILURES: dict[str, deque] = defaultdict(deque)


@router.post("/auth/register", response_model=UserOut, status_code=201)
def register(body: RegisterIn, db: DbSession):
    if db.scalar(select(User).where(User.username == body.username)):
        raise HTTPException(409, "Username already taken")
    user = User(username=body.username, email=body.email, hashed_password=hash_password(body.password), role="member")
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/auth/token")
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
    s = get_settings()
    now = time.monotonic()
    q = FAILURES[form.username]
    while q and q[0] <= now - s.login_window_seconds:
        q.popleft()
    if len(q) >= s.login_max_failures:
        retry = int(s.login_window_seconds - (now - q[0])) + 1
        raise HTTPException(429, "Too many failed login attempts", headers={"Retry-After": str(retry)})
    user = db.scalar(select(User).where(User.username == form.username))
    password_ok = verify_password(form.password, user.hashed_password if user else DUMMY_HASH)
    if not user or not password_ok:
        q.append(now)
        raise HTTPException(401, "Incorrect username or password", headers={"WWW-Authenticate": "Bearer"})
    q.clear()
    return {"access_token": create_token(user.username), "token_type": "bearer"}


@router.get("/users/me", response_model=UserOut)
def me(user: CurrentUser):
    return user
