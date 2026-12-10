"""Topic final exam (30 questions across every module) and the shareable certificate."""
import pytest
from fastapi import HTTPException
from quizkit import key, refs
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.attempts import EXAM_QUESTIONS, TEST_SLUG
from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.models import ProjectSkip, ProjectSubmission, QuizAttempt, User
from app.progress import topic_progress
from app.routers.learn import QuizSubmission, claim_certificate, get_exam, my_certificates, public_certificate, submit_exam
from app.routers.study import my_stats


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="exam@example.com", name="Ada Learner", password_hash="x")
    db.add(u); db.commit(); return u


def _clear_topic(db, u, slug, defer_last_project=False, imported=False):
    topic = registry.topic(slug)
    for i, m in enumerate(topic.modules):
        for s in m.sections:
            db.add(QuizAttempt(user_id=u.id, topic_slug=slug, module_slug=m.slug, section_slug=s.slug, score=10, total=10, answers={}, imported=imported))
        if m.test is not None:
            db.add(QuizAttempt(user_id=u.id, topic_slug=slug, module_slug=m.slug, section_slug=TEST_SLUG, score=15, total=15, answers={}, imported=imported))
        elif defer_last_project and i == len(topic.modules) - 1:
            db.add(ProjectSkip(user_id=u.id, topic_slug=slug, module_slug=m.slug))
        else:
            db.add(ProjectSubmission(user_id=u.id, topic_slug=slug, module_slug=m.slug, filename="x", score=95, results={}, imported=imported))
    db.commit()
    return topic


def test_exam_locked_until_every_module_is_cleared(db, user):
    with pytest.raises(HTTPException) as e:
        get_exam("spreadsheets", db, user)
    assert e.value.status_code == 403
    assert not topic_progress(db, user, registry.topic("spreadsheets"))["exam"]["unlocked"]


def test_exam_spreads_over_modules_and_issues_a_certificate(db, user):
    topic = _clear_topic(db, user, "spreadsheets")
    for _ in range(20):                      # (almost always the first draw) one that includes module-test questions
        out = get_exam(topic.slug, db, user)
        served = refs(out["attempt"])
        if any(r.src == TEST_SLUG for r in served):
            break
    assert len(out["questions"]) == EXAM_QUESTIONS == len({(r.module, r.src, r.index) for r in served})
    per_module = [sum(1 for r in served if r.module == m.slug) for m in topic.modules]
    assert max(per_module) - min(per_module) <= 1                       # an even spread over the 6 modules
    assert all(q["source"] for q in out["questions"])
    # module-test questions bring their module's scenario data along (they refer to it)
    with_ctx = [q for q, r in zip(out["questions"], served) if r.src == TEST_SLUG]
    assert with_ctx and all(out["contexts"][q["context"]].strip() for q in with_ctx)
    assert all("context" not in q for q, r in zip(out["questions"], served) if r.src != TEST_SLUG)

    right = key(out["attempt"], topic.slug)
    r = submit_exam(topic.slug, QuizSubmission(answers=right[:20] + [None] * 10, attempt=out["attempt"]), db, user)
    assert r["score"] == 20 and not r["passed"] and r["certificate"] is None   # 67% < 70%

    out = get_exam(topic.slug, db, user)
    r = submit_exam(topic.slug, QuizSubmission(answers=key(out["attempt"], topic.slug), attempt=out["attempt"]), db, user)
    assert r["passed"] and r["certificate_new"]
    cert = r["certificate"]
    assert cert["name"] == "Ada Learner" and cert["exam_score"] == 30 and len(cert["modules"]) == 6
    assert "email" not in str(public_certificate(cert["code"], db)).lower()    # the public page never shows the email
    assert public_certificate(cert["code"], db)["topic"]["title"] == topic.title
    assert [c["code"] for c in my_certificates(db, user)] == [cert["code"]]
    assert claim_certificate(topic.slug, db, user)["code"] == cert["code"]      # idempotent
    assert topic_progress(db, user, topic)["exam"]["certificate"]["code"] == cert["code"]
    assert any("final exam" in a["label"] for a in my_stats(db, user)["activity"])
    with pytest.raises(HTTPException):
        public_certificate("nope", db)


def test_certificate_waits_for_deferred_projects(db, user):
    topic = _clear_topic(db, user, "python", defer_last_project=True)
    out = get_exam(topic.slug, db, user)                                 # deferred project still clears the module
    r = submit_exam(topic.slug, QuizSubmission(answers=key(out["attempt"], topic.slug), attempt=out["attempt"]), db, user)
    assert r["passed"] and r["certificate"] is None
    with pytest.raises(HTTPException) as e:
        claim_certificate(topic.slug, db, user)
    assert e.value.status_code == 403
    db.add(ProjectSubmission(user_id=user.id, topic_slug=topic.slug, module_slug=topic.modules[-1].slug, filename="x", score=80, results={}))
    db.commit()
    assert topic_progress(db, user, topic)["exam"]["certificate_ready"]
    assert claim_certificate(topic.slug, db, user)["exam_score"] == EXAM_QUESTIONS


def test_sample_certificate_previews_every_track():
    from app.routers.learn import sample_certificate
    for topic in registry.topics.values():
        s = sample_certificate(topic.slug)
        assert s["sample"] is True and s["code"] == "SAMPLE" and s["name"]
        assert [m["title"] for m in s["modules"]] == [m.title for m in topic.modules]
        assert all(m["result"].endswith(("project", "test")) for m in s["modules"])
        assert s["exam_total"] == EXAM_QUESTIONS and s["exam_percent"] >= 70
        assert s["sections"] == sum(len(m.sections) for m in topic.modules) and s["hours"] > 0
        assert s["topic"]["level"] == topic.level and s["topic"]["skills"] == list(topic.tags)
    with pytest.raises(HTTPException):
        sample_certificate("no-such-topic")


def test_share_card_and_preview_image():
    from types import SimpleNamespace

    from app.cert_image import render_certificate_png
    from app.models import Certificate
    from app.routers.learn import certificate_image, share_certificate
    png = render_certificate_png(name="Ada Lovelace", topic="Python", issued="15 Jan 2026", code="abc123",
                                 gradient=["#3776ab", "#ffd43b"], exam_percent=93)
    assert png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) > 5000
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        u = User(email="share@example.com", name="Ada <Lovelace>", password_hash="x")
        db.add(u); db.commit()
        db.add(Certificate(code="Sh4reCode", user_id=u.id, topic_slug="python", name=u.name, exam_score=28, exam_total=30,
                           details={"modules": [], "hours": 1, "sections": 1, "timed": False}))
        db.commit()
        req = SimpleNamespace(headers={"host": "skill.example", "x-forwarded-proto": "https"},
                              url=SimpleNamespace(scheme="http", netloc="x"))
        html = share_certificate("Sh4reCode", req, db).body.decode()
        assert 'og:image" content="https://skill.example/api/certificates/Sh4reCode/image.png"' in html
        assert "Ada &lt;Lovelace&gt;" in html and "<Lovelace>" not in html          # escaped
        assert 'url=https://skill.example/certificate/Sh4reCode' in html
        assert certificate_image("Sh4reCode", db).media_type == "image/png"
        with pytest.raises(HTTPException):
            share_certificate("nope", req, db)


def test_imported_results_open_lessons_but_never_earn_a_certificate(db, user):
    """A "Download my data" file is plain JSON: someone could write "passed" into it. Imported results unlock the
    exam, but the certificate needs the module tests and projects passed here — and exams are never imported."""
    from app.attempts import EXAM_SLUG
    from app.data_import import import_data
    topic = registry.topic("spreadsheets")
    forged = {"profile": {}, "quiz_attempts": [
        {"topic_slug": topic.slug, "module_slug": m.slug, "section_slug": s.slug, "score": 10, "total": 10,
         "answers": {}, "created_at": f"2026-01-0{1 + i % 9}T00:00:00+00:00", "imported": False}
        for i, m in enumerate(topic.modules) for s in m.sections] + [
        {"topic_slug": topic.slug, "module_slug": m.slug, "section_slug": TEST_SLUG, "score": 15, "total": 15,
         "answers": {}, "created_at": "2026-02-01T00:00:00+00:00"} for m in topic.modules] + [
        {"topic_slug": topic.slug, "module_slug": EXAM_SLUG, "section_slug": EXAM_SLUG, "score": 30, "total": 30,
         "answers": {}, "created_at": "2026-03-01T00:00:00+00:00"}]}
    report = import_data(db, user, forged)["tables"]["quiz_attempts"]
    assert report["skipped"] >= 1                                          # the forged exam isn't taken
    assert db.query(QuizAttempt).filter_by(user_id=user.id, module_slug=EXAM_SLUG).count() == 0
    assert db.query(QuizAttempt).filter_by(user_id=user.id, imported=False).count() == 0   # all marked imported
    assert topic_progress(db, user, topic)["exam"]["unlocked"]             # they still open the exam

    out = get_exam(topic.slug, db, user)                                   # passing the real exam here …
    r = submit_exam(topic.slug, QuizSubmission(answers=key(out["attempt"], topic.slug), attempt=out["attempt"]), db, user)
    assert r["passed"] and r["certificate"] is None                        # … isn't enough on imported results
    with pytest.raises(HTTPException) as e:
        claim_certificate(topic.slug, db, user)
    assert e.value.status_code == 403 and "Import a data file" in e.value.detail

    _clear_topic(db, user, topic.slug)                                     # the same results earned here
    assert claim_certificate(topic.slug, db, user)["exam_score"] == 30
