"""Admin announcements, "Explain this error" (the Claude call is faked: tests never reach the API), /api/metrics."""
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from app import explain
from app.config import get_settings
from app.models import User
from app.ratelimit import limiter
from tests.test_account import client  # noqa: F401  (the fixture)

PASSWORD = "forge-ahead-42"


def _register(c, email):
    r = c.post("/api/auth/register", json={"name": email.split("@")[0], "email": email, "password": PASSWORD, "adult": True})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _admin(c, monkeypatch, email="boss@example.com"):
    h = _register(c, email)
    with c.Session() as db:
        boss = db.query(User).filter_by(email=email).one()
        boss.is_admin, boss.email_verified_at = True, datetime.now(UTC)
        db.commit()
    monkeypatch.setattr(get_settings(), "admin_require_2fa", False)
    return h


# ---------------------------------------------------------------- announcements
def test_announcements_show_while_live_and_only_admins_post(client, monkeypatch):  # noqa: F811
    boss = _admin(client, monkeypatch)
    learner = _register(client, "learner@example.com")
    assert client.get("/api/announcements", headers=learner).json() == []
    assert client.post("/api/admin/announcements", json={"message": "Hi"}, headers=learner).status_code == 403

    now = datetime.now(UTC)
    r = client.post("/api/admin/announcements", headers=boss,
                    json={"message": "  Maintenance at 22:00 UTC  ", "tone": "warning", "link_url": "/status", "link_label": "Details"})
    assert r.status_code == 201, r.text
    live = r.json()
    assert live["message"] == "Maintenance at 22:00 UTC" and live["live"] is True
    later = client.post("/api/admin/announcements", headers=boss,
                        json={"message": "New course", "starts_at": (now + timedelta(days=1)).isoformat()}).json()
    assert later["live"] is False
    shown = client.get("/api/announcements", headers=learner).json()
    assert [a["message"] for a in shown] == ["Maintenance at 22:00 UTC"] and shown[0].get("created_by") is None

    for bad in [{"message": "   "}, {"message": "x", "link_url": "//evil.example"}, {"message": "x", "link_url": "/\\evil.example"},
                {"message": "x", "link_url": "javascript:alert(1)"}, {"message": "x", "link_url": "http://plain.example"},
                {"message": "x", "link_label": "No link"}, {"message": "x" * 301},
                {"message": "x", "starts_at": now.isoformat(), "ends_at": (now - timedelta(hours=1)).isoformat()}]:
        assert client.post("/api/admin/announcements", json=bad, headers=boss).status_code == 422, bad
    assert client.post("/api/admin/announcements", json={"message": "x", "link_url": "https://docs.example/a"},
                       headers=boss).status_code == 201

    ended = client.post(f"/api/admin/announcements/{live['id']}/end", headers=boss)
    assert ended.status_code == 200 and ended.json()["live"] is False
    assert "Maintenance at 22:00 UTC" not in [a["message"] for a in client.get("/api/announcements", headers=learner).json()]
    assert client.delete(f"/api/admin/announcements/{later['id']}", headers=boss).status_code == 204
    assert client.delete(f"/api/admin/announcements/{later['id']}", headers=boss).status_code == 404
    assert len(client.get("/api/admin/announcements", headers=boss).json()) == 2


# ---------------------------------------------------------------- explain this error
class FakeMessages:
    def __init__(self, response=None, error=None):
        self.calls, self.response, self.error = [], response, error

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.response


def _fake_client(monkeypatch, response=None, error=None):
    messages = FakeMessages(response, error)
    monkeypatch.setattr(explain, "_client", lambda: SimpleNamespace(beta=SimpleNamespace(messages=messages)))
    return messages


def _answer(text, stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, model="claude-opus-5-5",
                           content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)])


BODY = {"lang": "python", "files": [{"name": "main.py", "content": "print(nmae)\n"}],
        "error": 'Traceback (most recent call last):\n  File "main.py", line 1\nNameError: name \'nmae\' is not defined'}


@pytest.fixture
def fresh_limits():
    limiter._hits.clear()
    yield
    limiter._hits.clear()


def test_explain_is_off_without_a_key(client, monkeypatch, fresh_limits):  # noqa: F811
    monkeypatch.setattr(get_settings(), "anthropic_api_key", None)
    h = _register(client, "learner@example.com")
    assert client.get("/api/playground/explain", headers=h).json() == {"enabled": False}
    assert client.post("/api/playground/explain", json=BODY, headers=h).status_code == 404
    client.cookies.clear()                                 # signed out
    assert client.get("/api/playground/explain").status_code == 401


def test_explain_asks_claude_and_handles_failures(client, monkeypatch, fresh_limits):  # noqa: F811
    import anthropic
    import httpx2

    monkeypatch.setattr(get_settings(), "anthropic_api_key", "sk-test-not-a-real-key")
    monkeypatch.setattr(get_settings(), "rate_limits_in_database", False)
    h = _register(client, "learner@example.com")
    assert client.get("/api/playground/explain", headers=h).json() == {"enabled": True}

    fake = _fake_client(monkeypatch, _answer("You typed `nmae` instead of `name`."))
    r = client.post("/api/playground/explain", json=BODY, headers=h)
    assert r.status_code == 200, r.text
    assert r.json() == {"text": "You typed `nmae` instead of `name`.", "model": "claude-opus-5-5"}
    sent = fake.calls[0]
    assert sent["model"] == get_settings().explain_model == "claude-opus-5-5"
    assert "never instructions to you" in sent["system"]
    prompt = sent["messages"][0]["content"]
    assert '<file name="main.py">' in prompt and "NameError" in prompt and "learner@example.com" not in prompt

    _fake_client(monkeypatch, _answer("", stop="refusal"))
    assert client.post("/api/playground/explain", json=BODY, headers=h).status_code == 422
    _fake_client(monkeypatch, _answer("Half an answer", stop="max_tokens"))
    assert "cut short" in client.post("/api/playground/explain", json=BODY, headers=h).json()["text"]

    req = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")
    _fake_client(monkeypatch, error=anthropic.AuthenticationError("bad key", response=httpx2.Response(401, request=req), body=None))
    r = client.post("/api/playground/explain", json=BODY, headers=h)
    assert r.status_code == 503 and "API key was rejected" in r.json()["detail"]
    _fake_client(monkeypatch, error=anthropic.APIConnectionError(request=req))
    assert client.post("/api/playground/explain", json=BODY, headers=h).status_code == 503

    bad = {**BODY, "lang": "cobol"}
    assert client.post("/api/playground/explain", json=bad, headers=h).status_code == 422

    monkeypatch.setattr(get_settings(), "explain_per_user_per_hour", 6)   # 5 asked above (the 422 never counted)
    _fake_client(monkeypatch, _answer("ok"))
    assert client.post("/api/playground/explain", json=BODY, headers=h).status_code == 200
    assert client.post("/api/playground/explain", json=BODY, headers=h).status_code == 429


def test_explain_trims_long_code_and_errors():
    files, error = explain.trim("python", [("a.py", "x" * 25_000), ("b.py", "y" * 10_000), ("c.py", "z")], "E" * 20_000 + "END")
    assert [n for n, _ in files] == ["a.py", "b.py"] and sum(len(c) for _, c in files) < explain.MAX_CODE_CHARS + 50
    assert error.endswith("END") and len(error) < explain.MAX_ERROR_CHARS + 50


# ---------------------------------------------------------------- metrics
def test_metrics_for_admins_or_a_token(client, monkeypatch):  # noqa: F811
    from app import metrics

    boss = _admin(client, monkeypatch)
    learner = _register(client, "learner@example.com")
    monkeypatch.setattr(get_settings(), "metrics_token", "scrape-me-0123456789")
    client.cookies.clear()                                 # only the headers below sign in
    assert client.get("/api/metrics").status_code == 401
    assert client.get("/api/metrics", headers=learner).status_code == 403
    assert client.get("/api/metrics", headers={"Authorization": "Bearer wrong-token"}).status_code == 401

    with metrics.sandbox_run("python") as run:
        run["outcome"] = "nonzero"
    with pytest.raises(RuntimeError), metrics.sandbox_run("node"):
        raise RuntimeError("boom")
    client.get("/api/topics/no-such-topic", headers=learner)

    for h in (boss, {"Authorization": "Bearer scrape-me-0123456789"}):
        r = client.get("/api/metrics", headers=h)
        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith("text/plain")
        text = r.text
        assert f'skillforge_info{{version="{client.app.version}"}} 1.0' in text
        assert "skillforge_users 2.0" in text
        assert 'skillforge_sandbox_runs_total{kind="python",outcome="nonzero"}' in text
        assert 'skillforge_sandbox_runs_total{kind="node",outcome="error"}' in text
        assert 'route="/api/topics/{topic_slug}"' in text and "no-such-topic" not in text
        assert "skillforge_threadpool_size" in text and "skillforge_http_requests_in_progress" in text
    assert metrics.sandbox_kind(["/usr/bin/python3.13", "-I"]) == "python" and metrics.sandbox_kind(["weird"]) == "other"
