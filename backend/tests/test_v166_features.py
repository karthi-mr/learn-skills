"""v1.0.166: the first-visit tour flag, placement tests, the weekly progress email, learning-path certificates and
editing built-in lessons from Admin → Lessons."""
import re
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import pytest

from app import paths, placement, weekly_email
from app.config import get_settings
from app.content.loader import registry
from app.models import (
    AdminAction,
    Certificate,
    LessonOverride,
    ModulePlacement,
    PlacementTest,
    QuizAttempt,
    User,
)
from tests.test_account import client  # noqa: F401  (the fixture)

PASSWORD = "forge-ahead-42"


def _user(c, email="learner@example.com", admin=False, verified=True):
    r = c.post("/api/auth/register", json={"name": "Lee Learner", "email": email, "password": PASSWORD, "adult": True})
    assert r.status_code == 201, r.text
    with c.Session() as db:
        u = db.query(User).filter_by(email=email).one()
        u.is_admin = admin
        u.email_verified_at = datetime.now(UTC) if verified else None
        db.commit()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def no_2fa(monkeypatch):
    monkeypatch.setattr(get_settings(), "admin_require_2fa", False)


# ---------------------------------------------------------------- tour + email settings
def test_new_accounts_see_the_tour_until_they_finish_it(client):  # noqa: F811
    h = _user(client)
    me = client.get("/api/auth/me", headers=h).json()
    assert me["tour_seen"] is False and me["weekly_email"] is True
    assert client.post("/api/auth/me/tour", json={"seen": True}, headers=h).json()["tour_seen"] is True
    assert client.get("/api/auth/me", headers=h).json()["tour_seen"] is True
    assert client.post("/api/auth/me/tour", json={"seen": False}, headers=h).json()["tour_seen"] is False   # "Take the tour"
    assert client.put("/api/auth/me/weekly-email", json={"on": False}, headers=h).json()["weekly_email"] is False


# ---------------------------------------------------------------- placement test
def _answer(topic_slug, token, right_modules):
    """Right answers (shown positions) for questions of `right_modules`, wrong ones for the rest."""
    data = jwt.decode(token, get_settings().jwt_secret, algorithms=[get_settings().jwt_algorithm])
    topic = registry.topic(topic_slug)
    out = []
    for m, src, i, perm in data["q"]:
        sec = next(s for s in topic.module(m).sections if s.slug == src)
        right = perm.index(sec.quiz[i].answer)
        out.append(right if m in right_modules else (right + 1) % len(perm))
    return out


def test_placement_skips_the_modules_you_know_in_order(client):  # noqa: F811
    h = _user(client)
    topic = registry.topic("python")
    mods = [m.slug for m in placement.tested_modules(topic)]
    assert len(mods) >= 4

    assert client.get("/api/topics/python/placement", headers=h).status_code == 409        # enroll first
    assert client.get("/api/topics/python", headers=h).json()["placement"]["available"] is False
    client.post("/api/topics/python/enroll", headers=h)
    assert client.get("/api/topics/python", headers=h).json()["placement"] == {"taken": False, "placed": 0, "available": True}

    t = client.get("/api/topics/python/placement", headers=h).json()
    assert len(t["questions"]) == placement.PER_MODULE * len(mods)
    assert all("answer" not in q for q in t["questions"])                                   # never sent before grading
    # modules 1, 2 and 4 known; 3 not → only 1 and 2 are skipped (in order from module 1)
    answers = _answer("python", t["attempt"], {mods[0], mods[1], mods[3]})
    r = client.post("/api/topics/python/placement", json={"answers": answers, "attempt": t["attempt"]}, headers=h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert [p["slug"] for p in out["placed"]] == mods[:2]
    assert out["start"] == mods[2]
    assert [m["placed"] for m in out["modules"][:4]] == [True, True, False, False]

    progress = out["progress"]
    by = {m["slug"]: m for m in progress["modules"]}
    assert by[mods[0]]["status"] == "placed" and by[mods[0]]["cleared"] and not by[mods[0]]["completed"]
    assert by[mods[2]]["unlocked"] is True                                                   # the next module opens
    assert progress["placement"] == {"taken": True, "placed": 2, "available": False}
    assert progress["exam"]["certificate_ready"] is False

    # one try per course
    assert client.get("/api/topics/python/placement", headers=h).status_code == 409
    again = client.post("/api/topics/python/placement", json={"answers": answers, "attempt": t["attempt"]}, headers=h)
    assert again.status_code == 409
    with client.Session() as db:
        assert db.query(PlacementTest).count() == 1
        assert {p.module_slug for p in db.query(ModulePlacement).all()} == set(mods[:2])


def test_placement_with_nothing_known_starts_at_module_1(client):  # noqa: F811
    h = _user(client)
    client.post("/api/topics/python/enroll", headers=h)
    t = client.get("/api/topics/python/placement", headers=h).json()
    out = client.post("/api/topics/python/placement", json={"answers": [None] * len(t["questions"]), "attempt": t["attempt"]},
                      headers=h).json()
    assert out["placed"] == [] and out["start"] == registry.topic("python").modules[0].slug
    assert out["progress"]["placement"]["taken"] is True


# ---------------------------------------------------------------- weekly progress email
def test_weekly_email_report_and_who_gets_it(client, monkeypatch):  # noqa: F811
    h = _user(client, "active@example.com")
    _user(client, "idle@example.com")                     # no study in 30 days → not emailed
    off = _user(client, "off@example.com")
    _user(client, "unverified@example.com", verified=False)
    client.put("/api/auth/me/weekly-email", json={"on": False}, headers=off)
    client.post("/api/topics/python/enroll", headers=h)
    now = datetime(2026, 12, 14, 4, 0, tzinfo=UTC)        # a Monday, after 03:00 UTC
    topic = registry.topic("python")
    m = topic.modules[0]
    with client.Session() as db:
        for email in ("active@example.com", "off@example.com", "unverified@example.com"):
            u = db.query(User).filter_by(email=email).one()
            for s in m.sections[:2]:
                db.add(QuizAttempt(user_id=u.id, topic_slug="python", module_slug=m.slug, section_slug=s.slug,
                                   score=len(s.quiz), total=len(s.quiz), answers={}, created_at=now - timedelta(days=2)))
        db.commit()
        due = weekly_email.due(db, now)
        assert [u.email for u in due] == ["active@example.com"]
        user = due[0]
        r = weekly_email.report(db, user, now)
        assert r["lessons"] == 2 and r["quizzes"] == 2 and r["active_days"] == 1
        assert r["courses"] == [{"title": topic.title, "lessons": 2}]
        assert r["next"]["path"] == f"/learn/python/{m.slug}/{m.sections[2].slug}"
        subject, body = weekly_email.compose(user, r)
        assert subject == "Your SkillForge week: 2 lessons done"
        assert "Lessons finished: 2" in body and m.sections[2].title in body
        token = re.search(r"weekly-off\?token=(\S+)", body).group(1)

    # sending: the right day and hour only, once per week
    monkeypatch.setattr(weekly_email, "SessionLocal", client.Session)
    sent = []
    monkeypatch.setattr(weekly_email.mailer, "send", lambda to, subject, body, user_id=None: sent.append((to, subject)))
    assert weekly_email.send_due(now - timedelta(days=1)) == 0                       # Sunday
    assert weekly_email.send_due(now.replace(hour=2)) == 0                           # too early
    assert weekly_email.send_due(now) == 1 and sent[0][0] == "active@example.com"
    assert weekly_email.send_due(now + timedelta(hours=1)) == 0                       # not twice

    # the one-click unsubscribe link
    import app.db
    monkeypatch.setattr(app.db, "SessionLocal", client.Session)
    assert client.get("/api/email/weekly-off?token=nope").status_code == 400
    page = client.get(f"/api/email/weekly-off?token={token}")
    assert page.status_code == 200 and "won't get the weekly progress email" in page.text
    assert client.get("/api/auth/me", headers=h).json()["weekly_email"] is False

    preview = client.get("/api/auth/me/weekly-email/preview", headers=h).json()
    assert preview["subject"].startswith("Your SkillForge week") and preview["on"] is False


# ---------------------------------------------------------------- learning paths
def test_backend_and_frontend_paths_agree():
    js = (Path(__file__).resolve().parents[2] / "frontend/src/lib/paths.js")
    if not js.exists():
        pytest.skip("frontend sources not mounted")
    text = js.read_text()
    assert re.findall(r"\{ id: '([a-z-]+)'", text) == [p["id"] for p in paths.PATHS]
    for p in paths.PATHS:
        line = next(l for l in text.splitlines() if f"id: '{p['id']}'" in l)
        assert re.findall(r"'([a-z0-9-]+)'", line.split("topics:")[1]) == p["topics"], p["id"]


def test_path_certificate_needs_every_course_certificate(client):  # noqa: F811
    h = _user(client)
    rows = {p["id"]: p for p in client.get("/api/paths", headers=h).json()}
    ai = rows["ai"]
    assert ai["done"] == 0 and ai["ready"] is False and ai["certificate"] is None
    r = client.post("/api/paths/ai/certificate", headers=h)
    assert r.status_code == 409 and "still to go" in r.json()["detail"]
    assert client.post("/api/paths/nope/certificate", headers=h).status_code == 404
    with client.Session() as db:
        u = db.query(User).filter_by(email="learner@example.com").one()
        for c in ai["courses"]:
            db.add(Certificate(code=secrets.token_urlsafe(9), user_id=u.id, topic_slug=c["slug"], name=u.name,
                               exam_score=27, exam_total=30, details={}))
        db.commit()
    assert {p["id"]: p for p in client.get("/api/paths", headers=h).json()}["ai"]["ready"] is True
    cert = client.post("/api/paths/ai/certificate", headers=h).json()
    assert cert["title"] == "AI / ML engineer" and cert["name"] == "Lee Learner"
    assert [c["slug"] for c in cert["courses"]] == [c["slug"] for c in ai["courses"]]
    assert client.post("/api/paths/ai/certificate", headers=h).json()["code"] == cert["code"]     # the same one again
    public = client.get(f"/api/path-certificates/{cert['code']}")                                   # no sign-in
    assert public.status_code == 200 and "email" not in public.text
    assert client.get("/api/path-certificates/missing").status_code == 404
    assert {p["id"]: p for p in client.get("/api/paths", headers=h).json()}["ai"]["certificate"] == cert["code"]


# ---------------------------------------------------------------- Admin → Lessons
def test_admin_edits_a_built_in_lesson_and_resets_it(client, no_2fa):  # noqa: F811
    admin = _user(client, "boss@example.com", admin=True)
    learner = _user(client, "lee@example.com")
    topic = registry.topic("python")
    m, s = topic.modules[0], topic.modules[0].sections[0]
    original = s.content
    url = f"/api/admin/lessons/python/{m.slug}/{s.slug}"
    assert client.get("/api/admin/lessons", headers=learner).status_code == 403
    tree = client.get("/api/admin/lessons", headers=admin).json()
    assert any(t["slug"] == "python" for t in tree)

    got = client.get(url, headers=admin).json()
    assert got["edited"] is False and got["content"] == original
    r = client.put(url, json={"title": "Hello, Python (edited)", "summary": "New summary", "content": original + "\n\nExtra zebracorn line."},
                   headers=admin)
    assert r.status_code == 200 and r.json()["edited"] is True and r.json()["updated_by"] == "boss@example.com"
    client.post("/api/topics/python/enroll", headers=learner)
    lesson = client.get(f"/api/topics/python/modules/{m.slug}/sections/{s.slug}", headers=learner).json()
    assert "zebracorn" in lesson["section"]["content"] and lesson["section"]["title"] == "Hello, Python (edited)"
    assert "zebracorn" in client.get("/api/search?q=zebracorn", headers=learner).text              # search sees it
    assert client.put(url, json={"title": "", "summary": "", "content": "x"}, headers=admin).status_code == 422

    # back to the file's own text: the edit is dropped
    same = client.put(url, json={"title": got["original"]["title"], "summary": got["original"]["summary"], "content": original},
                      headers=admin).json()
    assert same["edited"] is False
    client.put(url, json={"title": "Edited again", "summary": "", "content": "short"}, headers=admin)
    reset = client.delete(url, headers=admin).json()
    assert reset["edited"] is False and reset["content"] == original and s.content == original
    with client.Session() as db:
        assert db.query(LessonOverride).count() == 0
        assert {a.action for a in db.query(AdminAction).all()} >= {"lesson.edit", "lesson.reset"}
    assert client.get("/api/admin/lessons/python/nope/nope", headers=admin).status_code == 404
