"""Admin → Status → Restore a backup (app/backup_restore.py): the list, the request the backend leaves for the backup
service, the site closing (503) while it runs, and settling afterwards (schema upgrade + activity log)."""
import json
import os
import time
from datetime import UTC, datetime

import pytest

from app import backup_restore
from app.config import get_settings
from app.models import AdminAction, User
from tests.test_account import client  # noqa: F401  (the fixture)

PASSWORD = "forge-ahead-42"


@pytest.fixture()
def dirs(tmp_path, monkeypatch):
    backups, restore = tmp_path / "backups", tmp_path / "backups" / "restore"
    restore.mkdir(parents=True)
    monkeypatch.setattr(get_settings(), "backup_dir", str(backups))
    monkeypatch.setattr(get_settings(), "restore_dir", str(restore))
    monkeypatch.setattr(get_settings(), "admin_require_2fa", False)
    backup_restore._cache["at"] = 0.0
    for i, name in enumerate(["skillforge-20261213-0300.dump", "skillforge-20261214-0300.dump",
                              "skillforge-20261214-121005-before-restore.dump", "notes.txt", "last-failed.part"]):
        (backups / name).write_bytes(b"x" * (1000 + i))
        os.utime(backups / name, (1_800_000_000 + i * 100, 1_800_000_000 + i * 100))
    (restore / "alive").touch()
    yield backups, restore
    backup_restore._cache["at"] = 0.0


def _admin(c, email="boss@example.com"):
    r = c.post("/api/auth/register", json={"name": "Boss", "email": email, "password": PASSWORD, "adult": True})
    with c.Session() as db:
        u = db.query(User).filter_by(email=email).one()
        u.is_admin, u.email_verified_at = True, datetime.now(UTC)
        db.commit()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _service_reports(restore, state, detail=""):
    rid, name = (restore / "request").read_text().split() if (restore / "request").exists() else \
        (json.loads((restore / "last-request.json").read_text())["id"], "")
    (restore / "request").unlink(missing_ok=True)
    (restore / "status.json").write_text(json.dumps({"state": state, "backup": name, "id": rid, "at": "2026-12-15T10:00:00Z",
                                                     "detail": detail}))
    backup_restore._cache["at"] = 0.0


def test_lists_backups_newest_first_for_admins_only(client, dirs):  # noqa: F811
    h = _admin(client)
    r = client.get("/api/admin/backups", headers=h)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["ready"] is True and data["restore"] == {"state": "none"}
    assert [b["name"] for b in data["backups"]] == ["skillforge-20261214-121005-before-restore.dump",
                                                     "skillforge-20261214-0300.dump", "skillforge-20261213-0300.dump"]
    assert data["backups"][0]["kind"] == "before-restore" and data["backups"][1]["kind"] == "backup"
    learner = client.post("/api/auth/register", json={"name": "L", "email": "l@example.com", "password": PASSWORD, "adult": True})
    assert client.get("/api/admin/backups", headers={"Authorization": f"Bearer {learner.json()['access_token']}"}).status_code == 403


def test_not_ready_without_the_service_or_the_newer_compose_file(client, dirs, monkeypatch):  # noqa: F811
    h = _admin(client)
    backups, restore = dirs
    old = time.time() - 120
    os.utime(restore / "alive", (old, old))
    data = client.get("/api/admin/backups", headers=h).json()
    assert data["ready"] is False and "backup service isn't running" in data["reason"]
    r = client.post("/api/admin/backups/restore", json={"name": "skillforge-20261214-0300.dump", "confirm": "RESTORE"}, headers=h)
    assert r.status_code == 409 and not (restore / "request").exists()
    monkeypatch.setattr(get_settings(), "restore_dir", str(backups / "missing"))
    assert "newer docker-compose.yml" in client.get("/api/admin/backups", headers=h).json()["reason"]


def test_asks_only_for_a_listed_backup_with_the_typed_confirmation(client, dirs):  # noqa: F811
    h = _admin(client)
    _, restore = dirs
    ask = lambda name, confirm="RESTORE": client.post("/api/admin/backups/restore", json={"name": name, "confirm": confirm}, headers=h)  # noqa: E731
    assert ask("skillforge-20261214-0300.dump", "restore").status_code == 422
    for bad in ("notes.txt", "../etc/passwd", "skillforge-20990101-0300.dump", "skillforge-20261214-0300.dump x"):
        assert ask(bad).status_code == 409, bad
    assert not (restore / "request").exists()
    r = ask("skillforge-20261214-0300.dump")
    assert r.status_code == 200 and r.json()["state"] == "waiting"
    rid, name = (restore / "request").read_text().split()
    assert name == "skillforge-20261214-0300.dump" and len(rid) == 16
    assert ask("skillforge-20261213-0300.dump").status_code == 503        # the site is closed while it waits
    with pytest.raises(backup_restore.RestoreError, match="already in progress"):
        backup_restore.ask("skillforge-20261213-0300.dump", "boss@example.com")


def test_site_closes_while_restoring_then_settles(client, dirs, monkeypatch):  # noqa: F811
    h = _admin(client)
    _, restore = dirs
    assert client.post("/api/admin/backups/restore", json={"name": "skillforge-20261213-0300.dump", "confirm": "RESTORE"},
                       headers=h).status_code == 200
    backup_restore._cache["at"] = 0.0
    r = client.get("/api/topics", headers=h)
    assert r.status_code == 503 and "being restored" in r.json()["detail"]
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/restore-status").json() == {"state": "waiting"}

    _service_reports(restore, "running")
    assert client.get("/api/topics", headers=h).status_code == 503
    assert client.get("/api/restore-status").json() == {"state": "running"}

    _service_reports(restore, "done")
    migrated = []
    monkeypatch.setattr("app.migrate.run_migrations", lambda engine: migrated.append(engine))
    engine = client.Session.kw["bind"]
    backup_restore.settle(engine)                          # what the first request after it does (with the app's engine)
    backup_restore.settle(engine)                          # once only
    assert len(migrated) == 1
    with client.Session() as db:
        logged = db.query(AdminAction).filter_by(action="backup.restore").all()
        assert len(logged) == 1 and logged[0].target == "skillforge-20261213-0300.dump" and logged[0].admin_email == "boss@example.com"
    backup_restore._cache["at"] = 0.0
    assert client.get("/api/topics", headers=h).status_code == 200
    st = client.get("/api/admin/backups", headers=h).json()["restore"]
    assert st["state"] == "done" and st["settled"] is True


def test_a_request_nobody_picks_up_is_dropped(client, dirs, monkeypatch):  # noqa: F811
    h = _admin(client)
    _, restore = dirs
    client.post("/api/admin/backups/restore", json={"name": "skillforge-20261213-0300.dump", "confirm": "RESTORE"}, headers=h)
    old = time.time() - 300
    os.utime(restore / "request", (old, old))
    backup_restore._cache["at"] = 0.0
    monkeypatch.setattr(backup_restore, "settle", lambda engine: None)   # the test app's engine isn't the test database
    st = backup_restore.status()
    assert st["state"] == "failed" and "didn't pick up" in st["detail"] and not (restore / "request").exists()
    assert client.get("/api/topics", headers=h).status_code == 200      # never stuck closed


def test_a_failed_restore_is_logged_and_changes_nothing_here(client, dirs, monkeypatch):  # noqa: F811
    h = _admin(client)
    _, restore = dirs
    client.post("/api/admin/backups/restore", json={"name": "skillforge-20261213-0300.dump", "confirm": "RESTORE"}, headers=h)
    _service_reports(restore, "failed", "Nothing was changed: pg_restore: error")
    migrated = []
    monkeypatch.setattr("app.migrate.run_migrations", lambda engine: migrated.append(engine))
    backup_restore.settle(client.Session.kw["bind"])
    assert migrated == []                                  # the database wasn't touched: no upgrade needed
    with client.Session() as db:
        assert db.query(AdminAction).filter_by(action="backup.restore_failed").count() == 1
