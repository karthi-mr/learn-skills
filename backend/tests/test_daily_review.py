"""Daily review question for the dashboard."""
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.models import QuizAttempt, User
from app.routers.learn import ReviewAnswer, answer_daily_review
from app.review import daily_question

NOW = datetime(2026, 3, 18, 15, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="review@example.com", name="Rev", password_hash="x")
    db.add(u); db.commit(); return u


def test_starter_question_when_nothing_passed(db, user):
    q = daily_question(db, user, now=NOW)
    assert q["source"] == "starter" and "answer" not in q
    topic = registry.topic(q["ref"]["topic"])
    assert q["ref"]["module"] == topic.modules[0].slug and q["ref"]["section"] == topic.modules[0].sections[0].slug


def test_same_question_all_day_and_another_on_request(db, user):
    a = daily_question(db, user, now=NOW)
    assert daily_question(db, user, now=NOW.replace(hour=20)) == a
    assert daily_question(db, user, n=1, now=NOW)["ref"] != a["ref"]


def test_questions_come_from_passed_sections(db, user):
    m = registry.topic("python").modules[0]
    s = m.sections[0]
    db.add(QuizAttempt(user_id=user.id, topic_slug="python", module_slug=m.slug, section_slug=s.slug, score=8, total=10, answers={}))
    db.add(QuizAttempt(user_id=user.id, topic_slug="python", module_slug=m.slug, section_slug=m.sections[1].slug, score=3, total=10, answers={}))
    db.commit()
    for n in range(12):
        q = daily_question(db, user, n=n, now=NOW)
        assert q["source"] == "passed" and q["pool_size"] == len(s.quiz)
        assert (q["ref"]["topic"], q["ref"]["section"]) == ("python", s.slug)


def test_check_answer(db, user):
    q = daily_question(db, user, now=NOW)
    ref = q["ref"]
    section = next(x for x in registry.topic(ref["topic"]).module(ref["module"]).sections if x.slug == ref["section"])
    right = section.quiz[ref["index"]].answer
    ok = answer_daily_review(ReviewAnswer(**ref, choice=right), db, user)
    assert ok["correct"] and ok["answer"] == right
    bad = answer_daily_review(ReviewAnswer(**ref, choice=(right + 1) % 4), db, user)
    assert not bad["correct"] and bad["explain"] is not None


def test_locked_sections_cannot_be_checked(db, user):
    m = registry.topic("python").modules[2]          # locked for a new learner
    with pytest.raises(HTTPException) as e:
        answer_daily_review(ReviewAnswer(topic="python", module=m.slug, section=m.sections[0].slug, index=0, choice=0), db, user)
    assert e.value.status_code == 404
