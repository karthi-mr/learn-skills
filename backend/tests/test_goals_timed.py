"""Weekly goals, goal streaks, streak-at-risk, new achievements and the timed final exam."""
from datetime import UTC, datetime, timedelta

import pytest
from quizkit import key
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import attempts
from app.attempts import TEST_SLUG
from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.insights import insights, summary
from app.models import QuizAttempt, User
from app.routers.learn import QuizSubmission, get_exam, submit_exam
from app.routers.study import GoalsIn, set_goals

NOW = datetime(2026, 11, 26, 15, 0, tzinfo=UTC)          # a Thursday


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="goals@example.com", name="Goal Getter", password_hash="x")
    db.add(u); db.commit(); return u


def _lessons():
    for t in registry.topics.values():
        for m in t.modules:
            for s in m.sections:
                yield t.slug, m.slug, s.slug


def _pass(db, u, n, when, start=0):
    for t, m, s in list(_lessons())[start:start + n]:
        db.add(QuizAttempt(user_id=u.id, topic_slug=t, module_slug=m, section_slug=s, score=9, total=10, answers={}, created_at=when))
    db.commit()
    return start + n


def test_weekly_goal_history_and_goal_streak(db, user):
    set_goals(GoalsIn(weekly_goal=2, daily_goal=4), db, user)
    assert (user.weekly_goal, user.daily_goal) == (2, 4)
    i = 0
    for weeks_ago in (4, 3, 2, 1):                                # four weeks in a row with 2 lessons each
        i = _pass(db, user, 2, NOW - timedelta(weeks=weeks_ago), i)
    i = _pass(db, user, 1, NOW - timedelta(days=1), i)             # this week: 1 of 2 so far
    g = insights(db, user, now=NOW)["goals"]
    assert g["weekly_goal"] == 2 and g["week"]["lessons"] == 1 and not g["week"]["met"]
    assert g["goal_streak"] == 4 and g["best_goal_streak"] == 4  # this week isn't over: the streak still counts
    assert [h["met"] for h in g["history"]][-5:] == [True, True, True, True, False]
    assert g["streak_at_risk"] and g["today"] == 0                # studied yesterday, not yet today
    # a failed quiz or a re-pass of the same lesson doesn't count as a new lesson
    t, m, s = list(_lessons())[0]
    db.add(QuizAttempt(user_id=user.id, topic_slug=t, module_slug=m, section_slug=s, score=10, total=10, answers={}, created_at=NOW))
    db.commit()
    g = insights(db, user, now=NOW)["goals"]
    assert g["week"]["lessons"] == 1 and not g["streak_at_risk"]
    got = {a["id"] for a in summary(db, user, now=NOW)["achievements"] if a["achieved"]}
    assert "goal-4" in got


def test_goal_bounds(db, user):
    with pytest.raises(Exception):
        GoalsIn(weekly_goal=0)
    with pytest.raises(Exception):
        GoalsIn(daily_goal=99)


def _clear(db, u, slug):
    topic = registry.topic(slug)
    for m in topic.modules:
        for s in m.sections:
            db.add(QuizAttempt(user_id=u.id, topic_slug=slug, module_slug=m.slug, section_slug=s.slug, score=10, total=10, answers={}))
        db.add(QuizAttempt(user_id=u.id, topic_slug=slug, module_slug=m.slug, section_slug=TEST_SLUG, score=15, total=15, answers={}))
    db.commit()
    return topic


class _Later(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime.now(tz) + timedelta(hours=1)


def test_timed_exam_and_certificate(db, user, monkeypatch):
    topic = _clear(db, user, "docker-kubernetes")
    untimed = get_exam(topic.slug, db, user)
    assert "time_limit" not in untimed
    r = submit_exam(topic.slug, QuizSubmission(answers=key(untimed["attempt"], topic.slug), attempt=untimed["attempt"]), db, user)
    assert r["passed"] and not r["timed"] and r["certificate"]["timed"] is False

    # timed, but submitted an hour later → graded, yet counted as untimed
    late = get_exam(topic.slug, db, user, timed=True)
    assert late["time_limit"] == 30 * 90
    with monkeypatch.context() as mp:
        mp.setattr(attempts, "datetime", _Later)
        r = submit_exam(topic.slug, QuizSubmission(answers=key(late["attempt"], topic.slug), attempt=late["attempt"]), db, user)
    assert r["passed"] and r["late"] and not r["timed"] and r["certificate"]["timed"] is False

    # timed and on time → the certificate now says so
    t = get_exam(topic.slug, db, user, timed=True)
    r = submit_exam(topic.slug, QuizSubmission(answers=key(t["attempt"], topic.slug), attempt=t["attempt"]), db, user)
    assert r["timed"] and not r["late"] and r["seconds"] < 60 and r["certificate"]["timed"] is True
    got = {a["id"] for a in summary(db, user)["achievements"] if a["achieved"]}
    assert {"exam-passed", "timed-exam", "certified"} <= got
