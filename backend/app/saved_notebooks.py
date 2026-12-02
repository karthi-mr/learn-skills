"""Notebooks saved to the learner's account from the Playground's Python notebook tab: list, open, save, rename,
duplicate, delete. Cells are stored (code and Markdown) — outputs are produced again by running them — and the files
of the notebook's working folder (helpers.py, uploaded data…)."""

from __future__ import annotations

import base64
import binascii
import json
import re
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import PlaygroundNotebook, User, utcnow

MAX_PER_USER = 30
MAX_BYTES = 1_000_000
MAX_CELLS = 200
MAX_FILES = 30
MAX_FILE_BYTES = 1_500_000            # all the files together
FILE_PATH = re.compile(r"^(?:[A-Za-z0-9_][A-Za-z0-9_\-]{0,40}/){0,3}[A-Za-z0-9_][A-Za-z0-9_\-.]{0,60}$")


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


def _clean_files(files: Any) -> dict[str, list[Any]]:
    """{"files": [{path, content, encoding}], "dirs": [...]} → checked: plain relative paths (not in data/, which
    holds the sample datasets), text or base64 content, 30 files and 1.5 MB at most."""
    if not isinstance(files, dict):
        raise NotebookError("The notebook's files are in the wrong format.")
    out, total = [], 0
    for f in (files.get("files") or [])[:MAX_FILES + 1]:
        if not isinstance(f, dict):
            continue
        path = str(f.get("path") or "")
        if not FILE_PATH.match(path) or path.split("/")[0] == "data" or path == "kernel.py" or ".." in path:
            raise NotebookError(f"“{path}” can't be a file of the notebook.")
        encoding = "base64" if f.get("encoding") == "base64" else "utf-8"
        content = str(f.get("content") or "")
        if encoding == "base64":
            try:
                base64.b64decode(content, validate=True)
            except (binascii.Error, ValueError) as e:
                raise NotebookError(f"{path} is damaged.") from e
        total += len(content)
        out.append({"path": path, "content": content, "encoding": encoding})
    if len(out) > MAX_FILES:
        raise NotebookError(f"A notebook can keep at most {MAX_FILES} files.")
    if total > MAX_FILE_BYTES:
        raise NotebookError("The notebook's files are too large to save (1.5 MB in all) — delete a big one.")
    dirs = [d for d in (str(x) for x in (files.get("dirs") or [])[:60]) if FILE_PATH.match(d) and d.split("/")[0] != "data"]
    return {"files": out, "dirs": dirs}


def _title(title: str | None) -> str:
    return (title or "").strip()[:120] or "Untitled notebook"


def _out(n: PlaygroundNotebook, with_cells: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {"id": n.id, "title": n.title, "cell_count": len(n.cells or []),
                           "created_at": n.created_at.isoformat(), "updated_at": n.updated_at.isoformat()}
    if with_cells:
        out["cells"] = n.cells
        out["files"] = n.files or {"files": [], "dirs": []}
    out["file_count"] = len((n.files or {}).get("files") or [])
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


def create(db: Session, user: User, title: str | None, cells: list[Any], files: Any = None) -> dict[str, Any]:
    count = db.scalar(select(func.count()).select_from(PlaygroundNotebook).where(PlaygroundNotebook.user_id == user.id))
    if count >= MAX_PER_USER:
        raise NotebookError(f"You have {MAX_PER_USER} saved notebooks — delete one you don't need first.")
    now = utcnow()
    row = PlaygroundNotebook(user_id=user.id, title=_title(title), cells=_clean(cells),
                             files=_clean_files(files) if files is not None else None, created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row, with_cells=True)


def update(db: Session, user: User, nb_id: int, title: str | None = None, cells: list[Any] | None = None,
           files: Any = None) -> dict[str, Any] | None:
    row = _own(db, user, nb_id)
    if row is None:
        return None
    if title is not None:
        row.title = _title(title)
    if cells is not None:
        row.cells = _clean(cells)
    if files is not None:
        row.files = _clean_files(files)
    row.updated_at = utcnow()
    db.commit()
    db.refresh(row)
    return _out(row)


def duplicate(db: Session, user: User, nb_id: int) -> dict[str, Any] | None:
    row = _own(db, user, nb_id)
    if row is None:
        return None
    return create(db, user, f"{row.title} (copy)"[:120], list(row.cells or []), row.files)


def delete(db: Session, user: User, nb_id: int) -> bool:
    row = _own(db, user, nb_id)
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True
