"""'Skip project for now': the next module unlocks once every quiz is passed and the project is deferred."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.insights import insights, summary
from app.models import ProjectSubmission, QuizAttempt, User
from app.progress import topic_progress
from app.routers.projects import skip_project

TOPIC = "python"


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="skip@example.com", name="Skip", password_hash="x")
    db.add(u); db.commit(); return u


def _pass_quizzes(db, u, module_index):
    module = registry.topic(TOPIC).modules[module_index]
    for s in module.sections:
        db.add(QuizAttempt(user_id=u.id, topic_slug=TOPIC, module_slug=module.slug, section_slug=s.slug, score=10, total=10, answers={}))
    db.commit()
    return module


def _mods(db, u):
    return topic_progress(db, u, registry.topic(TOPIC))["modules"]


def test_skip_requires_all_quizzes(db, user):
    module = registry.topic(TOPIC).modules[0]
    assert _mods(db, user)[0]["project"]["can_skip"] is False
    with pytest.raises(HTTPException) as e:
        skip_project(TOPIC, module.slug, db, user)
    assert e.value.status_code == 403


def test_skip_unlocks_next_module_and_passing_clears_it(db, user):
    module = _pass_quizzes(db, user, 0)
    mods = _mods(db, user)
    assert mods[0]["project"]["can_skip"] and not mods[1]["unlocked"]

    out = skip_project(TOPIC, module.slug, db, user)
    assert out["skipped"] and out["next_module"] == registry.topic(TOPIC).modules[1].slug
    skip_project(TOPIC, module.slug, db, user)                     # idempotent

    mods = _mods(db, user)
    assert mods[0]["status"] == "deferred" and mods[0]["cleared"] and not mods[0]["completed"]
    assert mods[0]["project"]["skipped"] and not mods[0]["project"]["can_skip"]
    assert mods[1]["unlocked"] and mods[1]["sections"][0]["unlocked"]
    assert not mods[2]["unlocked"]                                  # only one module further
    prog = topic_progress(db, user, registry.topic(TOPIC))
    assert prog["projects_deferred"] == 1 and not prog["completed"]

    steps = insights(db, user)["next_steps"]
    assert any(s["kind"] == "deferred_project" and s["module"]["slug"] == module.slug for s in steps)
    current = next(t for t in summary(db, user)["topics"] if t["slug"] == TOPIC)
    assert current["projects_deferred"] == 1

    # Doing the project later completes the module and clears the deferral.
    db.add(ProjectSubmission(user_id=user.id, topic_slug=TOPIC, module_slug=module.slug, filename="x.py", score=90, results={}))
    db.commit()
    mods = _mods(db, user)
    assert mods[0]["completed"] and mods[0]["status"] == "completed" and not mods[0]["project"]["skipped"]
    assert mods[1]["unlocked"]


def test_cannot_skip_a_passed_project(db, user):
    module = _pass_quizzes(db, user, 0)
    db.add(ProjectSubmission(user_id=user.id, topic_slug=TOPIC, module_slug=module.slug, filename="x.py", score=100, results={}))
    db.commit()
    with pytest.raises(HTTPException) as e:
        skip_project(TOPIC, module.slug, db, user)
    assert e.value.status_code == 409
