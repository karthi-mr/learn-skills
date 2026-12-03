"""Account self-service over HTTP: profile, password change/reset, data export and deletion."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import mailer
from app.config import get_settings
from app.content.loader import registry
from app.db import Base, get_db
from app.main import app
from app.models import LessonNote, QuizAttempt, User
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
    monkeypatch.setattr(mailer, "send", lambda to, subject, body, user_id=None: sent.append((to, body)))
    c = TestClient(app)
    c.sent, c.Session = sent, Session
    yield c
    app.dependency_overrides.clear()


def _register(c, email="acct@example.com", password="forge-ahead-42"):
    r = c.post("/api/auth/register", json={"name": "Acct", "email": email, "password": password})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_profile_and_password_change_signs_out_other_sessions(client):
    h1 = _register(client)
    h2 = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"email": "acct@example.com", "password": "forge-ahead-42"}).json()["access_token"]}
    assert client.patch("/api/auth/me", json={"name": "New Name"}, headers=h1).json()["name"] == "New Name"
    assert client.post("/api/auth/password", json={"current_password": "wrong", "new_password": "another1"}, headers=h1).status_code == 400
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "another1"}, headers=h1)
    assert r.status_code == 200
    fresh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=h2).status_code == 401           # the other session is signed out
    assert client.get("/api/auth/me", headers=fresh).status_code == 200
    assert client.post("/api/auth/login", json={"email": "acct@example.com", "password": "another1"}).status_code == 200


def test_forgot_and_reset_password_link_works_once(client):
    _register(client)
    same = client.post("/api/auth/forgot", json={"email": "nobody@example.com"})
    r = client.post("/api/auth/forgot", json={"email": "ACCT@example.com"})
    assert r.status_code == same.status_code == 202 and r.json() == same.json()   # doesn't reveal who has an account
    resets = [body for _, body in client.sent if "reset-password#token=" in body]   # (sign-up sent a confirm-your-email)
    assert len(resets) == 1
    link = next(line for line in resets[0].splitlines() if "reset-password#token=" in line)
    token = link.split("#token=")[1]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401   # not a login
    assert client.post("/api/auth/reset", json={"token": token, "new_password": "brandnew1"}).status_code == 200
    assert client.post("/api/auth/reset", json={"token": token, "new_password": "again1234"}).status_code == 400   # single use
    assert client.post("/api/auth/login", json={"email": "acct@example.com", "password": "brandnew1"}).status_code == 200


def test_export_and_delete_account(client):
    h = _register(client)
    with client.Session() as s:
        uid = s.query(User).one().id
        s.add(QuizAttempt(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", score=8, total=10, answers={}))
        s.add(LessonNote(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", note="hello"))
        s.commit()
    r = client.get("/api/auth/export", headers=h)
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = r.json()
    assert data["profile"]["email"] == "acct@example.com" and len(data["quiz_attempts"]) == 1
    assert data["lesson_notes"][0]["note"] == "hello" and "password_hash" not in str(data)

    assert client.request("DELETE", "/api/auth/me", json={"password": "forge-ahead-42", "confirm": "nope"}, headers=h).status_code == 422
    assert client.request("DELETE", "/api/auth/me", json={"password": "bad", "confirm": "DELETE"}, headers=h).status_code == 400
    assert client.request("DELETE", "/api/auth/me", json={"password": "forge-ahead-42", "confirm": "DELETE"}, headers=h).status_code == 204
    with client.Session() as s:
        assert s.query(User).count() == 0 and s.query(QuizAttempt).count() == 0 and s.query(LessonNote).count() == 0
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_new_passwords_must_be_strong_enough(client):
    def reg(pw, email="weak@example.com"):
        return client.post("/api/auth/register", json={"name": "W", "email": email, "password": pw})
    for weak, why in [("short1", "at least 8"), ("123456789", "too common"), ("Password1", "too common"), ("aaaaaaaaaa", "repeat"),
                      ("weakling", None), ("weakling1", None)]:
        r = reg(weak, "weakling@example.com")
        assert r.status_code == 422, weak
        if why:
            assert why in r.json()["detail"][0]["msg"], (weak, r.json())
    assert "email" in reg("weakling@example.com", "weakling@example.com").json()["detail"][0]["msg"]
    h = _register(client, "strong@example.com")
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "qwerty123"}, headers=h)
    assert r.status_code == 422
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "strong2024"}, headers=h)
    assert r.status_code == 400 and "email" in r.json()["detail"]


def test_password_rules():
    from app.passwords import password_problem, same_as_email
    assert password_problem("correct horse battery") is None
    assert password_problem("Tr0ub4dor&3") is None
    assert "8" in password_problem("abc12")
    assert password_problem("PASSWORD") is not None             # case doesn't matter
    assert same_as_email("Asha2024", "asha@example.com") and not same_as_email("ashaiscool", "asha@example.com")


def test_import_moves_data_to_another_account_and_merges(client):
    a = _register(client, "from@example.com")
    with client.Session() as s:
        uid = s.query(User).filter_by(email="from@example.com").one().id
        s.add(QuizAttempt(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", score=8, total=10, answers={"1": 2}))
        s.add(LessonNote(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", note="old note", bookmarked=True))
        s.commit()
    export = client.get("/api/auth/export", headers=a).json()

    b = _register(client, "to@example.com")
    r = client.post("/api/auth/import", content=__import__("json").dumps(export), headers=b)
    assert r.status_code == 200, r.text
    rep = r.json()["tables"]
    assert rep["quiz_attempts"]["added"] == 1 and rep["lesson_notes"]["added"] == 1
    with client.Session() as s:
        to = s.query(User).filter_by(email="to@example.com").one()
        assert s.query(QuizAttempt).filter_by(user_id=to.id).one().answers == {"1": 2}
        note = s.query(LessonNote).filter_by(user_id=to.id).one()
        assert note.note == "old note" and note.bookmarked

    again = client.post("/api/auth/import", content=__import__("json").dumps(export), headers=b).json()["tables"]
    assert again["quiz_attempts"] == {"added": 0, "updated": 0, "skipped": 1}, "importing twice changes nothing"

    newer = __import__("copy").deepcopy(export)                 # a newer note wins, an older one doesn't
    newer["lesson_notes"][0]["note"] = "edited later"
    newer["lesson_notes"][0]["updated_at"] = "2999-01-01T00:00:00+00:00"
    assert client.post("/api/auth/import", content=__import__("json").dumps(newer), headers=b).json()["tables"]["lesson_notes"]["updated"] == 1
    with client.Session() as s:
        assert s.query(LessonNote).filter_by(user_id=s.query(User).filter_by(email="to@example.com").one().id).one().note == "edited later"


def test_import_rejects_other_files_and_bad_values(client):
    h = _register(client, "imp@example.com")
    assert client.post("/api/auth/import", content=b"not json", headers=h).status_code == 400
    assert client.post("/api/auth/import", json={"hello": 1}, headers=h).status_code == 400
    bad = {"profile": {}, "quiz_attempts": [
        {"topic_slug": "python", "module_slug": "m", "section_slug": "s", "score": "eight", "total": 10, "answers": {}, "created_at": "2025-01-01T00:00:00"},
        {"topic_slug": "x" * 500, "module_slug": "m", "section_slug": "s", "score": 3, "total": 10, "answers": {}, "created_at": "2025-01-02T00:00:00"},
        "not a row",
    ], "certificates": [{"code": "ABC"}]}
    r = client.post("/api/auth/import", json=bad, headers=h).json()
    assert r["tables"]["quiz_attempts"] == {"added": 1, "updated": 0, "skipped": 2}
    assert r["not_imported"] == ["certificates"]
    with client.Session() as s:
        row = s.query(QuizAttempt).one()
        assert len(row.topic_slug) == 100, "long values are cut to the column's length"
