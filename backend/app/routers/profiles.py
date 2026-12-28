"""Public profiles: the learner's own settings, and the page anyone can open (app/public_profile.py)."""

import html
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import public_profile
from ..db import get_db
from ..models import PublicProfile, User
from ..ratelimit import client_ip, limiter
from ..security import get_current_user
from .learn import _public_base

router = APIRouter(prefix="/api", tags=["profiles"])

DB = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]
NO_INDEX = {"X-Robots-Tag": "noindex", "Cache-Control": "no-store"}      # turning a page off works at once


class PublicProfileIn(BaseModel):
    handle: str = Field(max_length=60)
    public: bool
    bio: str = Field(default="", max_length=1000)
    link: str = Field(default="", max_length=1000)
    show_badges: bool = True
    show_projects: bool = True
    tz_offset: int = Field(default=0, ge=-840, le=840)


@router.get("/me/public-profile")
def my_public_profile(db: DB, user: CurrentUser) -> dict[str, Any]:
    return public_profile.mine(db, user)


@router.put("/me/public-profile")
def save_public_profile(body: PublicProfileIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"profile-save:{user.id}", 60, 3600, "You've saved your public profile 60 times in the last hour")
    try:
        values = {"handle": public_profile.clean_handle(body.handle), "bio": public_profile.clean_bio(body.bio),
                  "link": public_profile.clean_link(body.link)}
    except ValueError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from None
    row = db.scalar(select(PublicProfile).where(PublicProfile.user_id == user.id))
    turning_on = body.public and not (row and row.public)
    if turning_on and row is not None and row.hidden_at is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "An admin has hidden this profile. Contact us if you think that's a mistake.")
    if turning_on and public_profile.needs_email(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Confirm your email address first: open the link we sent you.")
    if row is None:
        row = PublicProfile(user_id=user.id)
        db.add(row)
    for key, value in {**values, "public": body.public, "show_badges": body.show_badges, "show_projects": body.show_projects,
                       "tz_offset": body.tz_offset}.items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Someone already uses that address. Choose another one.") from None
    return public_profile.mine(db, user)


@router.get("/me/public-profile/preview")
def preview_public_profile(db: DB, user: CurrentUser) -> dict[str, Any]:
    """The learner's own page as others would see it, even while it's off."""
    row = db.scalar(select(PublicProfile).where(PublicProfile.user_id == user.id))
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Save your public profile first")
    return public_profile.public_view(db, user, row)


def _visible(db: Session, request: Request, handle: str) -> tuple[PublicProfile, User]:
    limiter.hit(f"profile-view-ip:{client_ip(request)}", 60, 60, "You've opened 60 profiles in the last minute")
    found = public_profile.visible(db, handle)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Profile not found", headers=NO_INDEX)
    return found


@router.get("/profiles/{handle}")
def open_profile(handle: str, request: Request, response: Response, db: DB) -> dict[str, Any]:
    """Public: no sign-in needed. Never the email, XP, streak, last activity or code."""
    row, user = _visible(db, request, handle)
    response.headers.update(NO_INDEX)
    return public_profile.public_view(db, user, row)


@router.get("/profiles/share/{handle}", response_class=HTMLResponse)
def share_profile(handle: str, request: Request, db: DB) -> HTMLResponse:
    """The link people share (/u/<handle>, proxied here by nginx): a title and description for LinkedIn, WhatsApp and
    Slack previews, then an instant redirect to the page. An unknown address goes there too, for the usual message."""
    e = html.escape
    base = _public_base(request)
    try:
        row, user = _visible(db, request, handle)
    except HTTPException as err:
        if err.status_code != status.HTTP_404_NOT_FOUND:
            raise
        meta, page, code = "<title>Profile not found | SkillForge</title>", f"{base}/profile/not-found", 404
    else:
        title, desc = f"{user.name} | SkillForge", user_line(db, row, user)
        page, code = f"{base}/profile/{row.handle}", 200
        meta = f"""<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta property="og:type" content="profile"><meta property="og:site_name" content="SkillForge">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(base)}/u/{e(row.handle)}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">"""
    body = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
{meta}
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url={e(page)}">
</head><body><p><a href="{e(page)}">View the profile</a></p></body></html>"""
    return HTMLResponse(body, status_code=code, headers=NO_INDEX)


def user_line(db: Session, row: PublicProfile, user: User) -> str:
    line = public_profile.headline(db, user)
    return f"{row.bio} · {line}" if row.bio else line
