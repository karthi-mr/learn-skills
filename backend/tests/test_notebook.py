"""Bookmarks, lesson notes and the glossary."""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.glossary import glossary
from app.models import LessonNote, User
from app.routers.study import NoteIn, get_glossary, get_note, my_notebook, save_note


@pytest.fixture()
def db():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture()
def user(db):
    u = User(email="notes@example.com", name="Notes", password_hash="x")
    db.add(u); db.commit(); return u


def _ref(topic="python", m=0, s=0):
    module = registry.topic(topic).modules[m]
    return topic, module.slug, module.sections[s].slug


def test_bookmark_and_note_round_trip(db, user):
    t, m, s = _ref()
    assert get_note(t, m, s, db, user) == {"bookmarked": False, "note": "", "updated_at": None}
    out = save_note(t, m, s, NoteIn(bookmarked=True), db, user)
    assert out["bookmarked"] and out["note"] == ""
    out = save_note(t, m, s, NoteIn(note="Remember: f-strings!"), db, user)
    assert out["bookmarked"] and out["note"] == "Remember: f-strings!"          # partial update keeps the bookmark
    t2, m2, s2 = _ref("docker-kubernetes", 1, 2)
    save_note(t2, m2, s2, NoteIn(note="multi-stage = small images"), db, user)
    items = my_notebook(db, user)["items"]
    assert [i["section"]["slug"] for i in items] == [s2, s]                    # newest first
    assert items[0]["topic"]["title"] == "Docker & Kubernetes" and items[0]["module"]["index"] == 2


def test_clearing_both_deletes_the_row(db, user):
    t, m, s = _ref()
    save_note(t, m, s, NoteIn(bookmarked=True, note="x"), db, user)
    save_note(t, m, s, NoteIn(bookmarked=False, note="  "), db, user)
    assert db.query(LessonNote).count() == 0
    assert my_notebook(db, user)["items"] == []


def test_notes_are_private_per_user(db, user):
    other = User(email="other@example.com", name="O", password_hash="x"); db.add(other); db.commit()
    t, m, s = _ref()
    save_note(t, m, s, NoteIn(note="mine"), db, user)
    assert get_note(t, m, s, db, other)["note"] == ""
    assert my_notebook(db, other)["items"] == []


def test_unknown_section_404(db, user):
    with pytest.raises(HTTPException) as e:
        save_note("python", registry.topic("python").modules[0].slug, "nope", NoteIn(bookmarked=True), db, user)
    assert e.value.status_code == 404


def test_glossary_entries(user):
    registry.load(get_settings().content_dir)
    entries = get_glossary(user)["entries"]
    assert len(entries) > 200
    terms = {(e["term"].lower(), e["topic"]["slug"]) for e in entries}
    for expected in [("container", "docker-kubernetes"), ("bgp", "networking-security"), ("cia triad", "networking-security"), ("pod", "docker-kubernetes")]:
        assert expected in terms, expected
    e = next(x for x in entries if x["term"] == "Pod")
    assert e["definition"].startswith("A **Pod**") and e["module"]["index"] == 4 and e["section"]["slug"]
    assert glossary() is glossary()                       # cached per content load
    assert all(len(x["term"]) <= 60 for x in entries)
