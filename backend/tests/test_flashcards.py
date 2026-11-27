"""Spaced-repetition flashcards: cards unlock with passed lessons and follow Leitner spacing."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.flashcards import INTERVALS, NEW_PER_DAY, all_cards, grade, session
from app.models import FlashcardReview, QuizAttempt, User

NOW = datetime(2026, 3, 18, 15, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


@pytest.fixture()
def user(db):
    u = User(email="cards@example.com", name="Cards", password_hash="x")
    db.add(u); db.commit(); return u


def _pass_module(db, user, topic_slug="math-ai-dsa", module_index=0):
    m = registry.topic(topic_slug).modules[module_index]
    for s in m.sections:
        db.add(QuizAttempt(user_id=user.id, topic_slug=topic_slug, module_slug=m.slug, section_slug=s.slug,
                           score=9, total=10, answers={}))
    db.commit()
    return m


def test_cards_are_parsed_from_lessons():
    registry.load(get_settings().content_dir)
    cards, by_id = all_cards()
    assert len(cards) > 500 and len(by_id) == len(cards)          # ids are unique
    assert all(c.front and c.back for c in cards)


def test_nothing_until_a_lesson_is_passed(db, user):
    out = session(db, user, now=NOW)
    assert out["cards"] == [] and out["counts"]["eligible"] == 0
    any_card = all_cards()[0][0]
    assert grade(db, user, any_card.id, "good", now=NOW) is None      # locked lesson → can't be graded


def test_new_cards_are_capped_per_day(db, user):
    _pass_module(db, user)
    out = session(db, user, now=NOW)
    assert out["counts"]["eligible"] > NEW_PER_DAY
    assert len(out["cards"]) == NEW_PER_DAY and all(c["new"] for c in out["cards"])
    for c in out["cards"][:4]:
        grade(db, user, c["id"], "good", now=NOW)
    assert len(session(db, user, now=NOW)["cards"]) == NEW_PER_DAY - 4    # 4 of today's new allowance used


def test_leitner_spacing(db, user):
    _pass_module(db, user)
    cid = session(db, user, now=NOW)["cards"][0]["id"]
    r = grade(db, user, cid, "good", now=NOW)
    assert r["box"] == 1 and r["interval"] == INTERVALS[0]
    assert cid not in [c["id"] for c in session(db, user, now=NOW)["cards"]]          # not due again today
    tomorrow = NOW + timedelta(days=1)
    assert session(db, user, now=tomorrow)["cards"][0]["id"] == cid                 # due reviews come first
    r = grade(db, user, cid, "easy", now=tomorrow)
    assert r["box"] == 3 and r["interval"] == INTERVALS[2]
    r = grade(db, user, cid, "again", now=tomorrow)
    assert r["box"] == 1 and r["interval"] == 1
    row = db.query(FlashcardReview).filter_by(card_id=cid).one()
    assert row.reviews == 3 and row.lapses == 1


def test_bad_grade_or_unknown_card(db, user):
    _pass_module(db, user)
    cid = session(db, user, now=NOW)["cards"][0]["id"]
    assert grade(db, user, cid, "maybe", now=NOW) is None
    assert grade(db, user, "0" * 16, "good", now=NOW) is None
