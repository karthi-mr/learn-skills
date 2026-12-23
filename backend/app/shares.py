"""Shareable Playground links: save a copy of a tab's work behind an unguessable id, open it, list and delete your own.

The payload is whatever the tab needs to rebuild itself (code, a sheet, notebook cells, a packed git repository…);
it is only ever handed back to a browser to load, never executed on the server here.
"""

from __future__ import annotations

import json
import secrets
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import SharedPlayground, User

KINDS = {"python", "redis", "mongodb", "javascript", "typescript", "react", "bash", "postgresql", "spreadsheet", "notebook", "git", "web"}
MAX_BYTES = 3_200_000            # a git repository (2 MB packed) is the largest, base64-encoded
MAX_PER_USER = 50


class ShareError(ValueError):
    pass


def _out(s: SharedPlayground, with_payload: bool = False, author: str | None = None, mine: bool = False) -> dict[str, Any]:
    out = {"id": s.id, "kind": s.kind, "title": s.title, "views": s.views, "created_at": s.created_at.isoformat(),
           "url": f"/playground?share={s.id}"}
    if with_payload:
        out.update({"payload": s.payload, "author": author, "mine": mine})
    return out


def create(db: Session, user: User, kind: str, title: str, payload: dict[str, Any]) -> dict[str, Any]:
    if kind not in KINDS:
        raise ShareError(f"Can't share a “{kind}” playground.")
    if len(json.dumps(payload, separators=(",", ":"))) > MAX_BYTES:
        raise ShareError("That's too big to share (3 MB limit).")
    count = db.scalar(select(func.count()).select_from(SharedPlayground).where(SharedPlayground.user_id == user.id))
    if count >= MAX_PER_USER:
        raise ShareError(f"You have {MAX_PER_USER} shared links — delete some under “My links” first.")
    row = SharedPlayground(id=secrets.token_urlsafe(9), user_id=user.id, kind=kind, title=(title or "").strip()[:120], payload=payload)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row)


def open_share(db: Session, user: User, share_id: str) -> dict[str, Any] | None:
    row = db.get(SharedPlayground, share_id)
    if row is None:
        return None
    mine = row.user_id == user.id
    if not mine:
        row.views += 1
        db.commit()
    owner = db.get(User, row.user_id)
    return _out(row, with_payload=True, author=owner.name if owner else None, mine=mine)


def mine(db: Session, user: User) -> list[dict[str, Any]]:
    rows = db.scalars(select(SharedPlayground).where(SharedPlayground.user_id == user.id).order_by(SharedPlayground.created_at.desc())).all()
    return [_out(r) for r in rows]


def delete(db: Session, user: User, share_id: str) -> bool:
    row = db.get(SharedPlayground, share_id)
    if row is None or row.user_id != user.id:
        return False
    db.delete(row)
    db.commit()
    return True
