"""The admin account (python -m app.create_admin), the admin activity log, and courses built in the app."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import create_admin, mailer
from app.config import get_settings
from app.content.loader import registry
from app.db import Base, get_db
from app.main import app
from app.models import AdminAction, User
from app.ratelimit import limiter

PW = "forge-ahead-42"
ADMIN_PW = "a-long-admin-secret-9"


@pytest.fixture()
def client(monkeypatch):
    registry.load(get_settings().content_dir)
    registry.set_custom({})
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
    monkeypatch.setattr(mailer, "send", lambda *a, **k: None)
    monkeypatch.setattr(get_settings(), "admin_emails", "")
    # the command line talks to the test database
    monkeypatch.setattr(create_admin, "SessionLocal", Session)
    monkeypatch.setattr(create_admin, "wait_for_db", lambda: None)
    monkeypatch.setattr(create_admin, "run_migrations", lambda engine: "head")
    c = TestClient(app)
    c.Session = Session
    yield c
    app.dependency_overrides.clear()
    registry.set_custom({})


def _passwords(monkeypatch, *answers):
    it = iter(answers)
    monkeypatch.setattr(create_admin.getpass, "getpass", lambda prompt="": next(it))


def _login(c, email, password):
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _learner(c, email="learner@example.com"):
    r = c.post("/api/auth/register", json={"name": "Learner", "email": email, "password": PW})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def admin(client, monkeypatch):
    _passwords(monkeypatch, ADMIN_PW, ADMIN_PW)
    assert create_admin.main(["Boss@Example.com", "--name", "Site admin"]) == 0
    return _login(client, "boss@example.com", ADMIN_PW)


def _question(q="What is 2 + 2?", right=1):
    return {"q": q, "options": ["3", "4", "5"], "answer": right, "explain": "Add them."}


def _course(title="Intro to Git", **over):
    body = {
        "title": title, "tagline": "Version control from zero", "description": "Commits, branches and merges.",
        "icon": "terminal", "level": "Beginner", "tags": ["git"],
        "modules": [
            {"title": "First steps", "outcomes": ["Make a commit"],
             "sections": [{"title": "What is Git?", "content": "# Git\n\nGit tracks changes.", "quiz": [_question()]},
                          {"title": "Your first commit", "content": "Run `git commit`.", "minutes": 15, "quiz": [_question()]}],
             "test": {"questions": [_question("Which command saves a snapshot?", 0) | {"options": ["git commit", "git log"]}]}},
            {"title": "Branches",
             "sections": [{"title": "Branching", "content": "Branches are cheap.", "quiz": [_question()]}],
             "test": {"pass_mark": 60, "questions": [_question()]}},
        ],
    }
    body.update(over)
    return body


# ---------------------------------------------------------------- the admin account
def test_the_admin_account_is_made_on_the_command_line(client, monkeypatch, capsys):
    learner = _learner(client)
    assert client.get("/api/admin/overview", headers=learner).status_code == 403
    assert client.get("/api/admin/activity", headers=learner).status_code == 403
    assert client.get("/api/admin/courses", headers=learner).status_code == 403
    assert client.get("/api/admin/activity").status_code == 401

    _passwords(monkeypatch, "short", ADMIN_PW, "typo", ADMIN_PW, ADMIN_PW)   # too short, then a mismatch, then right
    assert create_admin.main(["boss@example.com"]) == 0
    h = _login(client, "boss@example.com", ADMIN_PW)
    me = client.get("/api/auth/me", headers=h).json()
    assert me["is_admin"] is True and me["email_verified"] is True
    assert client.get("/api/admin/overview", headers=h).status_code == 200
    assert client.get("/api/auth/me", headers=learner).json()["is_admin"] is False

    # promoting an existing account keeps its password; --list shows it; --revoke takes it away
    assert create_admin.main(["learner@example.com"]) == 0
    assert client.get("/api/admin/overview", headers=learner).status_code == 200
    capsys.readouterr()
    create_admin.main(["--list"])
    assert "boss@example.com" in capsys.readouterr().out
    assert create_admin.main(["learner@example.com", "--revoke"]) == 0
    assert client.get("/api/admin/overview", headers=learner).status_code == 403

    log = client.get("/api/admin/activity", headers=h).json()
    assert [i["action"] for i in log["items"]] == ["admin.revoke", "admin.promote", "admin.create"]


def test_nothing_in_the_app_can_make_an_admin(client, admin):
    learner = _learner(client)
    client.patch("/api/auth/me", headers=learner, json={"is_admin": True, "name": "Sneaky"})
    with client.Session() as s:
        assert s.scalar(select(User.is_admin).where(User.email == "learner@example.com")) is False


def test_admin_changes_are_logged(client, admin):
    learner = _learner(client)
    uid = client.get("/api/auth/me", headers=learner).json()["id"]
    assert client.post("/api/admin/coupons", headers=admin, json={"code": "WELCOME20", "percent_off": 20}).status_code == 201
    assert client.put("/api/admin/pricing/python", headers=admin, json={"price_rupees": 299, "xp_cost": 5000}).status_code == 200
    assert client.post(f"/api/admin/users/{uid}/access/python", headers=admin).status_code == 200
    log = client.get("/api/admin/activity", headers=admin).json()
    assert [i["action"] for i in log["items"]][:3] == ["access.grant", "price.set", "coupon.create"]
    grant = log["items"][0]
    assert grant["admin"] == "boss@example.com" and grant["target"] == "learner@example.com"
    only = client.get("/api/admin/activity?action=coupon", headers=admin).json()
    assert only["total"] == 1 and only["items"][0]["target"] == "WELCOME20"


# ---------------------------------------------------------------- the course builder
def test_build_publish_and_take_a_course(client, admin):
    learner = _learner(client)
    r = client.post("/api/admin/courses", headers=admin, json=_course())
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["slug"] == "intro-to-git" and c["published"] is False and c["modules"] == 2 and c["lessons"] == 3
    m1 = c["data"]["modules"][0]
    assert m1["slug"] == "first-steps" and [s["slug"] for s in m1["sections"]] == ["what-is-git", "your-first-commit"]

    # a draft is invisible to learners
    slugs = lambda: [t["slug"] for t in client.get("/api/topics", headers=learner).json()]  # noqa: E731
    assert "intro-to-git" not in slugs()
    assert client.get("/api/topics/intro-to-git", headers=learner).status_code == 404

    r = client.post("/api/admin/courses/intro-to-git/publish", headers=admin, json={"published": True})
    assert r.status_code == 200 and r.json()["live"] is True
    assert "intro-to-git" in slugs()
    lesson = client.get("/api/topics/intro-to-git/modules/first-steps/sections/what-is-git", headers=learner)
    assert lesson.status_code == 200 and "Git tracks changes" in lesson.text
    assert client.get("/api/topics/intro-to-git/modules/first-steps/test", headers=learner).status_code == 403   # after its lessons

    # renaming a lesson keeps its address (progress stays attached); a new lesson gets one
    body = _course()
    body["modules"] = c["data"]["modules"]
    body["modules"][0]["sections"][0]["title"] = "Why Git?"
    body["modules"][0]["sections"].append({"title": "Undoing things", "content": "git restore", "quiz": [_question()]})
    r = client.put("/api/admin/courses/intro-to-git", headers=admin, json=body)
    assert r.status_code == 200, r.text
    assert [s["slug"] for s in r.json()["data"]["modules"][0]["sections"]] == ["what-is-git", "your-first-commit", "undoing-things"]
    module = client.get("/api/topics/intro-to-git/modules/first-steps", headers=learner)
    assert module.status_code == 200 and "Undoing things" in module.text and "Why Git?" in module.text

    # a live course can't be deleted; unpublishing hides it again
    assert client.delete("/api/admin/courses/intro-to-git", headers=admin).status_code == 409
    assert client.post("/api/admin/courses/intro-to-git/publish", headers=admin, json={"published": False}).status_code == 200
    assert "intro-to-git" not in slugs()
    assert client.delete("/api/admin/courses/intro-to-git", headers=admin).status_code == 204
    assert client.get("/api/admin/courses", headers=admin).json() == []

    actions = [i["action"] for i in client.get("/api/admin/activity?action=course", headers=admin).json()["items"]]
    assert actions == ["course.delete", "course.unpublish", "course.update", "course.publish", "course.create"]


def test_the_builder_rejects_broken_courses(client, admin):
    bad = _course()
    bad["modules"][0]["sections"][0]["quiz"][0]["answer"] = 7
    assert client.post("/api/admin/courses", headers=admin, json=bad).status_code == 422
    no_quiz = _course()
    no_quiz["modules"][0]["sections"][0]["quiz"] = []                 # a lesson's quiz is what unlocks the next one
    assert client.post("/api/admin/courses", headers=admin, json=no_quiz).status_code == 422
    no_test = _course()
    del no_test["modules"][1]["test"]
    assert client.post("/api/admin/courses", headers=admin, json=no_test).status_code == 422
    assert client.post("/api/admin/courses", headers=admin, json=_course(modules=[])).status_code == 422
    assert client.post("/api/admin/courses", headers=admin, json=_course(gradient=["red", "blue"])).status_code == 422
    # a course file already lives at /learn/python
    r = client.post("/api/admin/courses", headers=admin, json=_course(title="Python", slug="python"))
    assert r.status_code == 409
    assert client.post("/api/admin/courses", headers=admin, json=_course(slug="Bad Slug!")).status_code == 422
    assert client.post("/api/admin/courses", headers=admin, json=_course()).status_code == 201
    assert client.post("/api/admin/courses", headers=admin, json=_course()).status_code == 409   # same address twice
    with client.Session() as s:
        assert s.scalar(select(AdminAction.action).where(AdminAction.action == "course.create")) == "course.create"
