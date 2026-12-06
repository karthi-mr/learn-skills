import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import LoginSession, User

settings = get_settings()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token", auto_error=False)

# The browser keeps its login in this cookie: HttpOnly (page scripts can't read it, so an injected script can't steal
# it), SameSite=Strict (other sites' pages never send it) and only on /api. A request authenticated by the cookie that
# changes something must also carry the X-SkillForge header: other sites can't add custom headers without CORS
# approval, so they can't forge one (CSRF). API clients and tests can still send `Authorization: Bearer <token>`.
SESSION_COOKIE = "skillforge_session"
CSRF_HEADER = "x-skillforge"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def set_session_cookie(response: Response, token: str, request: Request | None = None) -> None:
    secure = settings.public_url.startswith("https://") or (request is not None and request.url.scheme == "https")
    response.set_cookie(SESSION_COOKIE, token, max_age=settings.jwt_expire_minutes * 60, path="/api",
                        httponly=True, samesite="strict", secure=secure)


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/api", httponly=True, samesite="strict")


def request_token(request: Request, bearer: str | None = Depends(oauth2_scheme)) -> str | None:
    """The login token of this request: the Authorization header, else the session cookie (with the CSRF check)."""
    if bearer:
        return bearer
    token = request.cookies.get(SESSION_COOKIE)
    if token and request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != "1":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing the X-SkillForge header (cross-site request refused)")
    return token


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()


# Checked against when the email has no account, so a wrong email takes as long as a wrong password
# (the time a login takes doesn't reveal who has an account).
_DUMMY_HASH = bcrypt.hashpw(b"not-a-real-password", bcrypt.gensalt()).decode()


def check_login(user: User | None, password: str) -> bool:
    if user is None:
        verify_password(password, _DUMMY_HASH)
        return False
    return verify_password(password, user.password_hash)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def password_fingerprint(user: User) -> str:
    """Changes whenever the password does: tokens carry it, so changing or resetting the password signs out
    every other session and makes a used reset link worthless."""
    return hashlib.sha256(f"{user.id}:{user.password_hash}".encode()).hexdigest()[:16]


def _aware(value: datetime | None) -> datetime | None:
    """SQLite gives back naive datetimes; everything here is UTC."""
    return value.replace(tzinfo=UTC) if value is not None and value.tzinfo is None else value


def create_access_token(user: User, db: Session, request: Request | None = None, two_factor: bool = False) -> str:
    """A new login: a signed token plus its row in login_sessions (the token only works while the row exists)."""
    now = datetime.now(UTC)
    expire = now + timedelta(minutes=settings.jwt_expire_minutes)
    jti = secrets.token_hex(16)
    prune_sessions(db)
    db.add(LoginSession(
        jti=jti, user_id=user.id, created_at=now, last_seen_at=now, expires_at=expire, two_factor=two_factor,
        user_agent=(request.headers.get("user-agent", "") if request is not None else "")[:300],
        ip=_client_ip(request)[:64] if request is not None else "",
    ))
    db.commit()
    claims = {"sub": str(user.id), "fp": password_fingerprint(user), "exp": expire, "jti": jti}
    if two_factor:
        claims["mfa"] = True
    return jwt.encode(claims, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _client_ip(request: Request) -> str:
    from .ratelimit import client_ip
    return client_ip(request)


def prune_sessions(db: Session) -> int:
    """Forget logins whose token has expired anyway."""
    gone = db.query(LoginSession).filter(LoginSession.expires_at < datetime.now(UTC)).delete()
    db.commit()
    return gone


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


SEEN_EVERY = timedelta(minutes=5)          # how often a session's "last active" time is written


def get_current_user(request: Request, token: str | None = Depends(request_token), db: Session = Depends(get_db)) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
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
    jti = payload.get("jti")
    request.state.session_jti, request.state.two_factor = jti, bool(payload.get("mfa"))
    if jti:                                       # tokens from before v1.0.126 have none: they work until they expire
        session = db.query(LoginSession).filter(LoginSession.jti == jti).one_or_none()
        if session is None or session.user_id != user.id:
            raise unauthorized                    # logged out, or signed out from another device
        now = datetime.now(UTC)
        if now - _aware(session.last_seen_at) > SEEN_EVERY:
            session.last_seen_at = now
            db.commit()
    return user


def revoke_token(token: str, db: Session) -> None:
    """Log out: this token stops working at once (others — other devices — keep theirs)."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return
    if payload.get("jti"):
        db.query(LoginSession).filter(LoginSession.jti == str(payload["jti"])).delete()
        db.commit()


def require_admin(request: Request, user: User = Depends(get_current_user)) -> User:
    if not is_admin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only admins can do that")
    if settings.admin_require_2fa and not getattr(request.state, "two_factor", False):
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "The admin pages need two-step sign-in: turn it on in Account settings, then sign in "
                            "again with a code from your authenticator app.")
    return user
