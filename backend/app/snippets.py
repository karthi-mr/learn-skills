"""Programs saved to the learner's account from the Playground's code tabs (Python, JavaScript, TypeScript, Bash):
list, open, save, rename, delete. A snippet keeps every file of the tab (the main file first) and the program input,
so it follows the learner to any device."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import PlaygroundSnippet, User, utcnow

LANGS = ("python", "javascript", "typescript", "bash")
MAX_PER_USER = 50
MAX_FILES = 21                       # the main file + up to 20 more
MAX_BYTES = 400_000
FILE_NAME = re.compile(r"^(?:[A-Za-z_][A-Za-z0-9_\-]{0,40}/){0,3}[A-Za-z_][A-Za-z0-9_\-.]{0,47}$")   # mypkg/helpers.py


class SnippetError(ValueError):
    pass


def clean_files(files: list[Any]) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for f in files[:MAX_FILES + 1]:
        if not isinstance(f, dict):
            continue
        name = str(f.get("name") or "").strip()
        if not FILE_NAME.match(name) or name in seen:
            raise SnippetError(f"“{name or '(empty)'}” isn't a valid file name.")
        seen.add(name)
        out.append({"name": name, "content": str(f.get("content") or "")})
    if not out:
        raise SnippetError("A snippet needs at least one file.")
    if len(out) > MAX_FILES:
        raise SnippetError(f"A snippet can have at most {MAX_FILES} files.")
    if len(json.dumps(out, separators=(",", ":"))) > MAX_BYTES:
        raise SnippetError("That snippet is too large to save (400 KB of code).")
    return out


def _title(title: str | None) -> str:
    return (title or "").strip()[:120] or "Untitled snippet"


def _out(s: PlaygroundSnippet, full: bool = False) -> dict[str, Any]:
    files = s.files or []
    out: dict[str, Any] = {"id": s.id, "lang": s.lang, "title": s.title, "file_count": len(files),
                           "preview": next((ln for ln in (files[0]["content"] if files else "").splitlines() if ln.strip()), "")[:120],
                           "created_at": s.created_at.isoformat(), "updated_at": s.updated_at.isoformat()}
    if full:
        out["files"] = files
        out["stdin"] = s.stdin or ""
    return out


def _own(db: Session, user: User, sid: int) -> PlaygroundSnippet | None:
    row = db.get(PlaygroundSnippet, sid)
    return row if row is not None and row.user_id == user.id else None


def listing(db: Session, user: User, lang: str | None = None) -> list[dict[str, Any]]:
    q = select(PlaygroundSnippet).where(PlaygroundSnippet.user_id == user.id)
    if lang:
        q = q.where(PlaygroundSnippet.lang == lang)
    rows = db.scalars(q.order_by(PlaygroundSnippet.updated_at.desc(), PlaygroundSnippet.id.desc())).all()
    return [_out(r) for r in rows]


def get(db: Session, user: User, sid: int) -> dict[str, Any] | None:
    row = _own(db, user, sid)
    return _out(row, full=True) if row else None


def create(db: Session, user: User, lang: str, title: str | None, files: list[Any], stdin: str = "") -> dict[str, Any]:
    if lang not in LANGS:
        raise SnippetError("Snippets can be saved from the Python, JavaScript, TypeScript and Bash tabs.")
    count = db.scalar(select(func.count()).select_from(PlaygroundSnippet).where(PlaygroundSnippet.user_id == user.id))
    if count >= MAX_PER_USER:
        raise SnippetError(f"You have {MAX_PER_USER} saved snippets — delete one you don't need first.")
    now = utcnow()
    row = PlaygroundSnippet(user_id=user.id, lang=lang, title=_title(title), files=clean_files(files), stdin=(stdin or "")[:10_000],
                            created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row, full=True)


def update(db: Session, user: User, sid: int, title: str | None = None, files: list[Any] | None = None,
           stdin: str | None = None) -> dict[str, Any] | None:
    row = _own(db, user, sid)
    if row is None:
        return None
    if title is not None:
        row.title = _title(title)
    if files is not None:
        row.files = clean_files(files)
    if stdin is not None:
        row.stdin = stdin[:10_000]
    row.updated_at = utcnow()
    db.commit()
    db.refresh(row)
    return _out(row, full=True)


def delete(db: Session, user: User, sid: int) -> bool:
    row = _own(db, user, sid)
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True
