"""Retakes are fresh: shuffled order and options, a module-test bank, and signed attempts graded server-side."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.attempts import TEST_OWN, TEST_SLUG
from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.insights import insights
from app.models import QuizAttempt, User
from app.routers.learn import QuizSubmission, get_module_test, get_quiz, submit_module_test, submit_quiz
from quizkit import key, refs, wrong


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _user(db, email="fresh@example.com"):
    u = User(email=email, name="Fresh", password_hash="x")
    db.add(u); db.commit(); return u


def test_section_quiz_is_shuffled_per_attempt_and_graded_by_token(db):
    u = _user(db)
    topic = registry.topic("python"); m = topic.modules[0]; s = m.sections[0]
    a, b = get_quiz("python", m.slug, s.slug, db, u), get_quiz("python", m.slug, s.slug, db, u)
    ra, rb = refs(a["attempt"]), refs(b["attempt"])
    assert sorted(r.index for r in ra) == list(range(len(s.quiz)))           # every question exactly once
    assert [(r.index, r.perm) for r in ra] != [(r.index, r.perm) for r in rb]  # a different paper each time
    assert all("answer" not in q for q in a["questions"])
    # options are shown in the token's order
    for q, r in zip(a["questions"], ra):
        assert q["options"] == [s.quiz[r.index].options[j] for j in r.perm]

    res = submit_quiz("python", m.slug, s.slug, QuizSubmission(answers=key(a["attempt"], "python"), attempt=a["attempt"]), db, u)
    assert res["score"] == len(s.quiz) and res["passed"]
    # the stored answers are in AUTHORED order, so Insights' missed-question stats keep working
    stored = db.query(QuizAttempt).one().answers["answers"]
    assert stored == [q.answer for q in s.quiz]

    res = submit_quiz("python", m.slug, s.slug, QuizSubmission(answers=wrong(key(b["attempt"], "python")), attempt=b["attempt"]), db, u)
    assert res["score"] == 0
    missed = insights(db, u)["most_missed"]
    assert missed and all(x["wrong"] == 1 for x in missed)


def test_attempt_tokens_cannot_be_reused_elsewhere(db):
    u, other = _user(db), _user(db, "other@example.com")
    topic = registry.topic("python"); m = topic.modules[0]
    a = get_quiz("python", m.slug, m.sections[0].slug, db, u)
    with pytest.raises(HTTPException) as e:                                  # another learner
        submit_quiz("python", m.slug, m.sections[0].slug, QuizSubmission(answers=[None] * 10, attempt=a["attempt"]), db, other)
    assert e.value.status_code == 400
    with pytest.raises(HTTPException) as e:                                  # tampered token
        submit_quiz("python", m.slug, m.sections[0].slug, QuizSubmission(answers=[None] * 10, attempt=a["attempt"][:-3] + "abc"), db, u)
    assert e.value.status_code == 409


def test_module_test_draws_from_a_bank(db):
    u = _user(db)
    topic = registry.topic("docker-kubernetes"); m = topic.modules[0]
    for s in m.sections:
        db.add(QuizAttempt(user_id=u.id, topic_slug=topic.slug, module_slug=m.slug, section_slug=s.slug, score=10, total=10, answers={}))
    db.commit()
    papers = [refs(get_module_test(topic.slug, m.slug, db, u)["attempt"]) for _ in range(6)]
    for p in papers:
        own = [r for r in p if r.src == TEST_SLUG]
        assert len(p) == 15 and len(own) == TEST_OWN and len({(r.src, r.index) for r in p}) == 15
        assert len({r.src for r in p if r.src != TEST_SLUG}) >= 3          # lesson questions spread across sections
    assert len({frozenset((r.src, r.index) for r in p) for p in papers}) > 1

    out = get_module_test(topic.slug, m.slug, db, u)
    assert all(q["source"] for q in out["questions"])
    r = submit_module_test(topic.slug, m.slug, QuizSubmission(answers=key(out["attempt"], topic.slug), attempt=out["attempt"]), db, u)
    assert r["score"] == 15 and r["passed"] and r["module_completed"]
