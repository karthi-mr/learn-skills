"""Admin → Status: is everything working? The database, the code sandbox, backups, email, and recent errors and alerts.

Errors and alerts are kept in this server process's memory (the last 50 of each), so the list starts empty after a
restart; the backend log keeps everything. Backups are read from BACKUP_DIR as mounted into the backend (read-only).
"""

from __future__ import annotations

import platform
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from . import alerts
from .config import get_settings
from .models import LoginSession, User
from .request_ids import recent_errors
from .routers.legal import legal_details

started_at = datetime.now(UTC)
sandbox: dict[str, Any] = {"ok": None, "detail": "not checked yet"}      # set at start-up (main.lifespan)
BACKUP_STALE = timedelta(hours=26)       # nightly, plus slack


def _database(db: Session) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        out: dict[str, Any] = {"ok": True, "latency_ms": round((time.perf_counter() - t0) * 1000, 1)}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "detail": f"{type(exc).__name__}: {exc}"[:300]}
    try:
        out["revision"] = db.scalar(text("SELECT version_num FROM alembic_version"))
    except Exception:  # noqa: BLE001
        db.rollback()
        out["revision"] = None
    if db.get_bind().dialect.name == "postgresql":
        out["size_bytes"] = db.scalar(text("SELECT pg_database_size(current_database())"))
    out["users"] = db.scalar(select(func.count()).select_from(User)) or 0
    out["signed_in_devices"] = db.scalar(select(func.count()).select_from(LoginSession)) or 0
    return out


LEGACY_BACKUP_DIR = "/backups"          # where docker-compose.yml mounted them before v1.0.138


def _backups(folder: str) -> dict[str, Any]:
    path = Path(folder)
    if (not folder or not path.is_dir()) and folder != LEGACY_BACKUP_DIR and Path(LEGACY_BACKUP_DIR).is_dir():
        return {"ok": False, "files": 0, "detail": "The backups are mounted at /backups, where learner code can read "
                "them. Update docker-compose.yml (from v1.0.138 it mounts them at /code/backups), then run "
                "docker compose up -d."}
    if not folder or not path.is_dir():
        return {"ok": None, "detail": "The backups folder isn't visible to the server (BACKUP_DIR isn't mounted).", "files": 0}
    try:
        dumps = sorted(path.glob("skillforge-*.dump"), key=lambda p: p.stat().st_mtime)
    except OSError as exc:
        return {"ok": None, "detail": f"Can't read the backups folder: {exc.strerror}", "files": 0}
    out: dict[str, Any] = {"files": len(dumps), "total_bytes": sum(p.stat().st_size for p in dumps)}
    failed = path / "last-failed.part"
    last_failed = datetime.fromtimestamp(failed.stat().st_mtime, UTC) if failed.exists() else None
    if not dumps:
        return {**out, "ok": False, "detail": "No backups yet.", "last_failed_at": last_failed}
    newest = dumps[-1]
    at = datetime.fromtimestamp(newest.stat().st_mtime, UTC)
    age = datetime.now(UTC) - at
    out.update(latest=newest.name, latest_at=at, latest_bytes=newest.stat().st_size, last_failed_at=last_failed)
    if last_failed and last_failed > at:
        return {**out, "ok": False, "detail": "The last backup failed — see `docker compose logs backup`."}
    if age > BACKUP_STALE:
        return {**out, "ok": False, "detail": f"The newest backup is {age.days} day(s) old — is the backup service running?"}
    return {**out, "ok": True, "detail": "Up to date."}


def _install_id(db: Session) -> str | None:
    from .signed_codes import install_id
    try:
        return install_id(db)
    except Exception:  # noqa: BLE001  (a status page must still answer when the database doesn't)
        db.rollback()
        return None


def _updates(version: str) -> dict:
    from .updates import status
    return status(version)


def report(db: Session, version: str) -> dict[str, Any]:
    settings = get_settings()
    now = datetime.now(UTC)
    database = _database(db)
    backups = _backups(settings.backup_dir)
    errors_day = [e for e in recent_errors if datetime.fromisoformat(e["at"]) > now - timedelta(days=1)]
    checks = {
        "database": database["ok"],
        "sandbox": sandbox["ok"],
        "backups": backups["ok"],
        "email": bool(settings.smtp_host),
        "errors": not errors_day,
    }
    return {
        "ok": all(v is not False for v in checks.values()),
        "checks": checks,
        "server": {"version": version, "install_id": _install_id(db), "updates": _updates(version), "started_at": started_at,
                   "uptime_seconds": int((now - started_at).total_seconds()), "python": platform.python_version()},
        "database": database,
        "sandbox": sandbox,
        "backups": backups,
        "email": {"configured": bool(settings.smtp_host), "host": settings.smtp_host or None,
                  "alert_recipients": len(alerts.recipients())},
        "settings": {"rate_limits_in_database": settings.rate_limits_in_database, "private_signup": settings.private_signup,
                     "admin_require_2fa": settings.admin_require_2fa, "api_docs": settings.api_docs,
                     "login_lockout_after": settings.login_lockout_after},
        "legal": {k: v for k, v in legal_details().items() if k in ("configured", "missing")},
        "errors": list(reversed(recent_errors))[:20],
        "alerts": list(reversed(alerts.history))[:20],
    }
