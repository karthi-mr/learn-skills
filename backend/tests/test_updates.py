"""The "a new version is out" check (app/updates.py): GitHub tags → newest version → the banner. No real requests."""
import httpx
import pytest

from app import updates
from app.config import get_settings
from app.models import User
from tests.test_account import client  # noqa: F401  (the fixture)


@pytest.fixture(autouse=True)
def fresh_state():
    updates.state.update(latest=None, checked_at=None, error=None)
    yield
    updates.state.update(latest=None, checked_at=None, error=None)


def _register(c, email):
    r = c.post("/api/auth/register", json={"name": "U", "email": email, "password": "forge-ahead-42", "adult": True})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_newest_published_version_wins():
    assert updates.newest(["v1.0.9", "v1.0.136", "v1.0.99", "release-2", "v2.0", "latest"]) == "1.0.136"
    assert updates.newest([]) is None
    assert updates.parse("1.0.136") == (1, 0, 136) and updates.parse("v1.0.136") == (1, 0, 136)
    assert updates.parse("nope") is None


def test_banner_when_github_has_a_newer_tag(client, monkeypatch):  # noqa: F811
    asked = []
    monkeypatch.setattr(updates, "fetch_tags", lambda repo: asked.append(repo) or ["v1.0.1", "v99.0.0"])
    h = _register(client, "learner@example.com")
    assert client.get("/api/updates", headers=h).json()["update_available"] is False      # not checked yet
    updates.check_now()
    assert asked == [get_settings().update_check_repo]
    r = client.get("/api/updates", headers=h).json()
    assert r["update_available"] is True and r["latest"] == "99.0.0" and r["current"] == client.app.version

    monkeypatch.setattr(get_settings(), "update_notice_for", "admins")         # a shared server: admins only
    assert client.get("/api/updates", headers=h).json()["update_available"] is False
    with client.Session() as s:
        from datetime import UTC, datetime
        u = s.query(User).filter_by(email="learner@example.com").one()
        u.is_admin, u.email_verified_at = True, datetime.now(UTC)
        s.commit()
    assert client.get("/api/updates", headers=h).json()["update_available"] is True
    client.cookies.clear()
    assert client.get("/api/updates").status_code == 401


def test_same_or_older_version_and_failures_show_nothing(client, monkeypatch):  # noqa: F811
    h = _register(client, "learner@example.com")
    monkeypatch.setattr(updates, "fetch_tags", lambda repo: [f"v{client.app.version}", "v1.0.0"])
    updates.check_now()
    assert client.get("/api/updates", headers=h).json()["update_available"] is False

    def down(repo):
        raise httpx.ConnectError("offline")
    monkeypatch.setattr(updates, "fetch_tags", down)
    updates.check_now()                                   # keeps what it knew, notes the error
    r = client.get("/api/updates", headers=h).json()
    assert r["latest"] == client.app.version and r["error"] == "ConnectError"


def test_turned_off(monkeypatch):
    monkeypatch.setattr(get_settings(), "update_check", False)
    monkeypatch.setattr(updates, "fetch_tags", lambda repo: pytest.fail("must not ask GitHub"))
    updates.check_now()
    assert updates.status("1.0.0")["enabled"] is False
