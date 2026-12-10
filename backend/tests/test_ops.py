"""New sign-in emails, rate limits kept in the database, request ids / error replies, and admin alerts."""
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app import alerts
from app.db import Base
from app.main import app
from app.ratelimit import SlidingWindowLimiter
from tests.test_account import client  # noqa: F401  (the fixture)

CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
FIREFOX_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"


def _new_sign_in_mails(c):
    return [body for _, body in c.sent if "signed in from a new device" in body]


def test_a_sign_in_from_a_new_browser_emails_the_owner(client):  # noqa: F811
    r = client.post("/api/auth/register", json={"name": "Dev", "email": "dev@example.com", "password": "forge-ahead-42", "adult": True},
                    headers={"User-Agent": CHROME_MAC})
    assert r.status_code == 201
    login = lambda ua: client.post("/api/auth/login", json={"email": "dev@example.com", "password": "forge-ahead-42"},  # noqa: E731
                                   headers={"User-Agent": ua})
    assert login(CHROME_MAC).status_code == 200
    assert _new_sign_in_mails(client) == []                    # the browser it signed up in
    assert login(FIREFOX_WIN).status_code == 200
    mails = _new_sign_in_mails(client)
    assert len(mails) == 1 and "Firefox on Windows" in mails[0]
    assert login(FIREFOX_WIN).status_code == 200
    assert len(_new_sign_in_mails(client)) == 1               # known now


def test_long_window_limits_survive_a_restart():
    engine = create_engine("sqlite://")
    import app.models  # noqa: F401
    Base.metadata.create_all(engine)
    first = SlidingWindowLimiter()
    first.use_database(engine)
    for _ in range(3):
        first.hit("login-acct:a@example.com", 3, 900)
    with pytest.raises(HTTPException) as err:
        first.hit("login-acct:a@example.com", 3, 900)
    assert err.value.status_code == 429 and "wait" in err.value.detail
    restarted = SlidingWindowLimiter()                        # a new process: the count is still there
    restarted.use_database(engine)
    with pytest.raises(HTTPException):
        restarted.hit("login-acct:a@example.com", 3, 900)
    restarted.reset("login-acct:a@example.com")
    restarted.hit("login-acct:a@example.com", 3, 900)
    for _ in range(5):                                         # short windows stay in memory
        restarted.hit("run:1", 10, 60)
    from sqlalchemy import text
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM rate_limit_hits WHERE key = 'run:1'")).scalar() == 0


def test_a_crash_gets_an_error_id_and_an_alert(monkeypatch):
    sent = []
    monkeypatch.setattr(alerts, "notify", lambda kind, subject, body: sent.append((kind, subject, body)) or True)

    @app.get("/api/__test_crash")
    def crash():
        raise RuntimeError("boom")

    try:
        r = TestClient(app, raise_server_exceptions=False).get("/api/__test_crash")
    finally:
        app.router.routes[:] = [rt for rt in app.router.routes if getattr(rt, "path", "") != "/api/__test_crash"]
    assert r.status_code == 500
    rid = r.json()["error_id"]
    assert r.headers["x-request-id"] == rid and rid in r.json()["detail"]
    assert sent and "RuntimeError" in sent[0][1] and rid in sent[0][2]
    ok = TestClient(app).get("/api/health")
    assert len(ok.headers["x-request-id"]) >= 8


def test_alerts_go_out_at_most_hourly_per_kind(monkeypatch):
    mails = []
    monkeypatch.setattr(alerts.mailer, "send", lambda to, subject, body, user_id=None: mails.append((to, subject, body)))
    monkeypatch.setattr(alerts.get_settings(), "alert_emails", "ops@example.com")
    monkeypatch.setattr(alerts, "_last", {})
    monkeypatch.setattr(alerts, "_skipped", {})

    class Now:                                                  # run the sending thread inline
        def __init__(self, target, daemon):
            self.target = target

        def start(self):
            self.target()

    monkeypatch.setattr(alerts.threading, "Thread", Now)
    assert alerts.notify("sandbox", "Sandbox failed", "details") is True
    assert alerts.notify("sandbox", "Sandbox failed", "details") is False
    assert alerts.notify("error:X", "Other", "details") is True
    assert [m[0] for m in mails] == ["ops@example.com", "ops@example.com"]
    assert mails[0][1] == "[SkillForge alert] Sandbox failed"
