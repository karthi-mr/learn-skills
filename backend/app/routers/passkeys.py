"""Passkeys (WebAuthn): sign in with the device's fingerprint, face or PIN instead of a password and code.

Adding one needs the password (Account settings → Passkeys). Signing in with one counts as two-step: the passkey is
something you have, unlocked by something you are or know (user verification is required). Only public keys are
stored. Challenges are single-use and expire after CHALLENGE_TTL.

The relying party is the site the browser is on: its Origin must be PUBLIC_URL or one of CORS_ORIGINS, and its
hostname is the RP ID, so passkeys made at http://localhost:8080 work there and not on another host.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from .. import mailer
from ..config import get_settings
from ..db import get_db
from ..models import Passkey, User, WebAuthnChallenge
from ..ratelimit import client_ip, limiter
from ..security import _aware, get_current_user
from .auth import (
    LOGIN_WINDOW,
    TokenOut,
    _check_password,
    _locked_error,
    _note_device,
    _token_for,
    device_name,
)

router = APIRouter(prefix="/api/auth/passkeys", tags=["auth"])
settings = get_settings()
CurrentUser = Annotated[User, Depends(get_current_user)]
DB = Annotated[Session, Depends(get_db)]
CHALLENGE_TTL = timedelta(minutes=5)
MAX_PASSKEYS = 10


def _origin(request: Request) -> tuple[str, str]:
    """(origin, RP ID) of the page asking, if it's one of this site's addresses."""
    origin = (request.headers.get("origin") or "").rstrip("/")
    allowed = {o.rstrip("/") for o in [settings.public_url, *settings.cors_origins] if o}
    host = urlsplit(origin).hostname
    if origin not in allowed or not host:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Passkeys work only on this site's own address "
                                                         f"({settings.public_url.rstrip('/')}).")
    return origin, host


def _new_challenge(db: Session, purpose: str, user_id: int | None, challenge: bytes) -> None:
    now = datetime.now(UTC)
    db.execute(delete(WebAuthnChallenge).where(WebAuthnChallenge.expires_at < now))
    db.add(WebAuthnChallenge(challenge=bytes_to_base64url(challenge), purpose=purpose, user_id=user_id,
                             expires_at=now + CHALLENGE_TTL))
    db.commit()


def _take_challenge(db: Session, credential: dict, purpose: str, user_id: int | None) -> bytes:
    """The challenge this response signed, if it's one we issued for `purpose` (and user) and it hasn't been used."""
    import base64
    import json
    try:
        data = credential["response"]["clientDataJSON"]
        client = json.loads(base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)))
        sent = str(client["challenge"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That passkey response isn't valid.") from exc
    row = db.scalar(select(WebAuthnChallenge).where(WebAuthnChallenge.challenge == sent[:128]))
    if row is None or row.purpose != purpose or (user_id is not None and row.user_id != user_id) \
            or _aware(row.expires_at) < datetime.now(UTC):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That passkey request expired — try again.")
    db.delete(row)                                   # single use, even if what follows fails
    db.commit()
    return base64url_to_bytes(sent)


class PasskeyOut(BaseModel):
    id: int
    name: str
    created_at: datetime
    last_used_at: datetime | None


def _out(p: Passkey) -> PasskeyOut:
    return PasskeyOut(id=p.id, name=p.name, created_at=p.created_at, last_used_at=p.last_used_at)


@router.get("", response_model=list[PasskeyOut])
def list_passkeys(user: CurrentUser, db: DB):
    return [_out(p) for p in db.scalars(select(Passkey).where(Passkey.user_id == user.id).order_by(Passkey.id))]


class PasswordIn(BaseModel):
    password: str = Field(max_length=128)


@router.post("/register/options")
def register_options(body: PasswordIn, request: Request, user: CurrentUser, db: DB) -> Response:
    """Step 1 of adding a passkey (needs the password): options for navigator.credentials.create()."""
    _, rp_id = _origin(request)
    _check_password(user, body.password)
    mine = db.scalars(select(Passkey).where(Passkey.user_id == user.id)).all()
    if len(mine) >= MAX_PASSKEYS:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You already have {MAX_PASSKEYS} passkeys — remove one first.")
    options = generate_registration_options(
        rp_id=rp_id, rp_name=settings.app_name, user_id=str(user.id).encode(), user_name=user.email,
        user_display_name=user.name,
        exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(p.credential_id)) for p in mine],
        authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED,
                                                               user_verification=UserVerificationRequirement.REQUIRED),
    )
    _new_challenge(db, "register", user.id, options.challenge)
    return Response(options_to_json(options), media_type="application/json")


class RegisterIn(BaseModel):
    credential: dict[str, Any]
    name: str = Field(default="", max_length=100)


@router.post("/register", response_model=PasskeyOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, background: BackgroundTasks, user: CurrentUser, db: DB):
    """Step 2: store the new passkey's public key."""
    origin, rp_id = _origin(request)
    challenge = _take_challenge(db, body.credential, "register", user.id)
    try:
        v = verify_registration_response(credential=body.credential, expected_challenge=challenge,
                                         expected_origin=origin, expected_rp_id=rp_id, require_user_verification=True)
    except Exception as exc:  # noqa: BLE001 — the library raises several kinds; all mean "not accepted"
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The passkey couldn't be verified — try again.") from exc
    cred_id = bytes_to_base64url(v.credential_id)
    if db.scalar(select(Passkey).where(Passkey.credential_id == cred_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "That passkey is already added.")
    transports = body.credential.get("response", {}).get("transports")
    name = body.name.strip() or f"Passkey on {device_name(request.headers.get('user-agent', ''))}"
    p = Passkey(user_id=user.id, credential_id=cred_id, public_key=v.credential_public_key, sign_count=v.sign_count,
                name=name[:100], transports=transports if isinstance(transports, list) else None)
    db.add(p)
    db.commit()
    text = (f"Hi {user.name},\n\nA passkey (\"{p.name}\") was added to your SkillForge account, from "
            f"{device_name(request.headers.get('user-agent', ''))}, IP address {client_ip(request)}. It can sign in "
            "without your password.\n\nIf this wasn't you, remove it now in Account settings → Passkeys and change your "
            f"password: {settings.public_url.rstrip('/')}/account#security\n")
    background.add_task(mailer.send, user.email, "A passkey was added to your SkillForge account", text, user.id)
    return _out(p)


class RenameIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


@router.patch("/{passkey_id}", response_model=PasskeyOut)
def rename(passkey_id: int, body: RenameIn, user: CurrentUser, db: DB):
    p = db.get(Passkey, passkey_id)
    if p is None or p.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Passkey not found")
    p.name = body.name.strip()
    db.commit()
    return _out(p)


@router.delete("/{passkey_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(passkey_id: int, user: CurrentUser, db: DB):
    p = db.get(Passkey, passkey_id)
    if p is None or p.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Passkey not found")
    db.delete(p)
    db.commit()


@router.post("/login/options")
def login_options(request: Request, db: DB) -> Response:
    """Step 1 of signing in with a passkey: a challenge for navigator.credentials.get(). The browser offers the
    passkeys it has for this site, so no email is needed."""
    _, rp_id = _origin(request)
    limiter.hit(f"login-ip:{client_ip(request)}", settings.login_attempts_per_ip, LOGIN_WINDOW)
    options = generate_authentication_options(rp_id=rp_id, user_verification=UserVerificationRequirement.REQUIRED)
    _new_challenge(db, "login", None, options.challenge)
    return Response(options_to_json(options), media_type="application/json")


class LoginIn(BaseModel):
    credential: dict[str, Any]


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, response: Response, background: BackgroundTasks, db: DB):
    """Step 2: check the signature with the stored public key and sign in (as a two-step login)."""
    origin, rp_id = _origin(request)
    challenge = _take_challenge(db, body.credential, "login", None)
    cred_id = str(body.credential.get("rawId") or body.credential.get("id") or "")[:512]
    p = db.scalar(select(Passkey).where(Passkey.credential_id == cred_id)) if cred_id else None
    if p is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "This passkey isn't registered here (it may have been removed). "
                                                          "Sign in with your password.")
    try:
        v = verify_authentication_response(credential=body.credential, expected_challenge=challenge,
                                           expected_rp_id=rp_id, expected_origin=origin,
                                           credential_public_key=p.public_key,
                                           credential_current_sign_count=p.sign_count, require_user_verification=True)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The passkey couldn't be verified — try again.") from exc
    user = db.get(User, p.user_id)
    until = _aware(user.locked_until)
    if until is not None and until > datetime.now(UTC):
        raise _locked_error(until)
    if settings.private_signup and user.email_verified_at is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Confirm your email first — open the link we emailed you when you signed up.")
    p.sign_count, p.last_used_at = v.new_sign_count, datetime.now(UTC)
    _note_device(user, request, background)
    db.commit()
    return _token_for(user, db, response, request, two_factor=True)

