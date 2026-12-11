"""Shareable playground links: create, open (views counted for others), list, delete, limits, and account deletion."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import shares
from app.db import Base
from app.models import SharedPlayground, User


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


def _user(db, n):
    u = User(email=f"share{n}@example.com", name=f"Sharer {n}", password_hash="x")
    db.add(u); db.commit(); return u


def test_create_open_list_delete(db):
    a, b = _user(db, 1), _user(db, 2)
    made = shares.create(db, a, "python", "  Hello  ", {"code": "print(1)"})
    assert made["url"] == f"/playground?share={made['id']}" and made["title"] == "Hello" and len(made["id"]) >= 12
    seen = shares.open_share(db, b, made["id"])
    assert seen["payload"] == {"code": "print(1)"} and seen["author"] == "Sharer 1" and not seen["mine"] and seen["views"] == 1
    own = shares.open_share(db, a, made["id"])
    assert own["mine"] and own["views"] == 1                               # the owner opening it doesn't count
    assert [s["id"] for s in shares.mine(db, a)] == [made["id"]] and shares.mine(db, b) == []
    assert not shares.delete(db, b, made["id"])                            # only the owner can delete
    assert shares.delete(db, a, made["id"]) and shares.open_share(db, a, made["id"]) is None


def test_redis_tab_can_be_shared(db):
    a = _user(db, 1)
    made = shares.create(db, a, "redis", "", {"code": "PING"})
    assert shares.open_share(db, a, made["id"])["kind"] == "redis"
    with pytest.raises(shares.ShareError):
        shares.create(db, a, "flask", "", {})                            # Flask lives in the Python tab


def test_limits(db):
    a = _user(db, 1)
    with pytest.raises(shares.ShareError):
        shares.create(db, a, "cobol", "", {})
    with pytest.raises(shares.ShareError):
        shares.create(db, a, "git", "", {"state": "x" * 3_300_000})
    for i in range(shares.MAX_PER_USER):
        db.add(SharedPlayground(id=f"id{i}", user_id=a.id, kind="python", title="", payload={}))
    db.commit()
    with pytest.raises(shares.ShareError):
        shares.create(db, a, "python", "", {"code": ""})


def test_shares_are_part_of_export_and_account_deletion():
    from app.routers.auth import USER_TABLES
    assert SharedPlayground in USER_TABLES
