"""Two-step recovery codes, passkeys (with a software authenticator), quiz mistakes in the daily review, Admin → Status."""
import base64
import hashlib
import json
import struct

import cbor2
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec

from app import totp
from app.content.loader import registry
from app.models import QuizMistake, User
from tests.test_account import client  # noqa: F401  (the fixture)

ORIGIN = "http://localhost:8080"
PASSWORD = "forge-ahead-42"


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _register(c, email="keys@example.com"):
    r = c.post("/api/auth/register", json={"name": "Keys", "email": email, "password": PASSWORD, "adult": True})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _login(c, email="keys@example.com", code=None):
    return c.post("/api/auth/login", json={"email": email, "password": PASSWORD, "code": code})


# ---------------------------------------------------------------- recovery codes
def _two_step_on(c, h, monkeypatch, clock):
    monkeypatch.setattr(totp.time, "time", lambda: clock[0])
    secret = c.post("/api/auth/2fa/setup", json={"password": PASSWORD}, headers=h).json()["secret"]
    r = c.post("/api/auth/2fa/enable", json={"code": totp.code_now(secret)}, headers=h)
    assert r.status_code == 200
    return secret, r.json()


def test_recovery_codes_sign_in_once_each_and_can_be_renewed(client, monkeypatch):  # noqa: F811
    h = _register(client)
    clock = [1_800_000_000.0]
    secret, on = _two_step_on(client, h, monkeypatch, clock)
    codes = on["recovery_codes"]
    assert len(codes) == totp.RECOVERY_COUNT and len(set(codes)) == len(codes)
    assert all(len(c) == 11 and c[5] == "-" for c in codes)
    assert on["user"]["recovery_codes_left"] == totp.RECOVERY_COUNT
    with client.Session() as db:                                   # only hashes are stored
        stored = db.query(User).filter_by(email="keys@example.com").one().totp_recovery
        assert codes[0] not in json.dumps(stored)

    r = _login(client, code=codes[0].upper().replace("-", " "))   # case and separators don't matter
    assert r.status_code == 200 and r.json()["user"]["recovery_codes_left"] == totp.RECOVERY_COUNT - 1
    assert any("recovery code was just used" in body for _, body in client.sent)
    assert _login(client, code=codes[0]).status_code == 401       # used up
    assert _login(client, code="zzzzz-zzzzz").status_code == 401

    hh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    # new codes need the password and an app code (not a recovery code)
    assert client.post("/api/auth/2fa/recovery-codes", json={"password": PASSWORD, "code": codes[1]}, headers=hh).status_code == 400
    clock[0] += 30
    new = client.post("/api/auth/2fa/recovery-codes", json={"password": PASSWORD, "code": totp.code_now(secret)}, headers=hh)
    assert new.status_code == 200 and new.json()["user"]["recovery_codes_left"] == totp.RECOVERY_COUNT
    assert _login(client, code=codes[1]).status_code == 401       # the old set stopped working
    fresh = new.json()["recovery_codes"]
    # a lost phone: turn it off with a recovery code
    off = client.post("/api/auth/2fa/disable", json={"password": PASSWORD, "code": fresh[0]}, headers=hh)
    assert off.status_code == 200 and off.json()["two_factor"] is False and off.json()["recovery_codes_left"] is None
    assert _login(client).status_code == 200


# ---------------------------------------------------------------- passkeys
class SoftAuthenticator:
    """Just enough of a platform authenticator: an ES256 key, "none" attestation, user verification done."""

    def __init__(self, rp_id="localhost"):
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.cred_id = b"cred-" + hashlib.sha256(str(id(self)).encode()).digest()[:11]
        self.rp_hash = hashlib.sha256(rp_id.encode()).digest()
        self.count = 0

    def _client_data(self, kind, challenge, origin):
        return json.dumps({"type": kind, "challenge": challenge, "origin": origin, "crossOrigin": False}).encode()

    def create(self, options, origin=ORIGIN):
        nums = self.key.public_key().public_numbers()
        cose = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: nums.x.to_bytes(32, "big"), -3: nums.y.to_bytes(32, "big")})
        auth = (self.rp_hash + bytes([0x45]) + struct.pack(">I", 0) + b"\0" * 16
                + struct.pack(">H", len(self.cred_id)) + self.cred_id + cose)
        att = cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": auth})
        cd = self._client_data("webauthn.create", options["challenge"], origin)
        return {"id": _b64(self.cred_id), "rawId": _b64(self.cred_id), "type": "public-key", "clientExtensionResults": {},
                "response": {"clientDataJSON": _b64(cd), "attestationObject": _b64(att), "transports": ["internal"]}}

    def get(self, options, origin=ORIGIN):
        self.count += 1
        auth = self.rp_hash + bytes([0x05]) + struct.pack(">I", self.count)
        cd = self._client_data("webauthn.get", options["challenge"], origin)
        sig = self.key.sign(auth + hashlib.sha256(cd).digest(), ec.ECDSA(hashes.SHA256()))
        return {"id": _b64(self.cred_id), "rawId": _b64(self.cred_id), "type": "public-key", "clientExtensionResults": {},
                "response": {"clientDataJSON": _b64(cd), "authenticatorData": _b64(auth), "signature": _b64(sig),
                             "userHandle": None}}


def test_a_passkey_is_added_with_the_password_and_signs_in(client):  # noqa: F811
    h = {**_register(client), "Origin": ORIGIN}
    o = {"Origin": ORIGIN}
    assert client.post("/api/auth/passkeys/register/options", json={"password": "wrong"}, headers=h).status_code == 400
    assert client.post("/api/auth/passkeys/register/options", json={"password": PASSWORD},
                       headers={**h, "Origin": "https://evil.example"}).status_code == 400
    options = client.post("/api/auth/passkeys/register/options", json={"password": PASSWORD}, headers=h).json()
    assert options["rp"]["id"] == "localhost" and options["authenticatorSelection"]["userVerification"] == "required"
    device = SoftAuthenticator()
    cred = device.create(options)
    r = client.post("/api/auth/passkeys/register", json={"credential": cred, "name": "Test key"}, headers=h)
    assert r.status_code == 201, r.text
    assert any("A passkey (\"Test key\") was added" in body for _, body in client.sent)
    # the same challenge can't be used twice
    assert client.post("/api/auth/passkeys/register", json={"credential": cred}, headers=h).status_code == 400
    assert [p["name"] for p in client.get("/api/auth/passkeys", headers=h).json()] == ["Test key"]

    # sign in: no email or password, and it counts as a two-step login
    challenge = client.post("/api/auth/passkeys/login/options", headers=o).json()
    r = client.post("/api/auth/passkeys/login", json={"credential": device.get(challenge)}, headers=o)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email"] == "keys@example.com"
    hh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert any(s["two_factor"] for s in client.get("/api/auth/sessions", headers=hh).json())
    # a signature made for another site, or by another key, doesn't sign in
    challenge = client.post("/api/auth/passkeys/login/options", headers=o).json()
    assert client.post("/api/auth/passkeys/login", json={"credential": device.get(challenge, origin="https://evil.example")},
                       headers=o).status_code == 401
    stranger = SoftAuthenticator()
    stranger.cred_id = device.cred_id
    challenge = client.post("/api/auth/passkeys/login/options", headers=o).json()
    assert client.post("/api/auth/passkeys/login", json={"credential": stranger.get(challenge)}, headers=o).status_code == 401
    # removed: it no longer signs in
    pid = client.get("/api/auth/passkeys", headers=h).json()[0]["id"]
    assert client.delete(f"/api/auth/passkeys/{pid}", headers=h).status_code == 204
    challenge = client.post("/api/auth/passkeys/login/options", headers=o).json()
    assert client.post("/api/auth/passkeys/login", json={"credential": device.get(challenge)}, headers=o).status_code == 401


def test_someone_elses_passkey_cant_be_removed(client):  # noqa: F811
    h = {**_register(client), "Origin": ORIGIN}
    options = client.post("/api/auth/passkeys/register/options", json={"password": PASSWORD}, headers=h).json()
    pid = client.post("/api/auth/passkeys/register", json={"credential": SoftAuthenticator().create(options)}, headers=h).json()["id"]
    other = _register(client, "other@example.com")
    assert client.delete(f"/api/auth/passkeys/{pid}", headers=other).status_code == 404
    assert client.get("/api/auth/passkeys", headers=other).json() == []


# ---------------------------------------------------------------- quiz mistakes
def test_missed_quiz_questions_come_back_in_the_daily_review_until_they_stick(client, monkeypatch):  # noqa: F811
    from datetime import UTC, datetime, timedelta

    from app import review
    h = _register(client)
    topic = registry.topic("python")
    module = topic.modules[0]
    section = module.sections[0]
    client.post("/api/topics/python/enroll", headers=h)
    quiz = client.get(f"/api/topics/python/modules/{module.slug}/sections/{section.slug}/quiz", headers=h).json()
    answers = [None] * len(quiz["questions"])                                  # skipped = missed
    r = client.post(f"/api/topics/python/modules/{module.slug}/sections/{section.slug}/quiz",
                    json={"answers": answers, "attempt": quiz["attempt"]}, headers=h)
    assert r.status_code == 200 and r.json()["to_revisit"] == len(section.quiz)
    with client.Session() as db:
        assert db.query(QuizMistake).count() == len(section.quiz)

    today = datetime.now(UTC)
    with client.Session() as db:
        user = db.query(User).filter_by(email="keys@example.com").one()
        assert review.daily_question(db, user, now=today)["source"] != "mistake"      # due tomorrow, not today
        q = review.daily_question(db, user, now=today + timedelta(days=1))
        assert q["source"] == "mistake" and q["mistakes_due"] == len(section.quiz)
        ref = q["ref"]
        right = section.quiz[ref["index"]].answer
        # three right answers at 1, 3 and 7 days clear it
        steps = []
        when = today + timedelta(days=1)
        for _ in range(3):
            res = review.check_answer(db, user, ref["topic"], ref["module"], ref["section"], ref["index"], right, now=when)
            steps.append(res["mistake"])
            when += timedelta(days=res["mistake"]["next_in_days"] or 0)
        assert [s["next_in_days"] for s in steps] == [3, 7, None] and steps[-1]["cleared"] is True
        assert db.query(QuizMistake).count() == len(section.quiz) - 1
        # a wrong answer to a review question makes it one
        wrong = (right + 1) % len(section.quiz[ref["index"]].options)
        res = review.check_answer(db, user, ref["topic"], ref["module"], ref["section"], ref["index"], wrong, now=when)
        assert res["correct"] is False and res["mistake"] == {"cleared": False, "next_in_days": 1}


# ---------------------------------------------------------------- Admin → Status
def test_admin_status_reports_database_backups_and_errors(client, monkeypatch, tmp_path):  # noqa: F811
    from datetime import UTC, datetime

    from app import system_status
    from app.config import get_settings
    from app.request_ids import recent_errors
    h = _register(client, "boss@example.com")
    with client.Session() as db:                       # the admin account (python -m app.create_admin)
        boss = db.query(User).filter_by(email="boss@example.com").one()
        boss.is_admin, boss.email_verified_at = True, datetime.now(UTC)
        db.commit()
    monkeypatch.setattr(get_settings(), "admin_require_2fa", False)
    monkeypatch.setattr(get_settings(), "backup_dir", str(tmp_path))
    (tmp_path / "skillforge-20261209-0300.dump").write_bytes(b"x" * 2048)
    recent_errors.append({"at": "2026-12-09T03:00:00+00:00", "error_id": "abc123abc123", "method": "GET", "path": "/api/x",
                          "error": "ValueError"})
    try:
        r = client.get("/api/admin/status", headers=h)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["database"]["ok"] is True and s["database"]["users"] == 1
        assert s["backups"]["ok"] is True and s["backups"]["files"] == 1 and s["backups"]["latest_bytes"] == 2048
        assert s["errors"][0]["error_id"] == "abc123abc123"
        assert s["server"]["version"] == client.app.version
        monkeypatch.setattr(system_status, "LEGACY_BACKUP_DIR", str(tmp_path / "no-legacy"))
        assert system_status._backups(str(tmp_path / "missing"))["ok"] is None
        monkeypatch.setattr(system_status, "LEGACY_BACKUP_DIR", str(tmp_path))     # an old compose file's /backups
        old = system_status._backups(str(tmp_path / "missing"))
        assert old["ok"] is False and "learner code can read" in old["detail"]
        other = _register(client, "learner@example.com")
        assert client.get("/api/admin/status", headers=other).status_code == 403
    finally:
        recent_errors.clear()


def test_legal_details_are_public_and_list_only_the_services_in_use(client, monkeypatch):  # noqa: F811
    """/api/legal feeds the public Terms, Privacy, Refund and Contact pages: no sign-in needed, placeholders reported
    while the owner's details are missing, and the privacy policy only names outside services this copy uses."""
    from app.config import get_settings
    s = get_settings()
    for k in ("legal_name", "contact_email", "contact_address", "grievance_officer", "anthropic_api_key", "razorpay_key_id"):
        monkeypatch.setattr(s, k, "" if k not in ("anthropic_api_key", "razorpay_key_id") else None)
    client.cookies.clear()
    r = client.get("/api/legal")
    assert r.status_code == 200
    d = r.json()
    assert d["configured"] is False and set(d["missing"]) == {"LEGAL_NAME", "CONTACT_EMAIL", "CONTACT_ADDRESS"}
    assert d["services"]["payments"] is False and d["services"]["ai_explain"] is False

    monkeypatch.setattr(s, "legal_name", "Test Owner")
    monkeypatch.setattr(s, "contact_email", "support@example.com")
    monkeypatch.setattr(s, "contact_address", "1 Main Road, Chennai 600001")
    monkeypatch.setattr(s, "razorpay_key_id", "rzp_test_x")
    monkeypatch.setattr(s, "refund_days", -3)
    d = client.get("/api/legal").json()
    assert d["configured"] is True and d["missing"] == []
    assert d["grievance_officer"] == "Test Owner"          # falls back to the owner's name
    assert d["services"]["payments"] is True
    assert d["refund_days"] == 0                           # never negative
