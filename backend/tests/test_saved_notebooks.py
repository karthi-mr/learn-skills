"""Saved Playground notebooks: create, list, open, rename/save, duplicate, delete, ownership and limits."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import saved_notebooks as nbs
from app.db import Base
from app.models import PlaygroundNotebook, User


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


def _user(db, n):
    u = User(email=f"nb{n}@example.com", name=f"NB {n}", password_hash="x")
    db.add(u); db.commit(); return u


CELLS = [{"id": "c1", "type": "code", "source": "x = 1"}, {"id": "m1", "type": "markdown", "source": "# Hi"},
         {"id": "bad", "type": "raw", "source": "dropped"}]


def test_crud_and_ownership(db):
    a, b = _user(db, 1), _user(db, 2)
    made = nbs.create(db, a, "  ", CELLS)
    assert made["title"] == "Untitled notebook" and [c["id"] for c in made["cells"]] == ["c1", "m1"]
    assert nbs.get(db, b, made["id"]) is None and nbs.update(db, b, made["id"], "x") is None and not nbs.delete(db, b, made["id"])
    nbs.update(db, a, made["id"], title="Sales", cells=[{"id": "c2", "type": "code", "source": "y"}])
    got = nbs.get(db, a, made["id"])
    assert got["title"] == "Sales" and got["cells"] == [{"id": "c2", "type": "code", "source": "y"}]
    copy = nbs.duplicate(db, a, made["id"])
    assert copy["title"] == "Sales (copy)" and copy["cells"] == got["cells"]
    assert [n["id"] for n in nbs.listing(db, a)][0] == copy["id"] and nbs.listing(db, b) == []
    assert nbs.delete(db, a, made["id"]) and nbs.get(db, a, made["id"]) is None


def test_limits(db):
    a = _user(db, 1)
    with pytest.raises(nbs.NotebookError):
        nbs.create(db, a, "big", [{"type": "code", "source": "x" * 1_100_000}])
    for i in range(nbs.MAX_PER_USER):
        db.add(PlaygroundNotebook(user_id=a.id, title=str(i), cells=[]))
    db.commit()
    with pytest.raises(nbs.NotebookError):
        nbs.create(db, a, "one too many", [])


def test_notebooks_are_part_of_export_and_account_deletion():
    from app.routers.auth import USER_TABLES
    assert PlaygroundNotebook in USER_TABLES


def test_files_are_saved_with_the_notebook(db):
    a = _user(db, 7)
    files = {"files": [{"path": "helpers.py", "content": "X = 1\n"}, {"path": "img/logo.png", "content": "iVBORw0KGgo=", "encoding": "base64"}],
             "dirs": ["empty", "data"]}
    made = nbs.create(db, a, "With files", CELLS, files)
    assert made["files"]["files"][0] == {"path": "helpers.py", "content": "X = 1\n", "encoding": "utf-8"}
    assert made["files"]["dirs"] == ["empty"]                     # data/ is the read-only sample datasets
    assert nbs.duplicate(db, a, made["id"])["files"] == made["files"]
    assert nbs.update(db, a, made["id"], files={"files": [], "dirs": []})["file_count"] == 0
    for bad in ({"files": [{"path": "../x.py", "content": ""}]}, {"files": [{"path": "data/x.csv", "content": ""}]},
                {"files": [{"path": "a.bin", "content": "%%%", "encoding": "base64"}]},
                {"files": [{"path": "big.txt", "content": "x" * 1_600_000}]}):
        with pytest.raises(nbs.NotebookError):
            nbs.update(db, a, made["id"], files=bad)
