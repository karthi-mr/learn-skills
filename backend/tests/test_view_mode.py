"""Per-topic view mode: every lesson readable, quizzes/tests/projects/exam blocked, progress untouched."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.models import User
from app.progress import topic_progress
from app.routers.learn import (
    QuizSubmission,
    ViewModeToggle,
    get_exam,
    get_module,
    get_module_test,
    get_quiz,
    get_section,
    set_view_mode,
    submit_module_test,
    submit_quiz,
)
from app.routers.projects import get_project, skip_project


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="viewer@example.com", name="Viewer", password_hash="x")
    db.add(u); db.commit(); return u


def _blocked(fn, *args):
    with pytest.raises(HTTPException) as e:
        fn(*args)
    assert e.value.status_code == 403 and "View mode" in e.value.detail


def test_view_mode_opens_lessons_and_blocks_assessments(db, user):
    topic = registry.topic("python")
    first, last = topic.modules[0], topic.modules[-1]
    locked_section = last.sections[-1]

    with pytest.raises(HTTPException) as e:                       # normally the last module is locked
        get_section("python", last.slug, locked_section.slug, db, user)
    assert e.value.status_code == 403
    quiz_before = get_quiz("python", first.slug, first.sections[0].slug, db, user)   # and the first quiz is open

    assert set_view_mode("python", ViewModeToggle(enabled=True), db, user)["view_mode"]
    assert topic_progress(db, user, topic)["view_mode"]
    page = get_section("python", last.slug, locked_section.slug, db, user)
    assert page["view_mode"] and page["section"]["content"]
    assert get_module("python", last.slug, db, user)["view_mode"]
    assert get_project("python", last.slug, db, user)["title"]  # the brief stays readable

    _blocked(get_quiz, "python", first.slug, first.sections[0].slug, db, user)
    _blocked(submit_quiz, "python", first.slug, first.sections[0].slug,
             QuizSubmission(answers=[0] * 10, attempt=quiz_before["attempt"]), db, user)
    _blocked(skip_project, "python", first.slug, db, user)
    _blocked(get_exam, "python", db, user)

    # other topics are unaffected
    assert not topic_progress(db, user, registry.topic("sql-postgres"))["view_mode"]

    set_view_mode("python", ViewModeToggle(enabled=False), db, user)
    assert get_quiz("python", first.slug, first.sections[0].slug, db, user)["questions"]
    with pytest.raises(HTTPException):                            # locked again once view mode is off
        get_section("python", last.slug, locked_section.slug, db, user)


def test_view_mode_blocks_module_tests(db, user):
    topic = registry.topic("aws-cloud")
    set_view_mode("aws-cloud", ViewModeToggle(enabled=True), db, user)
    m = topic.modules[0]
    _blocked(get_module_test, "aws-cloud", m.slug, db, user)
    _blocked(submit_module_test, "aws-cloud", m.slug, QuizSubmission(answers=[0] * 15), db, user)
    set_view_mode("aws-cloud", ViewModeToggle(enabled=True), db, user)   # idempotent
    assert topic_progress(db, user, topic)["view_mode"]
