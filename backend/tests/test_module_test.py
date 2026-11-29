"""Modules that end with a module test (a longer scenario quiz) instead of a project."""
import pytest
from fastapi import HTTPException
from quizkit import key
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.insights import insights, summary
from app.models import QuizAttempt, User
from app.progress import topic_progress
from app.routers.learn import QuizSubmission, get_module_test, submit_module_test
from app.routers.projects import get_project, skip_project

TOPIC = "spreadsheets"


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="sheets@example.com", name="Sheets", password_hash="x")
    db.add(u); db.commit(); return u


def _pass_quizzes(db, u, module):
    for s in module.sections:
        db.add(QuizAttempt(user_id=u.id, topic_slug=TOPIC, module_slug=module.slug, section_slug=s.slug, score=10, total=10, answers={}))
    db.commit()


@pytest.mark.parametrize("slug", ["spreadsheets", "docker-kubernetes", "networking-security", "sql-postgres", "aws-cloud", "ai-llm-engineering"])
def test_test_only_topics_have_a_test_per_module_and_no_projects(slug):
    registry.load(get_settings().content_dir)
    topic = registry.topic(slug)
    assert len(topic.modules) == 6
    for m in topic.modules:
        assert m.project is None and m.test is not None
        assert len(m.test.questions) == 15 and m.test.intro.strip()
        for s in m.sections:
            assert len(s.quiz) == 10


def test_test_locked_until_quizzes_pass(db, user):
    module = registry.topic(TOPIC).modules[0]
    with pytest.raises(HTTPException) as e:
        get_module_test(TOPIC, module.slug, db, user)
    assert e.value.status_code == 403
    with pytest.raises(HTTPException) as e:
        get_project(TOPIC, module.slug, db, user)                 # no project in this topic
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        skip_project(TOPIC, module.slug, db, user)
    assert e.value.status_code == 404


def test_pass_and_fail_the_module_test(db, user):
    topic = registry.topic(TOPIC)
    module = topic.modules[0]
    _pass_quizzes(db, user, module)
    out = get_module_test(TOPIC, module.slug, db, user)
    assert len(out["questions"]) == 15 and out["intro"] and out["pass_mark"] == 70
    assert all("answer" not in q for q in out["questions"])         # answers never leak before submitting

    right = key(out["attempt"], TOPIC)
    wrong = lambda i: (right[i] + 1) % 4

    # 10/15 = 66.7% → fail; module not complete, next module still locked
    r = submit_module_test(TOPIC, module.slug, QuizSubmission(answers=right[:10] + [wrong(i) for i in range(10, 15)], attempt=out["attempt"]), db, user)
    assert r["score"] == 10 and not r["passed"] and not r["module_completed"]
    mods = topic_progress(db, user, topic)["modules"]
    assert mods[0]["test"]["unlocked"] and not mods[0]["test"]["passed"] and not mods[1]["unlocked"]
    assert any(s["kind"] == "test" for s in insights(db, user)["next_steps"])

    # 11/15 = 73% → pass; module complete, next module unlocked
    out = get_module_test(TOPIC, module.slug, db, user)                   # a retake is a fresh draw
    right = key(out["attempt"], TOPIC)
    r = submit_module_test(TOPIC, module.slug, QuizSubmission(answers=right[:11] + [None] * 4, attempt=out["attempt"]), db, user)
    assert r["passed"] and r["module_completed"] and r["module_newly_completed"] and r["next_module"] == topic.modules[1].slug
    assert sum(1 for x in r["review"] if x["correct"]) == 11
    prog = topic_progress(db, user, topic)
    assert prog["modules"][0]["status"] == "completed" and prog["modules"][1]["unlocked"]
    assert prog["modules"][0]["test"]["best_score"] == 11 and prog["tests_total"] == 6 and prog["projects_total"] == 0

    s = summary(db, user)
    row = next(t for t in s["topics"] if t["slug"] == TOPIC)
    assert row["tests_passed"] == 1 and row["modules_completed"] == 1
    assert any(m["module"]["slug"] == module.slug and m["completed_at"] for m in s["completed_modules"])


def test_wrong_answer_count_rejected(db, user):
    module = registry.topic(TOPIC).modules[0]
    _pass_quizzes(db, user, module)
    out = get_module_test(TOPIC, module.slug, db, user)
    with pytest.raises(HTTPException) as e:
        submit_module_test(TOPIC, module.slug, QuizSubmission(answers=[0] * 3, attempt=out["attempt"]), db, user)
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:                              # no attempt token
        submit_module_test(TOPIC, module.slug, QuizSubmission(answers=[0] * 15), db, user)
    assert e.value.status_code == 422
