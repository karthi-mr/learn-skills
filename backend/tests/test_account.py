"""Account self-service over HTTP: profile, password change/reset, data export and deletion."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import mailer
from app.config import get_settings
from app.content.loader import registry
from app.db import Base, get_db
from app.main import app
from app.models import LessonNote, QuizAttempt, User
from app.ratelimit import limiter


@pytest.fixture()
def client(monkeypatch):
    registry.load(get_settings().content_dir)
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
    limiter._hits.clear()
    sent = []
    monkeypatch.setattr(mailer, "send", lambda to, subject, body, user_id=None: sent.append((to, body)))
    c = TestClient(app)
    c.sent, c.Session = sent, Session
    yield c
    app.dependency_overrides.clear()


def _register(c, email="acct@example.com", password="forge-ahead-42"):
    r = c.post("/api/auth/register", json={"name": "Acct", "email": email, "password": password, "adult": True})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_profile_and_password_change_signs_out_other_sessions(client):
    h1 = _register(client)
    h2 = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"email": "acct@example.com", "password": "forge-ahead-42"}).json()["access_token"]}
    assert client.patch("/api/auth/me", json={"name": "New Name"}, headers=h1).json()["name"] == "New Name"
    assert client.post("/api/auth/password", json={"current_password": "wrong", "new_password": "another1"}, headers=h1).status_code == 400
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "another1"}, headers=h1)
    assert r.status_code == 200
    fresh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=h2).status_code == 401           # the other session is signed out
    assert client.get("/api/auth/me", headers=fresh).status_code == 200
    assert client.post("/api/auth/login", json={"email": "acct@example.com", "password": "another1"}).status_code == 200


def test_forgot_and_reset_password_link_works_once(client):
    _register(client)
    same = client.post("/api/auth/forgot", json={"email": "nobody@example.com"})
    r = client.post("/api/auth/forgot", json={"email": "ACCT@example.com"})
    assert r.status_code == same.status_code == 202 and r.json() == same.json()   # doesn't reveal who has an account
    resets = [body for _, body in client.sent if "reset-password#token=" in body]   # (sign-up sent a confirm-your-email)
    assert len(resets) == 1
    link = next(line for line in resets[0].splitlines() if "reset-password#token=" in line)
    token = link.split("#token=")[1]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401   # not a login
    assert client.post("/api/auth/reset", json={"token": token, "new_password": "brandnew1"}).status_code == 200
    assert client.post("/api/auth/reset", json={"token": token, "new_password": "again1234"}).status_code == 400   # single use
    assert client.post("/api/auth/login", json={"email": "acct@example.com", "password": "brandnew1"}).status_code == 200


def test_export_and_delete_account(client):
    h = _register(client)
    with client.Session() as s:
        uid = s.query(User).one().id
        s.add(QuizAttempt(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", score=8, total=10, answers={}))
        s.add(LessonNote(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", note="hello"))
        s.commit()
    r = client.get("/api/auth/export", headers=h)
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = r.json()
    assert data["profile"]["email"] == "acct@example.com" and len(data["quiz_attempts"]) == 1
    assert data["lesson_notes"][0]["note"] == "hello" and "password_hash" not in str(data)

    assert client.request("DELETE", "/api/auth/me", json={"password": "forge-ahead-42", "confirm": "nope"}, headers=h).status_code == 422
    assert client.request("DELETE", "/api/auth/me", json={"password": "bad", "confirm": "DELETE"}, headers=h).status_code == 400
    assert client.request("DELETE", "/api/auth/me", json={"password": "forge-ahead-42", "confirm": "DELETE"}, headers=h).status_code == 204
    with client.Session() as s:
        assert s.query(User).count() == 0 and s.query(QuizAttempt).count() == 0 and s.query(LessonNote).count() == 0
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_new_passwords_must_be_strong_enough(client):
    def reg(pw, email="weak@example.com"):
        return client.post("/api/auth/register", json={"name": "W", "email": email, "password": pw, "adult": True})
    for weak, why in [("short1", "at least 8"), ("123456789", "too common"), ("Password1", "too common"), ("aaaaaaaaaa", "repeat"),
                      ("weakling", None), ("weakling1", None)]:
        r = reg(weak, "weakling@example.com")
        assert r.status_code == 422, weak
        if why:
            assert why in r.json()["detail"][0]["msg"], (weak, r.json())
    assert "email" in reg("weakling@example.com", "weakling@example.com").json()["detail"][0]["msg"]
    h = _register(client, "strong@example.com")
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "qwerty123"}, headers=h)
    assert r.status_code == 422
    r = client.post("/api/auth/password", json={"current_password": "forge-ahead-42", "new_password": "strong2024"}, headers=h)
    assert r.status_code == 400 and "email" in r.json()["detail"]


def test_password_rules():
    from app.passwords import password_problem, same_as_email
    assert password_problem("correct horse battery") is None
    assert password_problem("Tr0ub4dor&3") is None
    assert "8" in password_problem("abc12")
    assert password_problem("PASSWORD") is not None             # case doesn't matter
    assert same_as_email("Asha2024", "asha@example.com") and not same_as_email("ashaiscool", "asha@example.com")


def test_import_moves_data_to_another_account_and_merges(client):
    a = _register(client, "from@example.com")
    with client.Session() as s:
        uid = s.query(User).filter_by(email="from@example.com").one().id
        s.add(QuizAttempt(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", score=8, total=10, answers={"1": 2}))
        s.add(LessonNote(user_id=uid, topic_slug="python", module_slug="m", section_slug="s", note="old note", bookmarked=True))
        s.commit()
    export = client.get("/api/auth/export", headers=a).json()

    b = _register(client, "to@example.com")
    r = client.post("/api/auth/import", content=__import__("json").dumps(export), headers=b)
    assert r.status_code == 200, r.text
    rep = r.json()["tables"]
    assert rep["quiz_attempts"]["added"] == 1 and rep["lesson_notes"]["added"] == 1
    with client.Session() as s:
        to = s.query(User).filter_by(email="to@example.com").one()
        assert s.query(QuizAttempt).filter_by(user_id=to.id).one().answers == {"1": 2}
        note = s.query(LessonNote).filter_by(user_id=to.id).one()
        assert note.note == "old note" and note.bookmarked

    again = client.post("/api/auth/import", content=__import__("json").dumps(export), headers=b).json()["tables"]
    assert again["quiz_attempts"] == {"added": 0, "updated": 0, "skipped": 1}, "importing twice changes nothing"

    newer = __import__("copy").deepcopy(export)                 # a newer note wins, an older one doesn't
    newer["lesson_notes"][0]["note"] = "edited later"
    newer["lesson_notes"][0]["updated_at"] = "2999-01-01T00:00:00+00:00"
    assert client.post("/api/auth/import", content=__import__("json").dumps(newer), headers=b).json()["tables"]["lesson_notes"]["updated"] == 1
    with client.Session() as s:
        assert s.query(LessonNote).filter_by(user_id=s.query(User).filter_by(email="to@example.com").one().id).one().note == "edited later"


def test_import_rejects_other_files_and_bad_values(client):
    h = _register(client, "imp@example.com")
    assert client.post("/api/auth/import", content=b"not json", headers=h).status_code == 400
    assert client.post("/api/auth/import", json={"hello": 1}, headers=h).status_code == 400
    bad = {"profile": {}, "quiz_attempts": [
        {"topic_slug": "python", "module_slug": "m", "section_slug": "s", "score": "eight", "total": 10, "answers": {}, "created_at": "2025-01-01T00:00:00"},
        {"topic_slug": "x" * 500, "module_slug": "m", "section_slug": "s", "score": 3, "total": 10, "answers": {}, "created_at": "2025-01-02T00:00:00"},
        "not a row",
    ], "certificates": [{"code": "ABC"}]}
    r = client.post("/api/auth/import", json=bad, headers=h).json()
    assert r["tables"]["quiz_attempts"] == {"added": 1, "updated": 0, "skipped": 2}
    assert r["not_imported"] == ["certificates"]
    with client.Session() as s:
        row = s.query(QuizAttempt).one()
        assert len(row.topic_slug) == 100, "long values are cut to the column's length"


def test_the_login_is_an_httponly_cookie_and_changes_need_the_csrf_header(client):
    r = client.post("/api/auth/register", json={"name": "Cookie", "email": "cookie@example.com", "password": "forge-ahead-42", "adult": True})
    cookie = r.headers["set-cookie"]
    assert "skillforge_session=" in cookie and "HttpOnly" in cookie and "SameSite=strict" in cookie.replace("Strict", "strict")
    assert "Path=/api" in cookie
    assert client.get("/api/auth/me").json()["email"] == "cookie@example.com"            # signed in by the cookie alone
    # A cookie request that changes something must carry the header only this site's pages send.
    assert client.patch("/api/auth/me", json={"name": "Forged"}).status_code == 403
    assert client.patch("/api/auth/me", json={"name": "Mine"}, headers={"X-SkillForge": "1"}).json()["name"] == "Mine"
    # Logging out cancels the token and clears the cookie.
    token = client.cookies.get("skillforge_session")
    assert client.post("/api/auth/logout", headers={"X-SkillForge": "1"}).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_an_old_localstorage_token_is_swapped_for_the_cookie(client):
    h = _register(client, "legacy@example.com")
    client.cookies.clear()
    r = client.post("/api/auth/session", headers={**h, "X-SkillForge": "1"})
    assert r.status_code == 200 and r.json()["email"] == "legacy@example.com"
    assert "skillforge_session=" in r.headers["set-cookie"]
    assert client.get("/api/auth/me").status_code == 200


# ---------------------------------------------------------------- signed-in devices, lockout, two-step sign-in
def _login(c, email="acct@example.com", password="forge-ahead-42", **extra):
    return c.post("/api/auth/login", json={"email": email, "password": password, **extra},
                  headers={"User-Agent": extra.pop("ua", "pytest")})


def test_signed_in_devices_can_be_listed_and_signed_out(client):
    h1 = _register(client)
    t2 = _login(client).json()["access_token"]
    t3 = _login(client).json()["access_token"]
    h2, h3 = ({"Authorization": f"Bearer {t}"} for t in (t2, t3))
    sessions = client.get("/api/auth/sessions", headers=h1).json()
    assert len(sessions) == 3 and sum(s["current"] for s in sessions) == 1
    assert {"user_agent", "ip", "last_seen_at", "two_factor"} <= set(sessions[0])
    # sign one device out: its token stops working at once
    third = next(s for s in client.get("/api/auth/sessions", headers=h3).json() if s["current"])
    assert client.delete(f"/api/auth/sessions/{third['id']}", headers=h1).status_code == 204
    assert client.get("/api/auth/me", headers=h3).status_code == 401
    # sign out everywhere else
    assert client.post("/api/auth/sessions/sign-out-others", headers=h1).json() == {"signed_out": 1}
    assert client.get("/api/auth/me", headers=h2).status_code == 401
    assert client.get("/api/auth/me", headers=h1).status_code == 200
    # another account can't see or end these
    other = _register(client, "other@example.com")
    mine = client.get("/api/auth/sessions", headers=h1).json()[0]["id"]
    assert client.delete(f"/api/auth/sessions/{mine}", headers=other).status_code == 404


def test_expired_logins_are_forgotten(client):
    from datetime import UTC, datetime, timedelta

    from app.models import LoginSession
    from app.security import prune_sessions
    _register(client)
    with client.Session() as db:
        db.query(LoginSession).update({"expires_at": datetime.now(UTC) - timedelta(minutes=1)})
        db.commit()
        assert prune_sessions(db) == 1
        assert db.query(LoginSession).count() == 0


def test_wrong_passwords_lock_the_account_for_a_while(client, monkeypatch):
    from datetime import UTC, datetime, timedelta

    from app.routers import auth
    monkeypatch.setattr(auth.settings, "login_lockout_after", 3)
    monkeypatch.setattr(auth.settings, "login_attempts_per_account", 100)   # the in-memory limit isn't what's tested
    _register(client)
    for _ in range(3):
        assert _login(client, password="wrong-one").status_code == 401
    r = _login(client)                                     # the right password doesn't help while it's locked
    assert r.status_code == 429 and "wait" in r.json()["detail"]
    assert any("paused" in body for _, body in client.sent)
    with client.Session() as db:                            # … and it's in the database, so a restart keeps it
        user = db.query(User).filter_by(email="acct@example.com").one()
        assert user.locked_until is not None
        user.locked_until = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert _login(client).status_code == 200
    # an unknown email answers the same way as a known one (no lock message reveals the account)
    assert _login(client, email="nobody@example.com").status_code == 401


def test_two_step_sign_in(client, monkeypatch):
    from app import totp
    h = _register(client)
    assert client.post("/api/auth/2fa/setup", json={"password": "nope"}, headers=h).status_code == 400
    setup = client.post("/api/auth/2fa/setup", json={"password": "forge-ahead-42"}, headers=h).json()
    assert setup["uri"].startswith("otpauth://totp/") and setup["secret"] in setup["uri"]
    assert client.post("/api/auth/2fa/enable", json={"code": "000000"}, headers=h).status_code == 400
    clock = [1_800_000_000.0]
    monkeypatch.setattr(totp.time, "time", lambda: clock[0])
    r = client.post("/api/auth/2fa/enable", json={"code": totp.code_now(setup["secret"])}, headers=h)
    assert r.status_code == 200 and r.json()["user"]["two_factor"] is True
    assert client.get("/api/auth/me", headers=h).status_code == 401           # other logins signed out
    # the password alone isn't enough any more
    r = _login(client)
    assert r.status_code == 401 and r.json()["two_factor_required"] is True
    assert _login(client, code="123456").json()["two_factor_required"] is True
    clock[0] += 30
    code = totp.code_now(setup["secret"])
    r = _login(client, code=code)
    assert r.status_code == 200
    assert _login(client, code=code).status_code == 401                        # a code works once
    hh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert any(s["two_factor"] for s in client.get("/api/auth/sessions", headers=hh).json())
    # the OAuth2 form login (API docs) can't skip the code
    assert client.post("/api/auth/token", data={"username": "acct@example.com", "password": "forge-ahead-42"}).status_code == 401
    # a reset link changes the password but doesn't sign in past the code
    from app.security import create_reset_token
    with client.Session() as db:
        token = create_reset_token(db.query(User).filter_by(email="acct@example.com").one())
    r = client.post("/api/auth/reset", json={"token": token, "new_password": "brand-new-pass-9"})
    assert r.status_code == 200 and r.json()["two_factor_required"] is True and "access_token" not in r.json()
    # turning it off needs the password and a code
    hh = {"Authorization": "Bearer " + _login(client, password="brand-new-pass-9", code=totp.code_now(setup["secret"], clock[0] + 30)).json()["access_token"]}
    clock[0] += 60
    off = client.post("/api/auth/2fa/disable", json={"password": "brand-new-pass-9", "code": totp.code_now(setup["secret"])}, headers=hh)
    assert off.status_code == 200 and off.json()["two_factor"] is False
    assert _login(client, password="brand-new-pass-9").status_code == 200


def test_admin_pages_can_require_two_step_sign_in(client, monkeypatch):
    from app import totp
    from app.security import settings as sec_settings
    h = _register(client, "boss@example.com")
    with client.Session() as db:
        u = db.query(User).filter_by(email="boss@example.com").one()
        u.is_admin, u.email_verified_at = True, u.created_at
        db.commit()
    assert client.get("/api/admin/overview", headers=h).status_code == 200
    monkeypatch.setattr(sec_settings, "admin_require_2fa", True)
    r = client.get("/api/admin/overview", headers=h)
    assert r.status_code == 403 and "two-step" in r.json()["detail"]
    secret = client.post("/api/auth/2fa/setup", json={"password": "forge-ahead-42"}, headers=h).json()["secret"]
    token = client.post("/api/auth/2fa/enable", json={"code": totp.code_now(secret)}, headers=h).json()["access_token"]
    assert client.get("/api/admin/overview", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_sign_up_needs_the_18_plus_confirmation_and_records_it(client):
    """The sign-up checkbox ("I'm 18 or older and agree to the Terms and Privacy Policy") is enforced by the server
    too, and the account keeps when it was ticked and which version of the policies it was (DPDP Act consent)."""
    from app.routers.legal import POLICIES_UPDATED
    body = {"name": "Teen", "email": "young@example.com", "password": "forge-ahead-42"}
    for extra in ({}, {"adult": False}):
        r = client.post("/api/auth/register", json={**body, **extra})
        assert r.status_code == 422
        assert "18 or older" in r.json()["detail"][0]["msg"]
    with client.Session() as s:
        assert s.query(User).filter_by(email="young@example.com").count() == 0       # nothing was created

    h = _register(client, "adult@example.com")
    with client.Session() as s:
        u = s.query(User).filter_by(email="adult@example.com").one()
        assert u.consent_at is not None and u.consent_version == POLICIES_UPDATED
    profile = client.get("/api/auth/export", headers=h).json()["profile"]
    assert profile["consent_version"] == POLICIES_UPDATED and profile["consent_at"]
