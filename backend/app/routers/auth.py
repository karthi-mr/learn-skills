import json
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field, model_validator
from pydantic_core import PydanticCustomError
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from .. import mailer, pricing, totp
from ..config import get_settings
from ..data_import import ImportError_, import_data
from ..db import get_db
from ..models import (
    AccessPass,
    Certificate,
    CouponRedemption,
    CourseUnlock,
    Enrollment,
    FlashcardReview,
    FocusSession,
    LessonFeedback,
    LessonNote,
    LoginSession,
    ModulePlacement,
    Passkey,
    PathCertificate,
    PaymentOrder,
    PlacementTest,
    PlaygroundNotebook,
    PlaygroundSnippet,
    ProblemProgress,
    ProjectSkip,
    ProjectSubmission,
    PublicProfile,
    QuizAttempt,
    QuizMistake,
    SharedPlayground,
    StudyPlan,
    TopicPin,
    TopicViewMode,
    User,
    WebAuthnChallenge,
    utcnow,
)
from ..passwords import NewPassword, same_as_email
from ..ratelimit import client_ip, limiter
from ..security import (
    _aware,
    check_login,
    clear_session_cookie,
    create_access_token,
    create_reset_token,
    create_verify_token,
    get_current_user,
    hash_password,
    is_admin,
    request_token,
    revoke_token,
    set_session_cookie,
    user_from_reset_token,
    user_from_verify_token,
    verify_password,
)
from .legal import POLICIES_UPDATED

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()
LOGIN_WINDOW = 15 * 60


def _check_login_rate(request: Request, email: str) -> None:
    ip = client_ip(request)
    limiter.hit(f"login-ip:{ip}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    limiter.hit(f"login-acct:{email}", settings.login_attempts_per_account, LOGIN_WINDOW)


ADULT_REQUIRED = ("Please confirm you're 18 or older and agree to the Terms of Service and Privacy Policy — "
                  "SkillForge accounts are for adults only.")


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: NewPassword
    # the sign-up checkbox: "I'm 18 or older and agree to the Terms of Service and Privacy Policy" (SkillForge is for
    # adults only: India's DPDP Act needs verifiable parental consent for anyone younger, which a checkbox can't give)
    adult: bool = False
    referral: str = Field(default="", max_length=40)   # a friend's referral code (app/referrals.py), optional

    @model_validator(mode="after")
    def _not_the_email(self) -> "RegisterIn":
        if not self.adult:
            raise PydanticCustomError("adult_required", ADULT_REQUIRED)
        if same_as_email(self.password, self.email):
            raise PydanticCustomError("weak_password", "Don't use your email as your password")
        return self


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    code: str | None = Field(default=None, max_length=12, description="The 6-digit code, if two-step sign-in is on")


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    email_verified: bool = False
    is_admin: bool = False
    two_factor: bool = False
    recovery_codes_left: int | None = None      # two-step sign-in's unused recovery codes (None when it's off)
    tour_seen: bool = True                      # False: show the first-visit tour
    weekly_email: bool = True                   # the weekly progress email (Account → Emails)


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, email=user.email,
                   email_verified=user.email_verified_at is not None, is_admin=is_admin(user),
                   two_factor=user.totp_enabled_at is not None,
                   recovery_codes_left=len(user.totp_recovery or []) if user.totp_enabled_at is not None else None,
                   tour_seen=user.tour_seen_at is not None, weekly_email=bool(user.weekly_email))


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


def _token_for(user: User, db: Session, response: Response | None = None, request: Request | None = None,
               two_factor: bool = False) -> TokenOut:
    """A new login token — also set as the browser's HttpOnly session cookie."""
    token = create_access_token(user, db, request, two_factor)
    if response is not None:
        set_session_cookie(response, token, request)
    return TokenOut(access_token=token, user=_user_out(user))


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, response: Response, background: BackgroundTasks,
             db: Annotated[Session, Depends(get_db)]):
    limiter.hit(f"register-ip:{client_ip(request)}", settings.registrations_per_ip, 3600)
    email = body.email.lower()
    existing = db.scalar(select(User).where(User.email == email))
    if settings.private_signup:
        return _private_signup(body, existing, background, db)
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password), **_consent(),
                **_referred(db, body.referral))
    db.add(user)
    _note_device(user, request, background)             # the browser it was made in counts as known
    db.commit()
    db.refresh(user)
    subject, text = _verify_email(user)                 # "confirm your email" (you can use the app meanwhile)
    background.add_task(mailer.send, user.email, subject, text, user.id)
    limiter.hit(f"verify-mail:{user.id}", settings.verification_emails_per_account, 3600)
    return _token_for(user, db, response, request)


def _referred(db: Session, code: str) -> dict[str, Any]:
    """Who invited the new account, from the referral code typed (or carried in by a ?ref= link). Unknown codes are
    ignored: sign-up never fails over one."""
    from .. import referrals
    friend = referrals.referrer_for(db, code) if code.strip() else None
    return {"referred_by_id": friend.id} if friend else {}


def _consent() -> dict[str, Any]:
    """What a new account records about its sign-up checkbox: when, and which version of the policies."""
    return {"consent_at": datetime.now(UTC), "consent_version": POLICIES_UPDATED}


SIGNUP_PENDING = {"pending": True,
                  "detail": "Almost there — we've emailed you a link. Open it to confirm your address, then sign in."}


def _private_signup(body: RegisterIn, existing: User | None, background: BackgroundTasks, db: Session) -> JSONResponse:
    """PRIVATE_SIGNUP: the same answer whether or not the email has an account, so sign-up can't be used to find out
    who uses SkillForge. A new account works once its email is confirmed; the owner of an existing one gets a note."""
    if existing is None:
        user = User(name=body.name.strip(), email=body.email.lower(), password_hash=hash_password(body.password),
                    **_consent(), **_referred(db, body.referral))
        db.add(user)
        db.commit()
        db.refresh(user)
        subject, text = _verify_email(user)
        background.add_task(mailer.send, user.email, subject, text, user.id)
    else:
        try:
            limiter.hit(f"signup-note:{existing.id}", settings.verification_emails_per_account, 3600)
        except HTTPException:
            return JSONResponse(SIGNUP_PENDING, status_code=status.HTTP_202_ACCEPTED)
        text = (f"Hi {existing.name},\n\nSomeone tried to create a SkillForge account with this email, but you already "
                f"have one. Sign in at {settings.public_url.rstrip('/')}/login — or use \"Forgot password\" there if you "
                "need a new password. If it wasn't you, ignore this email.\n")
        background.add_task(mailer.send, existing.email, "You already have a SkillForge account", text, existing.id)
    return JSONResponse(SIGNUP_PENDING, status_code=status.HTTP_202_ACCEPTED)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, response: Response, background: BackgroundTasks,
          db: Annotated[Session, Depends(get_db)]):
    email = body.email.lower()
    _check_login_rate(request, email)
    user = db.scalar(select(User).where(User.email == email))
    _password_or_fail(user, body.password, background, db)
    if settings.private_signup and user.email_verified_at is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "Confirm your email first — open the link we emailed you when you signed up.")
    two_factor = False
    if user.totp_enabled_at is not None:
        if not body.code:
            return JSONResponse(TWO_FACTOR_NEEDED, status_code=status.HTTP_401_UNAUTHORIZED)
        used = _second_factor(user, body.code)
        if used is None:
            _failed_login(user, background, db)
            return JSONResponse({**TWO_FACTOR_NEEDED, "detail": "That code isn't right (or was already used) — "
                                 "enter the current code from your authenticator app, or a recovery code."},
                                status_code=status.HTTP_401_UNAUTHORIZED)
        if used == "recovery":
            _recovery_code_used(user, request, background)
        two_factor = True
    user.failed_logins, user.locked_until = 0, None
    _note_device(user, request, background)
    db.commit()
    limiter.reset(f"login-acct:{email}")  # a successful login clears that account's failures
    return _token_for(user, db, response, request, two_factor)


def device_name(ua: str) -> str:
    """"Chrome on macOS" from a User-Agent (the Account page's list says the same)."""
    browser = next((name for key, name in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"), ("Chrome/", "Chrome"),
                                           ("Safari/", "Safari")) if key in ua), None)
    system = next((name for keys, name in ((("iPhone", "iPad"), "iOS"), (("Android",), "Android"),
                                           (("Mac OS X", "Macintosh"), "macOS"), (("Windows",), "Windows"), (("Linux",), "Linux"))
                   if any(k in ua for k in keys)), None)
    if browser:
        return f"{browser} on {system}" if system else browser
    return (ua.split("/")[0].split(" ")[0][:40] or "an API client") if ua else "an unknown device"


KNOWN_DEVICES = 20


def _note_device(user: User, request: Request, background: BackgroundTasks) -> None:
    """Remember the browser this sign-in came from; if the account has signed in before but never from this one,
    email the owner (someone else may have the password)."""
    import hashlib
    ua = request.headers.get("user-agent", "")
    mark = hashlib.sha256(ua.encode()).hexdigest()[:16]
    known = list(user.known_devices or [])
    if mark in known:
        return
    user.known_devices = (known + [mark])[-KNOWN_DEVICES:]
    if not known:
        return                                    # the first sign-in we've recorded: nothing to compare with
    when = datetime.now(UTC).strftime("%d %b %Y, %H:%M UTC")
    text = (f"Hi {user.name},\n\nYour SkillForge account was just signed in from a new device:\n\n"
            f"    {device_name(ua)}\n    IP address {client_ip(request)}\n    {when}\n\n"
            "If this was you, there's nothing to do. If it wasn't, change your password now (Account settings), sign out "
            f"the devices you don't recognise there, and turn on two-step sign-in: {settings.public_url.rstrip('/')}/account#security\n")
    background.add_task(mailer.send, user.email, "New sign-in to your SkillForge account", text, user.id)


TWO_FACTOR_NEEDED = {"two_factor_required": True, "detail": "Enter the 6-digit code from your authenticator app."}


def _second_factor(user: User, code: str | None) -> str | None:
    """Check two-step sign-in's second step: "app" (a current authenticator code, which can't be used again) or
    "recovery" (a one-time recovery code, now used up), else None. The caller commits."""
    if not code:
        return None
    if totp.is_recovery_code(code):
        left = totp.use_recovery_code(user.totp_recovery, code)
        if left is None:
            return None
        user.totp_recovery = left
        return "recovery"
    step = totp.verify(user.totp_secret or "", code, user.totp_last_step)
    if step is None:
        return None
    user.totp_last_step = step
    return "app"


def _recovery_code_used(user: User, request: Request, background: BackgroundTasks) -> None:
    left = len(user.totp_recovery or [])
    text = (f"Hi {user.name},\n\nA recovery code was just used to sign in to your SkillForge account "
            f"({device_name(request.headers.get('user-agent', ''))}, IP address {client_ip(request)}). "
            f"You have {left} recovery code{'' if left == 1 else 's'} left.\n\n"
            "If this was you and you've lost your authenticator app, set it up again: Account settings → Two-step "
            "sign-in → turn it off with a recovery code, then on again. New recovery codes come with it.\n"
            "If it wasn't you, change your password now and sign out the devices you don't recognise: "
            f"{settings.public_url.rstrip('/')}/account#security\n")
    background.add_task(mailer.send, user.email, "A recovery code was used on your SkillForge account", text, user.id)


def _locked_error(until: datetime) -> HTTPException:
    minutes = max(1, int((until - datetime.now(UTC)).total_seconds() // 60) + 1)
    return HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Too many attempts — please wait {minutes} minutes and try again.",
                         headers={"Retry-After": str(minutes * 60)})


def _password_or_fail(user: User | None, password: str, background: BackgroundTasks, db: Session) -> None:
    """Check the password; wrong ones count toward locking the account (LOGIN_LOCKOUT_AFTER in a row). A locked
    account answers like the rate limit does for any email, so it doesn't reveal that the account exists."""
    until = _aware(user.locked_until) if user is not None else None
    if until is not None and until > datetime.now(UTC):
        check_login(None, password)               # same time as a real check
        raise _locked_error(until)
    if not check_login(user, password):
        if user is not None:
            _failed_login(user, background, db)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")


def _failed_login(user: User, background: BackgroundTasks, db: Session) -> None:
    user.failed_logins = (user.failed_logins or 0) + 1
    if user.failed_logins >= settings.login_lockout_after:
        user.failed_logins = 0
        user.locked_until = datetime.now(UTC) + timedelta(minutes=settings.login_lockout_minutes)
        text = (f"Hi {user.name},\n\nThere were {settings.login_lockout_after} wrong sign-in attempts on your SkillForge "
                f"account in a row, so signing in is paused for {settings.login_lockout_minutes} minutes. If that "
                f"wasn't you, change your password (Account settings, or \"Forgot password\" at "
                f"{settings.public_url.rstrip('/')}/login) and consider turning on two-step sign-in.\n")
        db.commit()
        try:            # now, not as a background task: those are dropped when the request ends in an error
            mailer.send(user.email, "Sign-in to SkillForge paused after wrong passwords", text, user.id)
        except Exception:  # noqa: BLE001 — the lock matters more than the note
            pass
    db.commit()


@router.post("/token", include_in_schema=True)
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()], request: Request, background: BackgroundTasks,
          db: Annotated[Session, Depends(get_db)]):
    """OAuth2 form login — lets you use the Authorize button in /docs. Accounts with two-step sign-in use
    POST /api/auth/login with `code` instead."""
    _check_login_rate(request, form.username.lower())
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    _password_or_fail(user, form.password, background, db)
    if user.totp_enabled_at is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "This account uses two-step sign-in: use POST /api/auth/login with `code`.")
    user.failed_logins, user.locked_until = 0, None
    _note_device(user, request, background)
    db.commit()
    return {"access_token": create_access_token(user, db, request), "token_type": "bearer"}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(token: Annotated[str | None, Depends(request_token)], user: Annotated[User, Depends(get_current_user)],
           db: Annotated[Session, Depends(get_db)]) -> Response:
    """Sign this browser out: its login token stops working on the server too, and the session cookie goes."""
    if token:
        revoke_token(token, db)
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(resp)
    return resp


@router.post("/session", response_model=UserOut)
def session_from_token(request: Request, response: Response, user: Annotated[User, Depends(get_current_user)]):
    """Move a login token that an older version of the app kept in the browser's storage into the HttpOnly
    session cookie (sent with `Authorization: Bearer <token>`)."""
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        set_session_cookie(response, auth[7:].strip(), request)
    return _user_out(user)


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


class TourIn(BaseModel):
    seen: bool = True


@router.post("/me/tour", response_model=UserOut)
def set_tour(body: TourIn, user: CurrentUser, db: DB):
    """The first-visit tour was finished or skipped (seen=true), or the learner asked to see it again (false)."""
    user.tour_seen_at = utcnow() if body.seen else None
    db.commit()
    return _user_out(user)


class WeeklyEmailIn(BaseModel):
    on: bool


@router.put("/me/weekly-email", response_model=UserOut)
def set_weekly_email(body: WeeklyEmailIn, user: CurrentUser, db: DB):
    user.weekly_email = body.on
    db.commit()
    return _user_out(user)


@router.get("/me/weekly-email/preview")
def preview_weekly_email(user: CurrentUser, db: DB):
    """This week's email as it would go out now (nothing is sent)."""
    from .. import weekly_email
    subject, body = weekly_email.compose(user, weekly_email.report(db, user))
    return {"subject": subject, "body": body, "on": bool(user.weekly_email), "email_verified": user.email_verified_at is not None,
            "smtp": bool(settings.smtp_host), "weekday": settings.weekly_email_weekday}


class PasswordChangeIn(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: NewPassword


@router.post("/password", response_model=TokenOut)
def change_password(body: PasswordChangeIn, request: Request, response: Response, user: CurrentUser, db: DB):
    """Change the password. Every other signed-in session is signed out; this one gets a fresh token."""
    limiter.hit(f"password-change:{user.id}", settings.login_attempts_per_account, LOGIN_WINDOW)
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect")
    if same_as_email(body.new_password, user.email):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Don't use your email as your password")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose a password different from the current one")
    user.password_hash = hash_password(body.new_password)
    db.query(LoginSession).filter(LoginSession.user_id == user.id).delete()   # every device signs in again
    db.commit()
    limiter.reset(f"password-change:{user.id}")
    return _token_for(user, db, response, request, bool(getattr(request.state, "two_factor", False)))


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
def reset_password(body: ResetIn, request: Request, response: Response, db: DB):
    limiter.hit(f"reset-ip:{client_ip(request)}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    user = user_from_reset_token(body.token, db)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid, expired or already used. Ask for a new one.")
    user.password_hash = hash_password(body.new_password)
    user.failed_logins, user.locked_until = 0, None
    db.query(LoginSession).filter(LoginSession.user_id == user.id).delete()
    db.commit()
    limiter.reset(f"login-acct:{user.email}")
    if user.totp_enabled_at is not None:          # the email link alone doesn't get past two-step sign-in
        return JSONResponse({"two_factor_required": True,
                             "detail": "Your password is changed. Sign in with it and a code from your authenticator app "
                                       "(or a recovery code)."})
    return _token_for(user, db, response, request)


USER_TABLES = (QuizAttempt, ProjectSubmission, ProblemProgress, TopicPin, ProjectSkip, LessonNote, Certificate,
               TopicViewMode, Enrollment, FlashcardReview, FocusSession, StudyPlan, SharedPlayground, PlaygroundNotebook,
               PlaygroundSnippet, CourseUnlock, CouponRedemption, QuizMistake, PlacementTest, ModulePlacement,
               PathCertificate, LessonFeedback, AccessPass, PublicProfile)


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
                    "consent_at": user.consent_at.isoformat() if user.consent_at else None,
                    "consent_version": user.consent_version,
                    "daily_goal": user.daily_goal, "weekly_goal": user.weekly_goal,
                    "kept_activity": user.kept_activity or []},
    }
    for model in USER_TABLES:
        rows = db.scalars(select(model).where(model.user_id == user.id).order_by(model.id)).all()
        data[model.__tablename__] = [_row(r) for r in rows]
    orders = db.scalars(select(PaymentOrder).where(PaymentOrder.user_id == user.id, PaymentOrder.status == "paid")
                        .order_by(PaymentOrder.id)).all()
    data["payments"] = [_row(o) for o in orders]
    keys = db.scalars(select(Passkey).where(Passkey.user_id == user.id).order_by(Passkey.id)).all()
    data["passkeys"] = [_row(k, skip=("id", "user_id", "public_key", "credential_id")) for k in keys]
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
    for model in (*USER_TABLES, LoginSession, Passkey, WebAuthnChallenge):
        db.execute(delete(model).where(model.user_id == user.id))
    # payment records stay (sales must be kept on record) but no longer point at the account
    db.execute(update(PaymentOrder).where(PaymentOrder.user_id == user.id).values(user_id=None))
    db.delete(user)
    db.commit()
    from ..grader.kernel import kernels
    kernels.shutdown(user.id)            # close any notebook kernels still running for this account
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(resp)
    return resp


# ---------------------------------------------------------------- signed-in devices
class SessionOut(BaseModel):
    id: int
    created_at: datetime
    last_seen_at: datetime
    user_agent: str
    ip: str
    two_factor: bool
    current: bool


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(request: Request, user: CurrentUser, db: DB):
    """Where this account is signed in: one entry per login that hasn't expired or been signed out."""
    current = getattr(request.state, "session_jti", None)
    rows = db.scalars(select(LoginSession).where(LoginSession.user_id == user.id, LoginSession.expires_at > datetime.now(UTC))
                      .order_by(LoginSession.last_seen_at.desc())).all()
    return [SessionOut(id=r.id, created_at=_aware(r.created_at), last_seen_at=_aware(r.last_seen_at), user_agent=r.user_agent,
                       ip=r.ip, two_factor=r.two_factor, current=r.jti == current) for r in rows]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def sign_out_session(session_id: int, request: Request, user: CurrentUser, db: DB) -> Response:
    """Sign one device out (its token stops working at once)."""
    row = db.get(LoginSession, session_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such session")
    current = row.jti == getattr(request.state, "session_jti", None)
    db.delete(row)
    db.commit()
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    if current:
        clear_session_cookie(resp)
    return resp


@router.post("/sessions/sign-out-others")
def sign_out_other_sessions(request: Request, user: CurrentUser, db: DB) -> dict[str, int]:
    """Sign out every other device; this one stays signed in."""
    current = getattr(request.state, "session_jti", None)
    q = db.query(LoginSession).filter(LoginSession.user_id == user.id)
    if current:
        q = q.filter(LoginSession.jti != current)
    gone = q.delete()
    db.commit()
    return {"signed_out": gone}


# ---------------------------------------------------------------- two-step sign-in (TOTP)
class TwoFactorSetupIn(BaseModel):
    password: str = Field(max_length=128)


class TwoFactorCodeIn(BaseModel):
    code: str = Field(max_length=12)


class TwoFactorOffIn(BaseModel):
    password: str = Field(max_length=128)
    code: str = Field(max_length=12, description="A current app code or an unused recovery code")


class TokenWithCodes(TokenOut):
    recovery_codes: list[str] = Field(description="One-time codes for when the authenticator app isn't at hand. "
                                                  "Shown only now: save them somewhere safe.")


def _check_password(user: User, password: str) -> None:
    limiter.hit(f"password-change:{user.id}", settings.login_attempts_per_account, LOGIN_WINDOW)
    if not verify_password(password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your password is incorrect")


@router.post("/2fa/setup")
def two_factor_setup(body: TwoFactorSetupIn, user: CurrentUser, db: DB) -> dict[str, str]:
    """Step 1: a new secret for the authenticator app (scan the QR code or type the key). Nothing changes until
    a code from the app is confirmed with /2fa/enable."""
    if user.totp_enabled_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is already on")
    _check_password(user, body.password)
    user.totp_secret = totp.new_secret()
    db.commit()
    return {"secret": user.totp_secret, "uri": totp.uri(user.totp_secret, user.email, settings.app_name)}


@router.post("/2fa/enable", response_model=TokenWithCodes)
def two_factor_enable(body: TwoFactorCodeIn, request: Request, response: Response, user: CurrentUser, db: DB):
    """Step 2: confirm a code from the app. Two-step sign-in is on; every other device is signed out, and this one
    gets a new login that counts as made with a code."""
    limiter.hit(f"2fa:{user.id}", settings.login_attempts_per_account, LOGIN_WINDOW)
    if user.totp_enabled_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is already on")
    step = totp.verify(user.totp_secret or "", body.code, user.totp_last_step)
    if step is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code isn't right — check the time on your phone and try the current code.")
    user.totp_enabled_at, user.totp_last_step = datetime.now(UTC), step
    codes, user.totp_recovery = totp.new_recovery_codes()
    db.query(LoginSession).filter(LoginSession.user_id == user.id).delete()
    db.commit()
    return TokenWithCodes(**_token_for(user, db, response, request, two_factor=True).model_dump(), recovery_codes=codes)


@router.post("/2fa/recovery-codes")
def two_factor_new_codes(body: TwoFactorOffIn, user: CurrentUser, db: DB) -> dict[str, Any]:
    """New recovery codes (the old ones stop working). Needs the password and a current app code."""
    if user.totp_enabled_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is off")
    _check_password(user, body.password)
    if totp.is_recovery_code(body.code) or _second_factor(user, body.code) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code isn't right — enter the current code from your authenticator app.")
    codes, user.totp_recovery = totp.new_recovery_codes()
    db.commit()
    return {"recovery_codes": codes, "user": _user_out(user)}


@router.post("/2fa/disable", response_model=UserOut)
def two_factor_disable(body: TwoFactorOffIn, user: CurrentUser, db: DB):
    """Turn two-step sign-in off (needs the password and a current app code or an unused recovery code)."""
    if user.totp_enabled_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Two-step sign-in is off")
    _check_password(user, body.password)
    if _second_factor(user, body.code) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That code isn't right — enter the current code from your "
                                                         "authenticator app, or an unused recovery code.")
    user.totp_secret, user.totp_enabled_at, user.totp_last_step, user.totp_recovery = None, None, 0, None
    db.commit()
    return _user_out(user)
