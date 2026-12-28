"""A learner's public page (/u/<handle>): certificates, finished projects and badges, for employers.

Off until the learner turns it on, and never shows their email, XP, level, streak, last activity, code or unfinished
courses. Only results earned on this site count: work from "Import a data file" isn't signed, so it's left out. So are
badges for problems the learner ticks themselves and for the focus timer (nobody can check those)."""

import re
import secrets
import unicodedata
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import insights
from .config import get_settings
from .content.loader import registry
from .models import Certificate, PathCertificate, ProjectSubmission, PublicProfile, User
from .progress import all_progress, load_activity

BIO_MAX, LINK_MAX = 200, 200
HANDLE = re.compile(r"(?=.{3,30}\Z)[a-z0-9]+(?:-[a-z0-9]+)*")
RESERVED = {"about", "account", "admin", "administrator", "anonymous", "api", "certificate", "certificates", "contact", "courses",
            "help", "hidden", "login", "moderator", "null", "official", "preview", "privacy", "profile", "profiles", "register",
            "root", "security", "settings", "share", "skill-forge", "skillforge", "staff", "support", "system", "team", "terms",
            "undefined", "user", "users"}
UNCHECKED_BADGES = {"problems-25", "focus-1", "focus-25"}


def clean_handle(value: str) -> str:
    handle = value.strip().lower()
    if not HANDLE.fullmatch(handle):
        raise ValueError("Use 3 to 30 letters and digits for the address, with single hyphens between words.")
    if handle in RESERVED:
        raise ValueError("That address is reserved. Choose another one.")
    return handle


def clean_bio(value: str) -> str:
    """One paragraph of plain text (control and text-direction characters could disguise it)."""
    text = "".join(c if unicodedata.category(c) not in ("Cc", "Zl", "Zp") else " " for c in value
                   if c not in "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")
    text = " ".join(text.split())
    if len(text) > BIO_MAX:
        raise ValueError(f"Keep the bio to {BIO_MAX} characters.")
    return text


def clean_link(value: str) -> str:
    link = value.strip()
    if not link:
        return ""
    if "://" not in link:
        link = f"https://{link}"
    bad = ValueError("Enter a full web address that starts with https://, such as https://www.linkedin.com/in/your-name")
    if len(link) > LINK_MAX or not re.fullmatch(r"[!-~]+", link) or re.search(r'[\\"<>`]', link):
        raise bad
    try:
        parts = urlsplit(link)
        host = parts.hostname or ""
        _ = parts.port
    except ValueError:
        raise bad from None
    if parts.scheme != "https" or "@" in parts.netloc or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+", host):
        raise bad
    return link


def suggest_handle(db: Session, user: User) -> str:
    """A free address made from the learner's name (never from their email)."""
    text = unicodedata.normalize("NFKD", user.name).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:24].strip("-")
    if len(base) >= 3 and base not in RESERVED and not db.scalar(select(PublicProfile.id).where(PublicProfile.handle == base)):
        return base
    return f"{base or 'learner'}-{secrets.token_hex(2)}"


def needs_email(user: User) -> bool:
    """The server can send email, but this learner hasn't confirmed their address yet."""
    return bool(get_settings().smtp_host) and user.email_verified_at is None


def mine(db: Session, user: User) -> dict[str, Any]:
    """The learner's own settings, with a suggested address until they save one."""
    row = db.scalar(select(PublicProfile).where(PublicProfile.user_id == user.id))
    return {
        "saved": row is not None,
        "handle": row.handle if row else suggest_handle(db, user),
        "public": bool(row and row.public),
        "bio": row.bio if row else "", "link": row.link if row else "",
        "show_badges": row.show_badges if row else True, "show_projects": row.show_projects if row else True,
        "hidden": bool(row and row.hidden_at),
        "needs_email": needs_email(user),
    }


def visible(db: Session, handle: str) -> tuple[PublicProfile, User] | None:
    """The page at this address, unless it's off or an admin hid it (callers answer all of those alike)."""
    row = db.scalar(select(PublicProfile).where(PublicProfile.handle == handle.lower())) if len(handle) <= 30 else None
    if row is None or not row.public or row.hidden_at is not None:
        return None
    return row, db.get(User, row.user_id)


def _projects(rows: list[ProjectSubmission]) -> list[dict[str, Any]]:
    """Each passed project once: its best score, and the day it was first passed."""
    best: dict[tuple[str, str], dict[str, Any]] = {}
    for p in rows:                                                  # oldest first
        topic = registry.topic(p.topic_slug)
        module = topic.module(p.module_slug) if topic else None
        if module is None or module.project is None or p.score < module.project.pass_mark:
            continue
        found = best.setdefault((topic.slug, module.slug), {
            "title": module.project.title, "course": topic.title, "score": p.score, "finished_at": p.created_at.isoformat()})
        found["score"] = max(found["score"], p.score)
    return sorted(best.values(), key=lambda p: p["finished_at"], reverse=True)


def _certificates(db: Session, user: User) -> list[dict[str, Any]]:
    out = []
    for c in db.scalars(select(Certificate).where(Certificate.user_id == user.id)):
        topic = registry.topic(c.topic_slug)
        out.append({"kind": "course", "code": c.code, "title": topic.title if topic else c.topic_slug,
                    "exam_percent": round(100 * c.exam_score / c.exam_total) if c.exam_total else 0,
                    "issued_at": c.issued_at.isoformat()})
    for c in db.scalars(select(PathCertificate).where(PathCertificate.user_id == user.id)):
        out.append({"kind": "path", "code": c.code, "title": c.details.get("title", c.path_id), "exam_percent": None,
                    "issued_at": c.issued_at.isoformat()})
    return sorted(out, key=lambda c: (c["kind"] == "path", c["issued_at"]), reverse=True)


def public_view(db: Session, user: User, row: PublicProfile) -> dict[str, Any]:
    quizzes, submissions, _ = insights._load(db, user)
    quizzes = [q for q in quizzes if not q.imported]
    submissions = [p for p in submissions if not p.imported]
    badges: list[dict[str, Any]] = []
    if row.show_badges:
        report = insights.summary(db, user, row.tz_offset, loaded=(quizzes, submissions, []),
                                  progress=all_progress(db, user, load_activity(db, user, earned_here=True)))
        badges = [{k: a[k] for k in ("id", "title", "description", "icon", "achieved_at")}
                  for a in report["achievements"] if a["achieved"] and a["id"] not in UNCHECKED_BADGES]
    return {
        "handle": row.handle, "name": user.name, "bio": row.bio, "link": row.link,
        "certificates": _certificates(db, user),
        "projects": _projects(submissions) if row.show_projects else [],
        "badges": badges,
    }


def headline(db: Session, user: User) -> str:
    """One line for link previews: "2 certificates: Python, SQL"."""
    titles = [c["title"] for c in _certificates(db, user)]
    if not titles:
        return "Learning on SkillForge"
    more = f" and {len(titles) - 3} more" if len(titles) > 3 else ""
    return f"{len(titles)} certificate{'' if len(titles) == 1 else 's'} on SkillForge: {', '.join(titles[:3])}{more}"

