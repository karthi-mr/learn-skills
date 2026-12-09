"""Announcements: banners an admin posts for everyone signed in (Admin → Announcements), shown at the top of every
page between `starts_at` and `ends_at`. Learners can dismiss one (the browser remembers which)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import audit, updates
from ..db import get_db
from ..models import Announcement, User
from ..security import _aware, get_current_user, is_admin, require_admin

router = APIRouter(tags=["announcements"])
DB = Annotated[Session, Depends(get_db)]
Admin = Annotated[User, Depends(require_admin)]
CurrentUser = Annotated[User, Depends(get_current_user)]
MAX_LIVE = 3                                    # at most this many banners at once, newest first


class AnnouncementOut(BaseModel):
    id: int
    message: str
    tone: str
    link_url: str | None
    link_label: str | None
    starts_at: datetime
    ends_at: datetime | None
    created_by: str | None = None
    live: bool | None = None


def _live(a: Announcement, now: datetime) -> bool:
    return _aware(a.starts_at) <= now and (a.ends_at is None or _aware(a.ends_at) > now)


def _out(a: Announcement, admin: bool = False, now: datetime | None = None) -> AnnouncementOut:
    out = AnnouncementOut(id=a.id, message=a.message, tone=a.tone, link_url=a.link_url, link_label=a.link_label,
                          starts_at=_aware(a.starts_at), ends_at=_aware(a.ends_at))
    if admin:
        out.created_by, out.live = a.created_by, _live(a, now or datetime.now(UTC))
    return out


@router.get("/api/announcements", response_model=list[AnnouncementOut])
def current(_: CurrentUser, db: DB):
    """The banners showing now (newest first)."""
    now = datetime.now(UTC)
    rows = db.scalars(select(Announcement).where(Announcement.starts_at <= now,
                                                 or_(Announcement.ends_at.is_(None), Announcement.ends_at > now))
                      .order_by(Announcement.starts_at.desc(), Announcement.id.desc()).limit(MAX_LIVE))
    return [_out(a) for a in rows]


class AnnouncementIn(BaseModel):
    message: str = Field(min_length=1, max_length=300)
    tone: Literal["info", "warning", "success"] = "info"
    link_url: str | None = Field(default=None, max_length=300)
    link_label: str | None = Field(default=None, max_length=60)
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @field_validator("message", "link_label", mode="before")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return v.strip() if isinstance(v, str) else v

    @field_validator("link_url")
    @classmethod
    def _safe_link(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if not v:
            return None
        site_path = v.startswith("/") and v[1:2] not in ("/", "\\")     # "//x" and "/\x" lead to other sites
        if (not site_path and not v.startswith("https://")) or any(ch.isspace() or ord(ch) < 32 for ch in v):
            raise ValueError("Use a page of this site (/learn/…) or an https:// link")
        return v

    @model_validator(mode="after")
    def _times(self) -> AnnouncementIn:
        if self.starts_at and self.starts_at.tzinfo is None:
            self.starts_at = self.starts_at.replace(tzinfo=UTC)
        if self.ends_at and self.ends_at.tzinfo is None:
            self.ends_at = self.ends_at.replace(tzinfo=UTC)
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("The end must be after the start")
        if self.link_label and not self.link_url:
            raise ValueError("A link label needs a link")
        return self


@router.get("/api/admin/announcements", response_model=list[AnnouncementOut])
def all_announcements(_: Admin, db: DB):
    now = datetime.now(UTC)
    rows = db.scalars(select(Announcement).order_by(Announcement.created_at.desc(), Announcement.id.desc()).limit(50))
    return [_out(a, admin=True, now=now) for a in rows]


@router.post("/api/admin/announcements", response_model=AnnouncementOut, status_code=status.HTTP_201_CREATED)
def post_announcement(body: AnnouncementIn, admin: Admin, db: DB):
    a = Announcement(message=body.message, tone=body.tone, link_url=body.link_url,
                     link_label=body.link_label if body.link_url else None,
                     starts_at=body.starts_at or datetime.now(UTC), ends_at=body.ends_at, created_by=admin.email)
    db.add(a)
    audit.record(db, admin, "announcement.create", body.message[:200],
                 f"until {body.ends_at:%d %b %Y %H:%M} UTC" if body.ends_at else "until removed")
    db.commit()
    return _out(a, admin=True)


@router.post("/api/admin/announcements/{announcement_id}/end", response_model=AnnouncementOut)
def end_announcement(announcement_id: int, admin: Admin, db: DB):
    """Stop showing it now (it stays in the list)."""
    a = db.get(Announcement, announcement_id)
    if a is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Announcement not found")
    a.ends_at = datetime.now(UTC)
    audit.record(db, admin, "announcement.end", a.message[:200])
    db.commit()
    return _out(a, admin=True)


@router.delete("/api/admin/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement(announcement_id: int, admin: Admin, db: DB):
    a = db.get(Announcement, announcement_id)
    if a is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Announcement not found")
    audit.record(db, admin, "announcement.delete", a.message[:200])
    db.delete(a)
    db.commit()


# ---------------------------------------------------------------- a newer version is out (app/updates.py)
@router.get("/api/updates")
def update_notice(request: Request, user: CurrentUser) -> dict:
    """Whether to show "a new version is out". UPDATE_NOTICE_FOR=admins keeps it to admins (on a shared server,
    learners can't update it); the default, everyone, suits a copy someone runs for themselves."""
    out = updates.status(request.app.version)
    if out["show_to"] == "admins" and not is_admin(user):
        out["update_available"] = False
    return out
