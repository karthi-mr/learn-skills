"""Confirm-your-email links and the read-only Admin page (admins: confirmed accounts named in ADMIN_EMAILS)."""
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import mailer
from app.config import get_settings
from app.content.loader import registry
from app.db import Base, get_db
from app.main import app
from app.models import Certificate, Enrollment, QuizAttempt, User
from app.ratelimit import limiter


@pytest.fixture()
def client(monkeypatch):
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    def db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = db
    limiter._hits.clear()
    sent = []
    monkeypatch.setattr(mailer, "send", lambda to, subject, body, user_id=None: sent.append((to, subject, body)))
    monkeypatch.setattr(get_settings(), "admin_emails", " Boss@Example.com , other@example.com")
    c = TestClient(app)
    c.sent, c.Session = sent, Session
    yield c
    app.dependency_overrides.clear()


def _register(c, email, name="Learner"):
    r = c.post("/api/auth/register", json={"name": name, "email": email, "password": "forge-ahead-42", "adult": True})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, r.json()["user"]


def _link_token(c, email):
    body = [b for to, subject, b in c.sent if to == email and subject == "Confirm your SkillForge email"][-1]
    return next(line for line in body.splitlines() if "verify-email#token=" in line).split("#token=")[1]


def test_sign_up_sends_a_link_that_confirms_the_email(client):
    h, user = _register(client, "new@example.com")
    assert user["email_verified"] is False and user["is_admin"] is False
    token = _link_token(client, "new@example.com")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401   # not a login
    assert client.post("/api/auth/verify", json={"token": "nonsense"}).status_code == 400
    r = client.post("/api/auth/verify", json={"token": token})                     # no sign-in needed (another device)
    assert r.status_code == 200 and r.json()["email"] == "new@example.com"
    assert client.get("/api/auth/me", headers=h).json()["email_verified"] is True
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 200   # opening it again is fine
    assert client.post("/api/auth/verify/resend", headers=h).json()["detail"] == "Your email is already confirmed."


def test_resend_is_limited_and_old_links_stop_at_another_address(client):
    h, _ = _register(client, "slow@example.com")
    client.cookies.clear()                                          # the sign-up left a session cookie behind
    assert client.post("/api/auth/verify/resend").status_code == 401
    assert client.post("/api/auth/verify/resend", headers=h).status_code == 202
    assert client.post("/api/auth/verify/resend", headers=h).status_code == 202
    r = client.post("/api/auth/verify/resend", headers=h)                          # sign-up + 2 resends = 3 an hour
    assert r.status_code == 429 and "confirmation emails" in r.json()["detail"]
    token = _link_token(client, "slow@example.com")
    with client.Session() as s:                                                     # the account's email changed since
        s.scalar(select(User).where(User.email == "slow@example.com")).email = "elsewhere@example.com"
        s.commit()
    assert client.post("/api/auth/verify", json={"token": token}).status_code == 400


def test_admin_page_only_for_confirmed_admins(client):
    boss_h, boss = _register(client, "boss@example.com", "Boss")
    assert boss["is_admin"] is False                                                # named, but not confirmed yet
    assert client.get("/api/admin/overview", headers=boss_h).status_code == 403
    client.post("/api/auth/verify", json={"token": _link_token(client, "boss@example.com")})
    assert client.get("/api/auth/me", headers=boss_h).json()["is_admin"] is True

    learner_h, learner = _register(client, "ann@example.com", "Ann")
    assert client.get("/api/admin/overview", headers=learner_h).status_code == 403
    assert client.get("/api/admin/users", headers=learner_h).status_code == 403
    assert client.post("/api/admin/reload-content", headers=learner_h).status_code == 403   # was open to anyone
    client.cookies.clear()
    assert client.get("/api/admin/overview").status_code == 401

    topic = next(iter(registry.topics))
    with client.Session() as s:
        s.add_all([Enrollment(user_id=learner["id"], topic_slug=topic),
                   QuizAttempt(user_id=learner["id"], topic_slug=topic, module_slug="m", section_slug="s", score=8, total=10),
                   Certificate(code="ABC123", user_id=learner["id"], topic_slug=topic, name="Ann", exam_score=9, exam_total=10,
                               issued_at=datetime.now(UTC))])
        s.commit()
    o = client.get("/api/admin/overview", headers=boss_h).json()
    assert (o["users"], o["verified"], o["new_7d"], o["active_7d"], o["enrollments"], o["certificates"]) == (2, 1, 2, 1, 1, 1)
    assert o["courses"] == [{"slug": topic, "title": registry.topics[topic].title, "enrolled": 1}]
    assert o["recent_certificates"][0]["code"] == "ABC123"

    rows = client.get("/api/admin/users?sort=active", headers=boss_h).json()
    assert rows["total"] == 2
    ann = rows["users"][0]
    assert (ann["email"], ann["enrollments"], ann["certificates"], ann["quizzes"], ann["email_verified"]) == ("ann@example.com", 1, 1, 1, False)
    assert ann["last_active"] is not None and rows["users"][1]["last_active"] is None
    found = client.get("/api/admin/users?q=BOSS", headers=boss_h).json()
    assert found["total"] == 1 and found["users"][0]["is_admin"] is True
    assert client.get("/api/admin/users?limit=500", headers=boss_h).status_code == 422
    assert client.post("/api/admin/reload-content", headers=boss_h).status_code == 200
