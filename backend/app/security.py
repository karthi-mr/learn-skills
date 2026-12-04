import hashlib
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import User

settings = get_settings()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def password_fingerprint(user: User) -> str:
    """Changes whenever the password does: tokens carry it, so changing or resetting the password signs out
    every other session and makes a used reset link worthless."""
    return hashlib.sha256(f"{user.id}:{user.password_hash}".encode()).hexdigest()[:16]


def create_access_token(user: User) -> str:
    expire = datetime.now(UTC) + timedelta(minutes=settings.jwt_expire_minutes)
    return jwt.encode({"sub": str(user.id), "fp": password_fingerprint(user), "exp": expire},
                      settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_reset_token(user: User) -> str:
    expire = datetime.now(UTC) + timedelta(minutes=settings.reset_token_minutes)
    return jwt.encode({"sub": str(user.id), "purpose": "reset", "fp": password_fingerprint(user), "exp": expire},
                      settings.jwt_secret, algorithm=settings.jwt_algorithm)


def user_from_reset_token(token: str, db: Session) -> User | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("purpose") != "reset":
            return None
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    if user is None or payload.get("fp") != password_fingerprint(user):
        return None                                   # already used (password changed since) or account gone
    return user


def create_verify_token(user: User) -> str:
    """The link in the confirm-your-email message. It names the address, so it only ever confirms that one."""
    expire = datetime.now(UTC) + timedelta(minutes=settings.verify_token_minutes)
    return jwt.encode({"sub": str(user.id), "purpose": "verify", "em": user.email, "exp": expire},
                      settings.jwt_secret, algorithm=settings.jwt_algorithm)


def user_from_verify_token(token: str, db: Session) -> User | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("purpose") != "verify":
            return None
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    if user is None or payload.get("em") != user.email:
        return None
    return user


def is_admin(user: User) -> bool:
    """The admin account is made on the server's command line (python -m app.create_admin), and accounts named in the
    server's ADMIN_EMAILS setting count too — never anything the app itself can change. The email must be confirmed."""
    return user.email_verified_at is not None and (bool(user.is_admin) or user.email.lower() in settings.admin_email_set)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if "purpose" in payload:                      # reset / attempt tokens are not logins
            raise unauthorized
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise unauthorized
    user = db.get(User, user_id)
    if user is None or payload.get("fp") != password_fingerprint(user):
        raise unauthorized
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not is_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only admins can do that")
    return user
