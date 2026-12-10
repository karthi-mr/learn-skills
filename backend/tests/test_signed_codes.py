"""Signed unlock codes: made on one copy of SkillForge (with the private key), accepted on another copy (its own
database) that only has the public key. The two copies are two databases behind the same app here."""
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import signed_codes
from app.config import get_settings
from app.db import Base, get_db
from app.main import app
from app.models import Coupon, CourseUnlock, User
from tests.test_pricing import COURSE, _user, client  # noqa: F401  (the fixture)

pytestmark = [pytest.mark.pricing, pytest.mark.enrollment]
PRIVATE, PUBLIC = signed_codes.new_key_pair()


@pytest.fixture(autouse=True)
def keys(monkeypatch):
    """Every copy has the public key (it's in the image); only the issuing copy has the private one."""
    monkeypatch.setattr(signed_codes, "_public_key_text", lambda: PUBLIC)
    monkeypatch.setattr(get_settings(), "coupon_signing_key", PRIVATE)


def _other_copy(c):
    """Switch the app to a second, empty database: another copy of SkillForge."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    def db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = db
    c.cookies.clear()
    c.Session = Session
    return Session


def _use(Session):
    def db():
        s = Session()
        try:
            yield s
        finally:
            s.close()
    app.dependency_overrides[get_db] = db


def _install_id(Session):
    with Session() as s:
        return signed_codes.install_id(s)


def _make(c, boss, **kw):
    body = {"topic_slug": COURSE, "bound_kind": "install", "last_day": str(date.today() + timedelta(days=7)), **kw}
    return c.post("/api/admin/signed-codes", headers=boss, json=body)


def test_a_code_made_on_one_copy_unlocks_a_course_on_another(client):  # noqa: F811
    issuer_db = client.Session
    boss, _ = _user(client, "boss@example.com", "Boss")
    learner_on_issuer, _ = _user(client, "learner@example.com")

    friend_db = _other_copy(client)                       # the friend's copy: its own database and install ID
    friend_install = _install_id(friend_db)
    friend, _ = _user(client, "friend@example.com")
    second, _ = _user(client, "second@example.com")

    _use(issuer_db)                                       # back on the issuing copy
    status = client.get("/api/admin/signed-codes", headers=boss).json()
    assert status["can_make"] and status["can_check"] and status["problem"] is None
    assert status["install_id"] != friend_install
    assert client.get("/api/admin/signed-codes", headers=learner_on_issuer).status_code == 403

    r = _make(client, boss, bound_to=friend_install.lower().replace("-", " "), note="For Ravi")
    assert r.status_code == 201, r.text
    code, record = r.json()["code"], r.json()["record"]
    assert code.startswith("SF1-") and record["bound_to"] == friend_install and record["course"] == "Python"
    assert record["name"].startswith("P-") and client.get("/api/admin/signed-codes", headers=boss).json()["codes"][0]["note"] == "For Ravi"
    # on the issuing copy itself it's refused: it's tied to the friend's install ID
    q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": code}, headers=learner_on_issuer).json()
    assert q["coupon"]["valid"] is False and "another copy" in q["coupon"]["message"]

    _use(friend_db)                                       # the friend's copy, which has no private key
    get_settings().coupon_signing_key = None
    pasted = " " + code.lower()[:30] + "\n" + code.lower()[30:] + " "    # copied with spaces, line breaks, any case
    q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": pasted}, headers=friend).json()
    assert q["coupon"]["valid"] and q["coupon"]["signed"] and q["final_paise"] == 0 and q["final_xp"] == 0
    assert q["coupon"]["code"] == code and q["coupon"]["message"] == "100% off Python"
    assert client.get("/api/topics/dsa/access", params={"coupon": code}, headers=friend).json()["coupon"]["message"] \
        == "This code is for Python, not this one."

    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": q["coupon"]["code"]}, headers=friend)
    assert r.json() == {"unlocked": True, "method": "coupon"} and client.created == []
    with friend_db() as s:
        assert s.query(CourseUnlock).filter_by(topic_slug=COURSE, method="coupon").count() == 1
        local = s.query(Coupon).filter_by(code=record["name"]).one()
        assert (local.percent_off, local.max_uses, local.topic_slug) == (100, 1, COURSE)
    # one use on that copy: the second learner there can't use it again
    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": code}, headers=second)
    assert r.status_code == 400 and r.json()["detail"] == "This coupon has been used up."
    # the short local name alone doesn't work (it would skip the checks)
    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": record["name"]}, headers=second)
    assert r.status_code == 400 and r.json()["detail"] == "This coupon code isn't valid."


def test_codes_for_one_email_on_any_copy(client):  # noqa: F811
    boss, _ = _user(client, "boss@example.com", "Boss")
    code = _make(client, boss, topic_slug=None, bound_kind="email", bound_to=" Friend@Example.com ").json()["code"]
    friend_db = _other_copy(client)
    friend, _ = _user(client, "friend@example.com")
    stranger, _ = _user(client, "stranger@example.com")
    q = client.get("/api/topics/dsa/access", params={"coupon": code}, headers=stranger).json()
    assert q["coupon"]["valid"] is False and "another account" in q["coupon"]["message"]
    assert client.post("/api/topics/dsa/checkout", json={"coupon": code}, headers=friend).json()["unlocked"] is True
    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": code}, headers=friend)
    assert r.status_code == 400                     # one course per code, even an "every course" code
    with friend_db() as s:
        assert s.query(User).count() == 2


def test_forged_changed_expired_and_unsigned_codes_are_refused(client):  # noqa: F811
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, _ = _user(client, "learner@example.com")
    with client.Session() as s:
        here = signed_codes.install_id(s)
    code = _make(client, boss, bound_to=here).json()["code"]
    check = lambda c: client.get(f"/api/topics/{COURSE}/access", params={"coupon": c}, headers=h).json()["coupon"]  # noqa: E731
    assert check(code)["valid"] is True

    i = len(code) // 2
    changed = code[:i] + ("A" if code[i] != "A" else "B") + code[i + 1:]
    assert "wasn't made for this site, or it was changed" in check(changed)["message"]
    assert "copy all of it" in check(code[:-6])["message"]

    # someone else's key pair, same layout: refused, because this site only trusts its own public key
    import base64
    import secrets

    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
    other = Ed25519PrivateKey.from_private_bytes(base64.b64decode(signed_codes.new_key_pair()[0]))
    body = signed_codes._BODY.pack(1, secrets.token_bytes(5), signed_codes.KIND_INSTALL,
                                   signed_codes._install_bytes(here), 9000, signed_codes.course_tag(COURSE))
    forged = "SF1-" + signed_codes._b32(body + other.sign(body))
    assert "wasn't made for this site, or it was changed" in check(forged)["message"]

    old, _ = signed_codes.make(kind=signed_codes.KIND_INSTALL, bound_to=here, last_day=date.today() - timedelta(days=1),
                               topic_slug=COURSE)
    assert check(old)["message"] == "This code has expired."

    assert _make(client, boss, bound_to="ABCDE-12345").status_code == 400                     # 1 isn't base32
    assert _make(client, boss, bound_to="short").status_code == 400
    assert _make(client, boss, bound_kind="email", bound_to="not an email").status_code == 400
    assert _make(client, boss, bound_to=here, last_day=str(date.today() - timedelta(days=1))).status_code == 400
    assert _make(client, boss, bound_to=here, last_day=str(date.today() + timedelta(days=400))).status_code == 400
    assert client.post("/api/admin/coupons", headers=boss, json={"code": "P-SNEAKY", "percent_off": 100}).status_code == 400


def test_a_copy_without_keys_or_with_the_wrong_key(client, monkeypatch):  # noqa: F811
    boss, _ = _user(client, "boss@example.com", "Boss")
    monkeypatch.setattr(get_settings(), "coupon_signing_key", None)
    s = client.get("/api/admin/signed-codes", headers=boss).json()
    assert (s["can_check"], s["can_make"]) == (True, False)
    assert _make(client, boss, bound_to="AAAAA-AAAAA").status_code == 400

    other_private, _ = signed_codes.new_key_pair()
    monkeypatch.setattr(get_settings(), "coupon_signing_key", other_private)
    s = client.get("/api/admin/signed-codes", headers=boss).json()
    assert s["can_make"] is False and "doesn't match" in s["problem"]

    monkeypatch.setattr(signed_codes, "_public_key_text", lambda: "")
    h, _ = _user(client, "learner@example.com")
    q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": "SF1-" + "A" * 140}, headers=h).json()
    assert "can't check signed codes" in q["coupon"]["message"]
    assert client.get("/api/admin/status", headers=boss).json()["server"]["install_id"]


def test_codes_are_case_and_space_proof_and_install_ids_stay():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng)
    with sessionmaker(bind=eng)() as s:
        first = signed_codes.install_id(s)
        assert first == signed_codes.install_id(s) and len(first) == 11 and first[5] == "-"
    assert signed_codes.looks_signed("sf1-" + "a" * 100) and not signed_codes.looks_signed("WELCOME20")
    assert signed_codes.ends(date(2026, 12, 9)) == datetime(2026, 12, 9, 18, 29, 59, tzinfo=UTC)


def test_cancelled_codes(client, monkeypatch, tmp_path):  # noqa: F811
    """Cancelled on the issuing copy: refused there at once; on other copies once their image's list has it."""
    issuer_db = client.Session
    boss, _ = _user(client, "boss@example.com", "Boss")
    learner, _ = _user(client, "learner@example.com")
    by_email = _make(client, boss, bound_kind="email", bound_to="learner@example.com").json()
    friend_db = _other_copy(client)
    friend, _ = _user(client, "friend@example.com")
    _use(issuer_db)
    for_friend = _make(client, boss, bound_to=_install_id(friend_db)).json()

    # cancelled here: refused here straight away, and only admins can cancel
    rid = by_email["record"]["id"]
    assert client.post(f"/api/admin/signed-codes/{rid}/cancel", headers=learner).status_code == 403
    r = client.post(f"/api/admin/signed-codes/{rid}/cancel", headers=boss).json()
    assert r["cancelled_at"] and r["cancelled_by"] == "boss@example.com" and r["in_image"] is False
    assert client.post("/api/admin/signed-codes/99999/cancel", headers=boss).status_code == 404
    q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": by_email["code"]}, headers=learner).json()
    assert q["coupon"]["valid"] is False and "cancelled" in q["coupon"]["message"]
    with issuer_db() as s:
        assert signed_codes.cancelled_here(s) == [by_email["record"]["name"]]

    # another copy only knows from the list in its image
    fid = for_friend["record"]["id"]
    client.post(f"/api/admin/signed-codes/{fid}/cancel", headers=boss)
    _use(friend_db)
    client.cookies.clear()
    q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": for_friend["code"]}, headers=friend).json()
    assert q["coupon"]["valid"] is True                            # an image from before the cancel
    listed = tmp_path / "cancelled_codes.txt"
    listed.write_text(f"# header\n{for_friend['record']['name'].lower()}  # a comment\nnonsense\n")
    monkeypatch.setattr(signed_codes, "CANCELLED_FILE", listed)
    signed_codes.cancelled_in_image.cache_clear()
    try:
        q = client.get(f"/api/topics/{COURSE}/access", params={"coupon": for_friend["code"]}, headers=friend).json()
        assert q["coupon"]["valid"] is False and "cancelled" in q["coupon"]["message"]
        r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": for_friend["code"]}, headers=friend)
        assert r.status_code == 400
        _use(issuer_db)
        codes = client.get("/api/admin/signed-codes", headers=boss).json()["codes"]
        assert {c["id"]: c["in_image"] for c in codes} == {fid: True, rid: False}
    finally:
        signed_codes.cancelled_in_image.cache_clear()
