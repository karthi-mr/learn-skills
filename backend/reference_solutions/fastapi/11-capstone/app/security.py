from datetime import datetime, timedelta, timezone
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")
DbSession = Annotated[Session, Depends(get_db)]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    raw = password.encode()
    return len(raw) <= 72 and bcrypt.checkpw(raw, hashed.encode())  # bcrypt raises above 72 bytes


DUMMY_HASH = hash_password("anything")  # checked for unknown users, so both failures take the same time


def create_token(username: str) -> str:
    s = get_settings()
    exp = datetime.now(timezone.utc) + timedelta(minutes=s.jwt_minutes)
    return jwt.encode({"sub": username, "exp": exp}, s.jwt_secret.get_secret_value(), algorithm="HS256")


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    error = HTTPException(status.HTTP_401_UNAUTHORIZED, "Could not validate credentials", headers={"WWW-Authenticate": "Bearer"})
    try:
        username = jwt.decode(token, get_settings().jwt_secret.get_secret_value(), algorithms=["HS256"]).get("sub")
    except jwt.InvalidTokenError:
        raise error
    user = db.scalar(select(User).where(User.username == username))
    if user is None:
        raise error
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
