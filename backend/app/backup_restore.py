"""Admin → Status → Restore a backup.

The backup service (docker-compose.yml) makes the nightly dumps and also does restores: it has pg_dump/pg_restore for
the database's own PostgreSQL version and can read the dumps on any host (they belong to it). The backend only asks:

1. it writes `request` ("<id> <backup name>") into the restore folder, mounted at /code/restore (learner code can't
   enter /code);
2. the service saves the current database as skillforge-…-before-restore.dump, then restores the chosen dump in one
   transaction (if anything fails, nothing changes) and writes `status.json` (running → done / failed);
3. meanwhile the site answers 503 "being restored" (except the restore status and health check), and once it's done
   the backend upgrades the restored schema to this version (an older backup has an older schema) and logs it in
   the admin activity log — after the restore, so the entry isn't replaced by the backup's own log.

The service touches `alive` every few seconds; a request it isn't there to pick up is dropped after a while instead of
leaving the site in maintenance.
"""

from __future__ import annotations

import json
import logging
import os
import re
import secrets
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from .config import get_settings

NAME = re.compile(r"^skillforge-\d{8}-\d{4}(\d{2})?(-before-restore)?\.dump$")
log = logging.getLogger("skillforge.restore")
ALIVE_WITHIN = 30          # seconds: the service touches `alive` every 5
REQUEST_TIMEOUT = 60       # a request nobody picked up in this long is dropped
_lock = threading.Lock()
_cache: dict[str, Any] = {"at": 0.0, "status": {"state": "none"}}


class RestoreError(ValueError):
    pass


def _dirs() -> tuple[Path, Path]:
    s = get_settings()
    return Path(s.backup_dir), Path(s.restore_dir)


def _age(path: Path) -> float | None:
    try:
        return time.time() - path.stat().st_mtime
    except OSError:
        return None


def _read_json(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def service_ready() -> tuple[bool, str]:
    """Can a restore be asked for here? (the folder is mounted and the backup service is running)"""
    backups, restore = _dirs()
    if not backups.is_dir():
        return False, "The backups folder isn't visible to the server."
    if not restore.is_dir():
        return False, ("Restoring from here needs the newer docker-compose.yml (v1.0.165 or later): copy it over yours, "
                       "then run docker compose up -d. Until then, use scripts/restore-backup.sh.")
    age = _age(restore / "alive")
    if age is None or age > ALIVE_WITHIN:
        return False, "The backup service isn't running (docker compose ps backup), so it can't restore."
    return True, ""


def list_backups() -> list[dict[str, Any]]:
    backups, _ = _dirs()
    out = []
    try:
        files = [p for p in backups.iterdir() if NAME.match(p.name) and p.is_file()]
    except OSError:
        return []
    for p in sorted(files, key=lambda p: p.stat().st_mtime, reverse=True):
        st = p.stat()
        out.append({"name": p.name, "bytes": st.st_size, "at": datetime.fromtimestamp(st.st_mtime, UTC),
                    "kind": "before-restore" if p.name.endswith("-before-restore.dump") else "backup"})
    return out


def _mine() -> dict[str, Any] | None:
    return _read_json(_dirs()[1] / "last-request.json")


def status() -> dict[str, Any]:
    """The latest restore this server asked for: {state: none|waiting|running|done|failed, backup, at, detail}."""
    _, restore = _dirs()
    mine = _mine()
    if not mine:
        return {"state": "none"}
    got = _read_json(restore / "status.json")
    if got and got.get("id") == mine.get("id"):
        return {"state": got.get("state"), "backup": got.get("backup") or mine.get("backup"), "at": got.get("at"),
                "detail": got.get("detail") or "", "settled": bool(mine.get("settled"))}
    if (restore / "request").exists():
        age = _age(restore / "request") or 0
        alive = _age(restore / "alive")
        if age > REQUEST_TIMEOUT or alive is None or alive > ALIVE_WITHIN:
            try:
                (restore / "request").unlink()
            except OSError:
                pass
            return {"state": "failed", "backup": mine.get("backup"), "at": mine.get("at"),
                    "detail": "The backup service didn't pick up the request, so nothing was changed."}
        return {"state": "waiting", "backup": mine.get("backup"), "at": mine.get("at"), "detail": "Waiting for the backup service…"}
    return {"state": "failed", "backup": mine.get("backup"), "at": mine.get("at"),
            "detail": "The backup service didn't report back, so nothing was changed."}


def cached_status() -> dict[str, Any]:
    """status(), at most once a second: it's checked on every API request."""
    now = time.monotonic()
    if now - _cache["at"] >= 1:
        _cache.update(at=now, status=status())
    return _cache["status"]


def busy() -> bool:
    return cached_status()["state"] in ("waiting", "running")


def ask(name: str, admin_email: str) -> dict[str, Any]:
    """Ask the backup service to restore `name`. Refused while another restore is in progress."""
    ok, why = service_ready()
    if not ok:
        raise RestoreError(why)
    if not NAME.match(name or "") or not any(b["name"] == name for b in list_backups()):
        raise RestoreError("That backup isn't in the list — refresh and pick another.")
    with _lock:
        if status()["state"] in ("waiting", "running"):
            raise RestoreError("A restore is already in progress.")
        _, restore = _dirs()
        rid = secrets.token_hex(8)
        at = datetime.now(UTC).isoformat()
        mine = {"id": rid, "backup": name, "admin_email": admin_email, "at": at, "settled": False}
        tmp = restore / f".last-request.{rid}.tmp"
        tmp.write_text(json.dumps(mine), encoding="utf-8")
        os.replace(tmp, restore / "last-request.json")
        req = restore / f".request.{rid}.tmp"
        req.write_text(f"{rid} {name}\n", encoding="utf-8")
        os.chmod(req, 0o644)
        os.replace(req, restore / "request")
        _cache["at"] = 0.0
    return status()


def settle(engine) -> None:
    """After a finished restore: bring the restored schema up to this version and log it (once)."""
    from sqlalchemy.orm import Session

    from .migrate import run_migrations
    from .models import AdminAction, User

    st = status()
    if st["state"] not in ("done", "failed") or st.get("settled"):
        return
    with _lock:
        mine = _mine()
        if not mine or mine.get("settled"):
            return
        if st["state"] == "done":
            run_migrations(engine)                    # pool_pre_ping replaces the connections the restore ended
        with Session(engine) as db:
            admin = db.query(User).filter_by(email=mine.get("admin_email")).one_or_none()
            done = st["state"] == "done"
            db.add(AdminAction(admin_id=admin.id if admin else None, admin_email=mine.get("admin_email") or "",
                               action="backup.restore" if done else "backup.restore_failed", target=mine.get("backup") or "",
                               detail=("Restored; the database before it was saved as a -before-restore backup." if done
                                       else st.get("detail") or "")[:500]))
            db.commit()
        mine["settled"] = True
        _, restore = _dirs()
        tmp = restore / f".last-request.{mine['id']}.tmp"
        tmp.write_text(json.dumps(mine), encoding="utf-8")
        os.replace(tmp, restore / "last-request.json")
        _cache["at"] = 0.0


class MaintenanceMiddleware:
    """While a restore is waiting or running, the API answers 503 (the database is being replaced); afterwards the
    first request settles it (schema upgrade + activity log). The restore status and health check always answer."""

    OPEN = ("/api/health", "/api/restore-status")

    def __init__(self, app, engine) -> None:
        self.app = app
        self.engine = engine

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "") if scope["type"] in ("http", "websocket") else ""
        if path.startswith("/api/") and not path.startswith(self.OPEN) and Path(get_settings().restore_dir).is_dir():
            if busy():
                if scope["type"] == "websocket":
                    return await send({"type": "websocket.close", "code": 1013})
                body = json.dumps({"detail": "SkillForge is being restored from a backup — try again in a minute."}).encode()
                await send({"type": "http.response.start", "status": 503,
                            "headers": [(b"content-type", b"application/json"), (b"retry-after", b"30")]})
                return await send({"type": "http.response.body", "body": body})
            st = cached_status()
            if st["state"] in ("done", "failed") and not st.get("settled"):
                from starlette.concurrency import run_in_threadpool
                try:
                    await run_in_threadpool(settle, self.engine)
                except Exception:  # noqa: BLE001  (the site must still answer; it's tried again next time)
                    log.exception("couldn't finish settling the restore")
        return await self.app(scope, receive, send)
