"""Notebooks saved to the learner's account from the Playground's Python notebook tab: list, open, save, rename,
duplicate, delete. Only cells are stored (code and Markdown) — outputs are produced again by running them."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import PlaygroundNotebook, User, utcnow

MAX_PER_USER = 30
MAX_BYTES = 1_000_000
MAX_CELLS = 200


class NotebookError(ValueError):
    pass


def _clean(cells: list[Any]) -> list[dict[str, str]]:
    out = []
    for c in cells[:MAX_CELLS + 1]:
        if not isinstance(c, dict) or c.get("type") not in ("code", "markdown"):
            continue
        out.append({"id": str(c.get("id") or "")[:40], "type": c["type"], "source": str(c.get("source") or "")})
    if len(out) > MAX_CELLS:
        raise NotebookError(f"A notebook can have at most {MAX_CELLS} cells.")
    if len(json.dumps(out, separators=(",", ":"))) > MAX_BYTES:
        raise NotebookError("That notebook is too large to save (1 MB of code and text).")
    return out


def _title(title: str | None) -> str:
    return (title or "").strip()[:120] or "Untitled notebook"


def _out(n: PlaygroundNotebook, with_cells: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {"id": n.id, "title": n.title, "cell_count": len(n.cells or []),
                           "created_at": n.created_at.isoformat(), "updated_at": n.updated_at.isoformat()}
    if with_cells:
        out["cells"] = n.cells
    return out


def _own(db: Session, user: User, nb_id: int) -> PlaygroundNotebook | None:
    row = db.get(PlaygroundNotebook, nb_id)
    return row if row is not None and row.user_id == user.id else None


def listing(db: Session, user: User) -> list[dict[str, Any]]:
    rows = db.scalars(select(PlaygroundNotebook).where(PlaygroundNotebook.user_id == user.id)
                      .order_by(PlaygroundNotebook.updated_at.desc(), PlaygroundNotebook.id.desc())).all()
    return [_out(r) for r in rows]


def get(db: Session, user: User, nb_id: int) -> dict[str, Any] | None:
    row = _own(db, user, nb_id)
    return _out(row, with_cells=True) if row else None


def create(db: Session, user: User, title: str | None, cells: list[Any]) -> dict[str, Any]:
    count = db.scalar(select(func.count()).select_from(PlaygroundNotebook).where(PlaygroundNotebook.user_id == user.id))
    if count >= MAX_PER_USER:
        raise NotebookError(f"You have {MAX_PER_USER} saved notebooks — delete one you don't need first.")
    now = utcnow()
    row = PlaygroundNotebook(user_id=user.id, title=_title(title), cells=_clean(cells), created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row, with_cells=True)


def update(db: Session, user: User, nb_id: int, title: str | None = None, cells: list[Any] | None = None) -> dict[str, Any] | None:
    row = _own(db, user, nb_id)
    if row is None:
        return None
    if title is not None:
        row.title = _title(title)
    if cells is not None:
        row.cells = _clean(cells)
    row.updated_at = utcnow()
    db.commit()
    db.refresh(row)
    return _out(row)


def duplicate(db: Session, user: User, nb_id: int) -> dict[str, Any] | None:
    row = _own(db, user, nb_id)
    if row is None:
        return None
    return create(db, user, f"{row.title} (copy)"[:120], list(row.cells or []))


def delete(db: Session, user: User, nb_id: int) -> bool:
    row = _own(db, user, nb_id)
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True
