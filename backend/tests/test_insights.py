"""Insights & summary analytics against an in-memory SQLite database."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.insights import _streaks, insights, summary
from app.models import ProblemProgress, ProjectSubmission, QuizAttempt, User

NOW = datetime(2026, 3, 18, 15, 0, tzinfo=timezone.utc)      # a Wednesday


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _user(db):
    u = User(email="t@example.com", name="Tess", password_hash="x", created_at=NOW - timedelta(days=60))
    db.add(u); db.commit(); return u


def _quiz(db, u, section_index, score, days_ago, answers=None, hour=15):
    topic = registry.topic("python"); module = topic.modules[0]; section = module.sections[section_index]
    at = (NOW - timedelta(days=days_ago)).replace(hour=hour)
    db.add(QuizAttempt(user_id=u.id, topic_slug="python", module_slug=module.slug, section_slug=section.slug,
                       score=score, total=10, answers={"answers": answers or [None] * 10}, created_at=at))
    db.commit()


def test_streaks():
    d = NOW.date()
    days = {d, d - timedelta(days=1), d - timedelta(days=2), d - timedelta(days=10), d - timedelta(days=11)}
    assert _streaks(days, d) == (3, 3)
    assert _streaks({d - timedelta(days=1)}, d) == (1, 1)          # today not studied yet: streak still alive
    assert _streaks({d - timedelta(days=2)}, d) == (0, 1)
    assert _streaks(set(), d) == (0, 0)


def test_empty_user(db):
    u = _user(db)
    data = insights(db, u, 0, NOW)
    assert data["totals"]["quiz_attempts"] == 0 and data["totals"]["quiz_accuracy"] is None
    assert len(data["heatmap"]) == 84 and data["heatmap"][-1]["date"] == "2026-03-18"
    assert len(data["weekly"]) == 12 and data["weekly"][-1]["week"] == "2026-03-16"
    assert data["weak_spots"] == [] and data["next_steps"] == []
    s = summary(db, u, 0, NOW)
    assert s["overall"]["sections_passed"] == 0 and not any(a["achieved"] for a in s["achievements"])
    assert {t["status"] for t in s["topics"]} == {"not_started"}


def test_activity_accuracy_and_weak_spots(db):
    u = _user(db)
    section = registry.topic("python").modules[0].sections[0]
    right = [q.answer for q in section.quiz]
    wrong_first = [(q.answer + 1) % 4 for q in section.quiz[:1]] + right[1:]
    _quiz(db, u, 0, 4, days_ago=2, answers=[(q.answer + 1) % 4 for q in section.quiz])
    _quiz(db, u, 0, 6, days_ago=1, answers=wrong_first)
    _quiz(db, u, 0, 10, days_ago=0, answers=right)
    _quiz(db, u, 1, 3, days_ago=0)
    db.add(ProblemProgress(user_id=u.id, slug="two-sum", created_at=NOW - timedelta(days=5))); db.commit()
    data = insights(db, u, 0, NOW)
    t = data["totals"]
    assert t["quiz_attempts"] == 4 and t["quiz_accuracy"] == round(100 * 23 / 40)
    assert t["first_try_pass_rate"] == 0 and t["current_streak"] == 3 and t["longest_streak"] == 3
    assert data["heatmap"][-1]["quizzes"] == 2 and data["heatmap"][-6]["problems"] == 1
    assert data["weekly"][-1]["quiz_attempts"] == 4 and data["weekly"][-1]["avg_score"] == round(100 * 23 / 40)
    assert data["hours"][15]["activities"] == 4
    weak = {w["section"]["slug"]: w for w in data["weak_spots"]}
    assert weak[section.slug]["attempts"] == 3 and weak[section.slug]["passed"] is True
    second = registry.topic("python").modules[0].sections[1].slug
    assert weak[second]["passed"] is False and data["weak_spots"][0]["section"]["slug"] == second
    top = data["most_missed"][0]
    assert top["question"] == section.quiz[0].q and top["wrong"] == 2 and top["answered"] == 3
    assert data["next_steps"][0]["section"]["slug"] == second and data["next_steps"][0]["kind"] == "quiz"


def test_timezone_buckets(db):
    u = _user(db)
    _quiz(db, u, 0, 9, days_ago=0, hour=23)                          # 23:00 UTC = 04:30 next day in UTC+5:30
    utc = insights(db, u, 0, NOW.replace(hour=23, minute=30))
    ist = insights(db, u, 330, NOW.replace(hour=23, minute=30))
    assert utc["heatmap"][-1]["quizzes"] == 1 and ist["heatmap"][-1]["quizzes"] == 1
    assert ist["heatmap"][-1]["date"] == "2026-03-19" and ist["hours"][4]["activities"] == 1


def test_summary_and_achievements(db):
    u = _user(db)
    module = registry.topic("python").modules[0]
    for i, _ in enumerate(module.sections):
        _quiz(db, u, i, 10, days_ago=3 - min(i, 3))
    db.add(ProjectSubmission(user_id=u.id, topic_slug="python", module_slug=module.slug, filename="solution.py",
                             score=100, results={"passed": True}, created_at=NOW - timedelta(hours=1)))
    db.commit()
    s = summary(db, u, 0, NOW)
    o = s["overall"]
    assert o["modules_completed"] == 1 and o["sections_passed"] == len(module.sections) and o["projects_passed"] == 1
    assert o["learning_minutes"] == sum(sec.minutes for sec in module.sections) and o["topics_started"] == 1
    py = next(t for t in s["topics"] if t["slug"] == "python")
    assert py["status"] == "in_progress" and py["current_module"]["index"] == 2
    assert s["completed_modules"][0]["module"]["slug"] == module.slug and s["completed_modules"][0]["project_score"] == 100
    got = {a["id"] for a in s["achievements"] if a["achieved"]}
    assert {"first-quiz", "perfect-quiz", "first-project", "perfect-project", "first-module"} <= got
    assert "topic-master" not in got and "streak-7" not in got
