"""Study planner: work left in curriculum order, the day-by-day schedule, pace status and plan validation."""
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import planner
from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.models import QuizAttempt, StudyPlan, User
from tests.test_account import client  # noqa: F401  (the fixture)

D0 = date(2026, 3, 2)          # a Monday
EVERY_DAY = list(range(7))


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


@pytest.fixture()
def user(db):
    u = User(email="planner@example.com", name="Planner", password_hash="x")
    db.add(u); db.commit(); return u


@pytest.fixture()
def topic():
    return registry.topic("python")


def _pass_lessons(db, user, topic, n, day):
    """Pass the first n lesson quizzes, on `day` (noon UTC)."""
    lessons = [(m, s) for m in topic.modules for s in m.sections][:n]
    for m, s in lessons:
        db.add(QuizAttempt(user_id=user.id, topic_slug=topic.slug, module_slug=m.slug, section_slug=s.slug,
                           score=len(s.quiz), total=len(s.quiz), answers={},
                           created_at=datetime(day.year, day.month, day.day, 12, tzinfo=UTC)))
    db.commit()


def _plan(db, user):
    return db.query(StudyPlan).filter_by(user_id=user.id).one()


def test_study_dates_and_days():
    assert planner.parse_days("531") == [1, 3, 5] and planner.parse_days([7, -1, 2, 2]) == [2]
    weekdays = planner.study_dates(D0, D0 + timedelta(days=13), [0, 1, 2, 3, 4])
    assert len(weekdays) == 10 and all(d.weekday() < 5 for d in weekdays)
    assert planner.study_dates(D0, D0 - timedelta(days=1), EVERY_DAY) == []


def test_work_items_follow_the_curriculum(db, user, topic):
    items = planner.work_items(db, user, topic)
    lessons = sum(len(m.sections) for m in topic.modules)
    assert len(items) == lessons + len(topic.modules) + 1 and items[-1].kind == "exam"
    assert items[0].kind == "lesson" and items[0].unlocked and not items[1].unlocked
    assert items[0].minutes == topic.modules[0].sections[0].minutes + planner.QUIZ_MINUTES
    assert all(i.done_on is None for i in items)


def test_preview_spreads_all_work_over_the_study_days(db, user, topic):
    out = planner.preview(db, user, topic, D0 + timedelta(days=9), EVERY_DAY, today=D0)     # 10 study days
    days = out["schedule"]
    assert len(days) == 10 and days[0]["today"] and out["status"] == "on_track"
    keys = [i["key"] for d in days for i in d["items"]]
    assert keys == [i.key for i in planner.work_items(db, user, topic)]                   # every step once, in order
    assert sum(d["minutes"] for d in days) == out["remaining"]["minutes"]
    assert all(d["items"] for d in days)
    assert out["minutes_per_day"] == -(-out["remaining"]["minutes"] // 10)


def test_today_share_is_fixed_at_the_start_of_the_day(db, user, topic):
    planner.save(db, user, topic, D0 + timedelta(days=29), EVERY_DAY, today=D0)
    before = planner.plan_out(db, user, _plan(db, user), today=D0 + timedelta(days=1))
    planned_today = [i["key"] for i in before["today"]["items"]]
    _pass_lessons(db, user, topic, 1, D0 + timedelta(days=1))
    after = planner.plan_out(db, user, _plan(db, user), today=D0 + timedelta(days=1))
    assert [i["key"] for i in after["today"]["items"]] == planned_today       # the done lesson stays in today's list
    assert after["today"]["items"][0]["done"] and after["today"]["done_minutes"] > 0
    assert after["remaining"]["items"] == before["remaining"]["items"] - 1


def test_status_on_track_behind_ahead_overdue_completed(db, user, topic):
    target = D0 + timedelta(days=19)
    created = planner.save(db, user, topic, target, EVERY_DAY, today=D0)
    assert created["status"] == "on_track" and created["percent"] == 0
    plan = _plan(db, user)
    assert planner.plan_out(db, user, plan, today=D0 + timedelta(days=5))["status"] == "behind"
    lessons = sum(len(m.sections) for m in topic.modules)
    _pass_lessons(db, user, topic, lessons // 2, D0 + timedelta(days=1))
    ahead = planner.plan_out(db, user, plan, today=D0 + timedelta(days=2))
    assert ahead["status"] == "ahead" and ahead["days_diff"] > 0 and ahead["percent"] > 20
    assert planner.plan_out(db, user, plan, today=target + timedelta(days=1))["status"] == "overdue"
    done = planner.build(topic, [], D0, target, EVERY_DAY, D0 + timedelta(days=3), 100, 5)
    assert done["status"] == "completed" and done["schedule"] == []


def test_non_study_days_get_no_work(db, user, topic):
    out = planner.preview(db, user, topic, D0 + timedelta(days=13), [5, 6], today=D0)      # weekends only
    assert not out["today_is_study_day"] and out["today"] is None
    assert [date.fromisoformat(d["date"]).weekday() for d in out["schedule"]] == [5, 6, 5, 6]


def test_validation_and_limits(db, user, topic):
    with pytest.raises(planner.PlanError):
        planner.preview(db, user, topic, D0 - timedelta(days=1), EVERY_DAY, today=D0)
    with pytest.raises(planner.PlanError):
        planner.save(db, user, topic, D0 + timedelta(days=3), [], today=D0)
    with pytest.raises(planner.PlanError):
        planner.save(db, user, topic, D0 + timedelta(days=800), EVERY_DAY, today=D0)
    planner.save(db, user, topic, D0 + timedelta(days=3), [0], today=D0)
    planner.save(db, user, topic, D0 + timedelta(days=30), [0, 2], today=D0)                # replaces, not duplicates
    assert db.query(StudyPlan).count() == 1 and _plan(db, user).study_days == "02"
    for t in list(registry.topics.values()):
        if db.query(StudyPlan).count() < planner.MAX_PLANS:
            planner.save(db, user, t, D0 + timedelta(days=30), EVERY_DAY, today=D0)
    extra = next((t for t in registry.topics.values() if not db.query(StudyPlan).filter_by(topic_slug=t.slug).count()), None)
    if extra:
        with pytest.raises(planner.PlanError):
            planner.save(db, user, extra, D0 + timedelta(days=30), EVERY_DAY, today=D0)
    assert len(planner.list_plans(db, user, today=D0)) == db.query(StudyPlan).count()
    assert planner.delete(db, user, "python") and not planner.delete(db, user, "python")


def test_time_estimate_shows_total_and_what_is_left(db, user, topic):
    from app.progress import topic_progress

    fresh = planner.time_estimate(topic, topic_progress(db, user, topic))
    total = planner.course_minutes(topic)
    assert fresh["total_minutes"] == total == sum(i.minutes for i in planner.work_items(db, user, topic))
    assert fresh["remaining_minutes"] == total and fresh["done_minutes"] == 0 and fresh["percent"] == 0
    first = topic.modules[0]
    assert fresh["modules"][0] == {"slug": first.slug, "total_minutes": planner.module_minutes(first),
                                   "remaining_minutes": planner.module_minutes(first)}

    _pass_lessons(db, user, topic, 2, D0)                    # in the middle of module 1
    mid = planner.time_estimate(topic, topic_progress(db, user, topic))
    done = sum(s.minutes + planner.QUIZ_MINUTES for s in first.sections[:2])
    assert mid["done_minutes"] == done and mid["remaining_minutes"] == total - done
    assert mid["modules"][0]["remaining_minutes"] == planner.module_minutes(first) - done
    assert mid["modules"][1]["remaining_minutes"] == mid["modules"][1]["total_minutes"]


def test_the_course_page_and_catalogue_carry_the_estimate(client):  # noqa: F811  (the fixture)
    # The shared client uses an in-memory database, so this runs without Postgres (as in CI).
    catalogue = client.get("/api/catalog").json()
    python = next(c for c in catalogue if c["slug"] == "python")
    assert python["total_minutes"] == planner.course_minutes(registry.topic("python"))
