"""Course enrollment: a topic's lessons, quizzes, tests, projects and exam open only after enrolling."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.content.loader import registry
from app.db import Base
from app.models import User
from app.routers import learn
from app.routers.learn import enroll, get_module, get_quiz, get_section, get_topic, leave_course, list_topics

pytestmark = pytest.mark.enrollment

if not registry.topics:
    from app.config import get_settings
    registry.load(get_settings().content_dir)


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


@pytest.fixture
def user(db):
    u = User(email="enrol@example.com", name="Enrol Test", password_hash="x")
    db.add(u)
    db.commit()
    return u


def first_lesson(slug="python"):
    topic = registry.topics[slug]
    return slug, topic.modules[0].slug, topic.modules[0].sections[0].slug


def test_lessons_and_quizzes_need_an_enrollment(db, user):
    t, m, s = first_lesson()
    for call in (lambda: get_section(t, m, s, db, user), lambda: get_quiz(t, m, s, db, user),
                 lambda: learn._block_if_viewing(db, user, t)):
        with pytest.raises(HTTPException) as err:
            call()
        assert err.value.status_code == 403 and "Enroll in Python" in err.value.detail
    # the course page and outline stay open
    assert get_topic(t, db, user)["enrolled"] is False
    assert get_module(t, m, db, user)["enrolled"] is False


def test_enroll_opens_the_course_and_leaving_keeps_progress(db, user):
    t, m, s = first_lesson()
    out = enroll(t, db, user)
    assert out["enrolled"] is True and out["enrolled_at"]
    assert enroll(t, db, user)["enrolled_at"] == out["enrolled_at"]          # idempotent
    assert get_section(t, m, s, db, user)["section"]["slug"] == s
    assert get_quiz(t, m, s, db, user)["questions"]
    topics = {x["slug"]: x for x in list_topics(db, user)}
    assert topics["python"]["enrolled"] and not topics["dsa"]["enrolled"]
    assert leave_course(t, db, user)["enrolled"] is False
    with pytest.raises(HTTPException):
        get_section(t, m, s, db, user)
    with pytest.raises(HTTPException):
        enroll("no-such-course", db, user)


def test_search_marks_courses_you_are_not_enrolled_in(db, user):
    from app.routers.study import search
    hits = search(db, user, q="variables", topic="python", limit=5)["results"]
    assert hits and all(h["enrolled"] is False and h["unlocked"] is False for h in hits)
    enroll("python", db, user)
    hits = search(db, user, q="variables", topic="python", limit=5)["results"]
    assert all(h["enrolled"] is True for h in hits)


def test_planning_a_course_enrolls_you(db, user):
    from datetime import date, timedelta

    from app.routers.study import PlanIn, save_plan
    assert get_topic("dsa", db, user)["enrolled"] is False
    save_plan("dsa", PlanIn(target_date=date.today() + timedelta(days=60), study_days=[0, 1, 2, 3, 4]), db, user)
    assert get_topic("dsa", db, user)["enrolled"] is True


def test_flashcards_and_review_use_enrolled_courses_only(db, user):
    from app import flashcards
    from app.models import QuizAttempt
    t, m, s = first_lesson()
    db.add(QuizAttempt(user_id=user.id, topic_slug=t, module_slug=m, section_slug=s, score=10, total=10, answers={}))
    db.commit()
    assert flashcards._passed_sections(db, user) == set()               # passed, but not enrolled
    enroll(t, db, user)
    assert (t, m, s) in flashcards._passed_sections(db, user)


def test_search_hides_the_text_of_paid_lessons_until_the_course_is_unlocked(db, user, monkeypatch):
    """Snippets would let someone piece a paid course together search by search; module 1 is a free preview."""
    monkeypatch.setattr("app.pricing.paid_courses", lambda db: True)      # an admin turned prices on
    from app import pricing
    from app.routers.study import search
    topic = registry.topic("python")
    hits = search(db, user, q="decorator", topic="python", limit=40)["results"]
    paid = [h for h in hits if h["module"]["slug"] != topic.modules[0].slug]
    assert paid and all(h["paywalled"] and h["snippet"] == "" for h in paid)
    assert all(h["section"]["title"] for h in paid)                    # still found, by title
    free = search(db, user, q="variables", topic="python", limit=40)["results"]
    assert any(not h["paywalled"] and h["snippet"] for h in free if h["module"]["slug"] == topic.modules[0].slug)
    pricing.grant(db, user.id, "python", "coupon")
    db.commit()
    hits = search(db, user, q="decorator", topic="python", limit=40)["results"]
    assert all(not h["paywalled"] and h["snippet"] for h in hits)
