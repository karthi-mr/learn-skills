import json
from datetime import UTC, date, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field, model_validator
from pydantic_core import PydanticCustomError
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from .. import mailer, pricing
from ..config import get_settings
from ..data_import import ImportError_, import_data
from ..db import get_db
from ..models import (
    Certificate,
    CouponRedemption,
    CourseUnlock,
    Enrollment,
    FlashcardReview,
    FocusSession,
    LessonNote,
    PaymentOrder,
    PlaygroundNotebook,
    PlaygroundSnippet,
    ProblemProgress,
    ProjectSkip,
    ProjectSubmission,
    QuizAttempt,
    SharedPlayground,
    StudyPlan,
    TopicPin,
    TopicViewMode,
    User,
)
from ..passwords import NewPassword, same_as_email
from ..ratelimit import client_ip, limiter
from ..security import (
    create_access_token,
    create_reset_token,
    create_verify_token,
    get_current_user,
    hash_password,
    is_admin,
    user_from_reset_token,
    user_from_verify_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()
LOGIN_WINDOW = 15 * 60


def _check_login_rate(request: Request, email: str) -> None:
    ip = client_ip(request)
    limiter.hit(f"login-ip:{ip}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    limiter.hit(f"login-acct:{email}", settings.login_attempts_per_account, LOGIN_WINDOW)


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: NewPassword

    @model_validator(mode="after")
    def _not_the_email(self) -> "RegisterIn":
        if same_as_email(self.password, self.email):
            raise PydanticCustomError("weak_password", "Don't use your email as your password")
        return self


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    email_verified: bool = False
    is_admin: bool = False


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, email=user.email,
                   email_verified=user.email_verified_at is not None, is_admin=is_admin(user))


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


def _token_for(user: User) -> TokenOut:
    return TokenOut(access_token=create_access_token(user), user=_user_out(user))


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, background: BackgroundTasks, db: Annotated[Session, Depends(get_db)]):
    limiter.hit(f"register-ip:{client_ip(request)}", settings.registrations_per_ip, 3600)
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    subject, text = _verify_email(user)                 # "confirm your email" (you can use the app meanwhile)
    background.add_task(mailer.send, user.email, subject, text, user.id)
    limiter.hit(f"verify-mail:{user.id}", settings.verification_emails_per_account, 3600)
    return _token_for(user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, db: Annotated[Session, Depends(get_db)]):
    email = body.email.lower()
    _check_login_rate(request, email)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    limiter.reset(f"login-acct:{email}")  # a successful login clears that account's failures
    return _token_for(user)


@router.post("/token", include_in_schema=True)
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()], request: Request, db: Annotated[Session, Depends(get_db)]):
    """OAuth2 form login — lets you use the Authorize button in /docs."""
    _check_login_rate(request, form.username.lower())
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    if not user or not verify_password(form.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    return {"access_token": create_access_token(user), "token_type": "bearer"}


@router.get("/me", response_model=UserOut)
def me(user: Annotated[User, Depends(get_current_user)]):
    return _user_out(user)


# ---------------------------------------------------------------- account self-service
CurrentUser = Annotated[User, Depends(get_current_user)]
DB = Annotated[Session, Depends(get_db)]


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


@router.patch("/me", response_model=UserOut)
def update_profile(body: ProfileIn, user: CurrentUser, db: DB):
    user.name = body.name.strip() or user.name
    db.commit()
    return _user_out(user)


class PasswordChangeIn(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: NewPassword


@router.post("/password", response_model=TokenOut)
def change_password(body: PasswordChangeIn, request: Request, user: CurrentUser, db: DB):
    """Change the password. Every other signed-in session is signed out; this one gets a fresh token."""
    limiter.hit(f"password-change:{user.id}", settings.login_attempts_per_account, LOGIN_WINDOW)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect")
    if same_as_email(body.new_password, user.email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Don't use your email as your password")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose a password different from the current one")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    limiter.reset(f"password-change:{user.id}")
    return _token_for(user)


class ForgotIn(BaseModel):
    email: EmailStr


FORGOT_REPLY = {"detail": "If an account uses that email, a reset link is on its way. It works once, for "
                          f"{settings.reset_token_minutes} minutes."}


def _reset_email(user: User) -> tuple[str, str]:
    link = f"{settings.public_url.rstrip('/')}/reset-password#token={create_reset_token(user)}"
    body = (f"Hi {user.name},\n\nSomeone (hopefully you) asked to reset your SkillForge password. "
            f"Open this link within {settings.reset_token_minutes} minutes to choose a new one:\n\n{link}\n\n"
            "The link works once. If you didn't ask for this, ignore this email — your password stays the same.\n")
    return "Reset your SkillForge password", body


@router.post("/forgot", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(body: ForgotIn, request: Request, background: BackgroundTasks, db: DB):
    """Email a single-use reset link. Always gives the same answer, so it can't reveal who has an account."""
    email = body.email.lower()
    limiter.hit(f"forgot-ip:{client_ip(request)}", settings.password_resets_per_ip, 3600)
    try:
        limiter.hit(f"forgot-acct:{email}", settings.password_resets_per_account, 3600)
    except HTTPException:
        return FORGOT_REPLY                           # quietly stop mail-bombing one address
    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        subject, text = _reset_email(user)
        background.add_task(mailer.send, user.email, subject, text, user.id)
    return FORGOT_REPLY


# ---------------------------------------------------------------- confirm your email
def _verify_email(user: User) -> tuple[str, str]:
    link = f"{settings.public_url.rstrip('/')}/verify-email#token={create_verify_token(user)}"
    days = max(1, settings.verify_token_minutes // (24 * 60))
    body = (f"Hi {user.name},\n\nWelcome to SkillForge! Please confirm that this is your email address "
            f"by opening this link within {days} day{'s' if days != 1 else ''}:\n\n{link}\n\n"
            "If you didn't create a SkillForge account, ignore this email.\n")
    return "Confirm your SkillForge email", body


class VerifyIn(BaseModel):
    token: str = Field(max_length=2000)


@router.post("/verify")
def verify_email(body: VerifyIn, request: Request, db: DB):
    """Open the link from the email (no sign-in needed: it may be opened on another device)."""
    limiter.hit(f"verify-ip:{client_ip(request)}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    user = user_from_verify_token(body.token, db)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This confirmation link is invalid or has expired. "
                                                         "Sign in and ask for a new one.")
    if user.email_verified_at is None:
        user.email_verified_at = datetime.now(UTC)
        db.commit()
    return {"detail": "Your email is confirmed. Thank you!", "email": user.email}


@router.post("/verify/resend", status_code=status.HTTP_202_ACCEPTED)
def resend_verification(user: CurrentUser, background: BackgroundTasks):
    if user.email_verified_at is not None:
        return {"detail": "Your email is already confirmed."}
    limiter.hit(f"verify-mail:{user.id}", settings.verification_emails_per_account, 3600,
                action=f"You've asked for {settings.verification_emails_per_account} confirmation emails in the last hour")
    subject, text = _verify_email(user)
    background.add_task(mailer.send, user.email, subject, text, user.id)
    return {"detail": f"We sent a new link to {user.email}. It may take a minute to arrive."}


class ResetIn(BaseModel):
    token: str = Field(max_length=2000)
    new_password: NewPassword


@router.post("/reset", response_model=TokenOut)
def reset_password(body: ResetIn, request: Request, db: DB):
    limiter.hit(f"reset-ip:{client_ip(request)}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    user = user_from_reset_token(body.token, db)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid, expired or already used. Ask for a new one.")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    limiter.reset(f"login-acct:{user.email}")
    return _token_for(user)


USER_TABLES = (QuizAttempt, ProjectSubmission, ProblemProgress, TopicPin, ProjectSkip, LessonNote, Certificate,
               TopicViewMode, Enrollment, FlashcardReview, FocusSession, StudyPlan, SharedPlayground, PlaygroundNotebook,
               PlaygroundSnippet, CourseUnlock, CouponRedemption)


def _row(obj: Any, skip: tuple[str, ...] = ("id", "user_id")) -> dict[str, Any]:
    out = {}
    for col in obj.__table__.columns:
        if col.name in skip:
            continue
        value = getattr(obj, col.name)
        out[col.name] = value.isoformat() if isinstance(value, (datetime, date)) else value
    return out


@router.get("/export")
def export_data(user: CurrentUser, db: DB):
    """Everything stored about you, as one JSON file (a GDPR-style data export)."""
    data: dict[str, Any] = {
        "exported_at": datetime.now(UTC).isoformat(),
        "app": settings.app_name,
        "profile": {"name": user.name, "email": user.email, "created_at": user.created_at.isoformat(),
                    "daily_goal": user.daily_goal, "weekly_goal": user.weekly_goal},
    }
    for model in USER_TABLES:
        rows = db.scalars(select(model).where(model.user_id == user.id).order_by(model.id)).all()
        data[model.__tablename__] = [_row(r) for r in rows]
    orders = db.scalars(select(PaymentOrder).where(PaymentOrder.user_id == user.id, PaymentOrder.status == "paid")
                        .order_by(PaymentOrder.id)).all()
    data["payments"] = [_row(o) for o in orders]
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    return JSONResponse(data, headers={"Content-Disposition": f'attachment; filename="skillforge-export-{stamp}.json"'})


IMPORT_MAX_BYTES = 10 * 1024 * 1024


@router.post("/import")
async def import_my_data(request: Request, user: CurrentUser, db: DB) -> dict[str, Any]:
    """Merge a "Download my data" file from another SkillForge install into this account (see app/data_import.py)."""
    limiter.hit(f"import:{user.id}", 10, 3600, "You've imported 10 files in the last hour")
    body = await request.body()
    if len(body) > IMPORT_MAX_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "That file is larger than 10 MB")
    try:
        data = json.loads(body)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That file isn't valid JSON") from exc
    before = pricing.xp_earned(db, user)
    try:
        report = import_data(db, user, data)
    except ImportError_ as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    # scores from another install can't be checked: the XP they add counts toward your level, not toward unlocking
    gained = max(0, pricing.xp_earned(db, user) - before)
    if gained:
        user.xp_imported = (user.xp_imported or 0) + gained
        db.commit()
    return {**report, "xp_imported": gained}


class DeleteIn(BaseModel):
    password: str = Field(max_length=128)
    confirm: Literal["DELETE"]


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(body: DeleteIn, user: CurrentUser, db: DB):
    """Permanently delete the account and everything linked to it (progress, notes, certificates)."""
    limiter.hit(f"password-change:{user.id}", settings.login_attempts_per_account, LOGIN_WINDOW)
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your password is incorrect")
    for model in USER_TABLES:
        db.execute(delete(model).where(model.user_id == user.id))
    # payment records stay (sales must be kept on record) but no longer point at the account
    db.execute(update(PaymentOrder).where(PaymentOrder.user_id == user.id).values(user_id=None))
    db.delete(user)
    db.commit()
    from ..grader.kernel import kernels
    kernels.shutdown(user.id)            # close any notebook kernels still running for this account
    return Response(status_code=status.HTTP_204_NO_CONTENT)
