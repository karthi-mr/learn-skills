"""Pomodoro focus sessions: recording, local-day stats, streaks, topic totals and achievements."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.focus import record, stats
from app.insights import summary
from app.models import FocusSession, User


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


@pytest.fixture()
def user(db):
    u = User(email="focus@example.com", name="Focus", password_hash="x")
    db.add(u); db.commit(); return u


def _add(db, user, when, minutes=25, topic=None):
    db.add(FocusSession(user_id=user.id, started_at=when, minutes=minutes, topic_slug=topic, label=""))
    db.commit()


def test_record_keeps_only_real_lessons_and_clamps(db, user):
    t = registry.topic("python")
    m = t.modules[0]
    row = record(db, user, 25, None, "python", m.slug, m.sections[0].slug, "  chapter 1  ")
    assert (row.topic_slug, row.module_slug, row.section_slug, row.label) == ("python", m.slug, m.sections[0].slug, "chapter 1")
    row = record(db, user, 999, None, "no-such-topic", "x", "y")
    assert row.minutes == 180 and row.topic_slug is None
    future = datetime.now(timezone.utc) + timedelta(days=3)
    started = record(db, user, 25, future).started_at
    assert started.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc)   # SQLite returns naive datetimes


def test_stats_today_week_streak_and_topics(db, user):
    now = datetime(2026, 3, 18, 12, 0, tzinfo=timezone.utc)
    for days_ago, n in [(0, 3), (1, 2), (2, 1), (5, 4)]:
        for i in range(n):
            _add(db, user, now - timedelta(days=days_ago, minutes=30 * (i + 1)), topic="python" if days_ago == 0 else "sql-postgres")
    out = stats(db, user, 0, now=now)
    assert out["today"] == {"sessions": 3, "minutes": 75}
    assert [w["sessions"] for w in out["week"]] == [0, 4, 0, 0, 1, 2, 3]
    assert out["streak"] == 3 and out["total"]["sessions"] == 10
    assert out["top_topics"][0]["slug"] == "sql-postgres" and out["top_topics"][0]["minutes"] == 175
    assert len(out["recent"]) == 5


def test_local_day_uses_timezone_offset(db, user):
    _add(db, user, datetime(2026, 3, 18, 20, 0, tzinfo=timezone.utc))      # 01:30 on the 19th in India (+5:30)
    now = datetime(2026, 3, 18, 21, 0, tzinfo=timezone.utc)
    assert stats(db, user, 0, now=now)["today"]["sessions"] == 1
    assert stats(db, user, 330, now=now)["today"]["sessions"] == 1
    assert stats(db, user, 330, now=now)["date"] == "2026-03-19"


def test_focus_achievements(db, user):
    ids = lambda: {a["id"] for a in summary(db, user)["achievements"] if a["achieved"]}
    assert "focus-1" not in ids()
    _add(db, user, datetime(2026, 3, 1, tzinfo=timezone.utc))
    assert "focus-1" in ids() and "focus-25" not in ids()
    for i in range(24):
        _add(db, user, datetime(2026, 3, 2, tzinfo=timezone.utc) + timedelta(hours=i))
    assert "focus-25" in ids()
