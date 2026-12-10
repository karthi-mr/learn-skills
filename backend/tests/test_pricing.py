"""Course prices: module 1 free, unlock by paying (Razorpay), with XP or with a coupon; admin prices and coupons."""
import hashlib
import hmac
import json
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import mailer, payments, pricing
from app.config import get_settings
from app.content.loader import registry
from app.db import Base, get_db
from app.main import app
from app.models import CourseUnlock, PaymentOrder, QuizAttempt, User
from app.ratelimit import limiter

pytestmark = [pytest.mark.pricing, pytest.mark.enrollment]
COURSE = "python"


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
    monkeypatch.setattr(mailer, "send", lambda *a, **k: None)
    s = get_settings()
    monkeypatch.setattr(s, "admin_emails", "boss@example.com")
    monkeypatch.setattr(s, "razorpay_key_id", "rzp_test_key")
    monkeypatch.setattr(s, "razorpay_key_secret", "test_secret")
    monkeypatch.setattr(s, "razorpay_webhook_secret", "hook_secret")
    orders = iter(f"order_{i}" for i in range(100))
    created = []
    monkeypatch.setattr(payments, "create_order", lambda amount, receipt, notes: created.append(amount) or next(orders))
    c = TestClient(app)
    c.Session, c.created = Session, created
    yield c
    app.dependency_overrides.clear()


def _user(c, email, name="Learner"):
    r = c.post("/api/auth/register", json={"name": name, "email": email, "password": "forge-ahead-42", "adult": True})
    assert r.status_code == 201
    uid = r.json()["user"]["id"]
    with c.Session() as s:                                  # confirmed (admins must be)
        s.get(User, uid).email_verified_at = datetime.now(UTC)
        s.commit()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, uid


def _mods():
    t = registry.topic(COURSE)
    return t.modules[0], t.modules[1]


def _xp(c, uid, points):
    """Give a learner `points` XP: one quiz section scored points/10 (best score × 10 = XP)."""
    m1, _ = _mods()
    with c.Session() as s:
        s.add(QuizAttempt(user_id=uid, topic_slug=COURSE, module_slug=m1.slug, section_slug=m1.sections[0].slug,
                          score=points // 10, total=points // 10))
        s.commit()


def _sig(secret, msg):
    return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()


def test_module_one_is_free_and_the_rest_needs_an_unlock(client):
    h, _ = _user(client, "ann@example.com")
    m1, m2 = _mods()
    client.post(f"/api/topics/{COURSE}/enroll", headers=h)
    base = f"/api/topics/{COURSE}/modules"
    assert client.get(f"{base}/{m1.slug}/sections/{m1.sections[0].slug}", headers=h).status_code == 200
    assert client.get(f"{base}/{m1.slug}/sections/{m1.sections[0].slug}/quiz", headers=h).status_code == 200
    r = client.get(f"{base}/{m2.slug}/sections/{m2.sections[0].slug}", headers=h)
    assert r.status_code == 402 and "module 1 is a free preview" in r.json()["detail"] and "₹449" in r.json()["detail"]
    assert client.get(f"/api/topics/{COURSE}/exam", headers=h).status_code == 402
    t = client.get(f"/api/topics/{COURSE}", headers=h).json()
    assert t["access"] == {"unlocked": False, "free": False, "price_paise": 44900, "xp_cost": 7500}
    assert [m["paywalled"] for m in t["modules"][:2]] == [False, True]
    a = client.get(f"/api/topics/{COURSE}/access", headers=h).json()
    assert (a["price_paise"], a["xp_cost"], a["xp_balance"], a["unlocked"], a["payments_enabled"]) == (44900, 7500, 0, False, True)


def test_unlock_with_xp_spends_the_balance_not_the_level(client):
    h, uid = _user(client, "xp@example.com")
    r = client.post(f"/api/topics/{COURSE}/unlock/xp", headers=h)
    assert r.status_code == 400 and "You need 7,500 more XP" in r.json()["detail"]
    _xp(client, uid, 8000)
    level_before = client.get("/api/me/stats", headers=h).json()
    assert level_before["xp_balance"] == 8000
    r = client.post(f"/api/topics/{COURSE}/unlock/xp", headers=h)
    assert r.status_code == 200 and r.json()["xp_balance"] == 500
    stats = client.get("/api/me/stats", headers=h).json()
    assert (stats["xp"], stats["level"], stats["xp_spent"], stats["xp_balance"]) == (8000, level_before["level"], 7500, 500)
    assert client.post(f"/api/topics/{COURSE}/unlock/xp", headers=h).status_code == 409        # already yours
    _, m2 = _mods()
    assert client.get(f"/api/topics/{COURSE}/modules/{m2.slug}/sections/{m2.sections[0].slug}", headers=h).status_code != 402  # paywall gone (403 = finish module 1 first)
    assert client.post("/api/topics/dsa/unlock/xp", headers=h).status_code == 400               # 10,000 XP; 500 left
    purchases = client.get("/api/me/purchases", headers=h).json()
    assert purchases[0]["method"] == "xp" and purchases[0]["xp_spent"] == 7500


def test_imported_scores_cannot_buy_courses(client):
    h, _ = _user(client, "import@example.com")
    m1, _ = _mods()
    data = {"profile": {"name": "x"}, "quiz_attempts": [
        {"topic_slug": COURSE, "module_slug": m1.slug, "section_slug": s.slug, "score": 10, "total": 10,
         "answers": {}, "created_at": "2026-01-01T00:00:00+00:00"} for s in m1.sections]}
    r = client.post("/api/auth/import", content=json.dumps(data), headers=h)
    assert r.status_code == 200 and r.json()["xp_imported"] > 0
    stats = client.get("/api/me/stats", headers=h).json()
    assert stats["xp"] == r.json()["xp_imported"] and stats["xp_balance"] == 0          # counts for the level only
    data["course_unlocks"] = [{"topic_slug": COURSE, "method": "admin", "amount_paise": 0, "xp_spent": 0}]
    assert "course_unlocks" in client.post("/api/auth/import", content=json.dumps(data), headers=h).json()["not_imported"]
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["unlocked"] is False


def test_percent_coupons_also_take_xp_off(client):
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, uid = _user(client, "xpcoupon@example.com")
    client.post("/api/admin/coupons", headers=boss, json={"code": "SAVE80", "percent_off": 80})
    client.post("/api/admin/coupons", headers=boss, json={"code": "FREE100", "percent_off": 100})
    client.post("/api/admin/coupons", headers=boss, json={"code": "FLAT50", "amount_off_rupees": 50})
    a = client.get(f"/api/topics/{COURSE}/access?coupon=save80", headers=h).json()
    assert (a["final_paise"], a["final_xp"], a["coupon"]["discount_xp"]) == (9000, 1500, 6000)    # ₹449 → ₹90, 7,500 → 1,500 XP
    a = client.get(f"/api/topics/{COURSE}/access?coupon=FLAT50", headers=h).json()
    assert (a["final_xp"], a["coupon"]["discount_xp"]) == (7500, 0)          # a rupee amount has no XP equivalent

    r = client.post(f"/api/topics/{COURSE}/unlock/xp", json={"coupon": "SAVE80"}, headers=h)
    assert r.status_code == 400 and "1,500 more XP" in r.json()["detail"]
    _xp(client, uid, 2000)
    r = client.post(f"/api/topics/{COURSE}/unlock/xp", json={"coupon": "SAVE80"}, headers=h)
    assert r.status_code == 200 and (r.json()["method"], r.json()["xp_spent"], r.json()["xp_balance"]) == ("xp", 1500, 500)
    assert client.get("/api/topics/dsa/access?coupon=SAVE80", headers=h).json()["coupon"]["message"] == "You've already used this coupon."

    r = client.post("/api/topics/dsa/unlock/xp", json={"coupon": "FREE100"}, headers=h)          # 100%: no XP spent
    assert r.status_code == 200 and (r.json()["method"], r.json()["xp_spent"], r.json()["xp_balance"]) == ("coupon", 0, 500)
    assert client.post("/api/topics/react/unlock/xp", headers=h).status_code == 400               # no coupon: full price


def test_coupons_from_the_admin(client):
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, _ = _user(client, "learner@example.com")
    other, _ = _user(client, "other@example.com")
    new = lambda **kw: client.post("/api/admin/coupons", headers=boss, json={"code": "x", **kw})  # noqa: E731
    assert client.post("/api/admin/coupons", headers=h, json={"code": "FREE100", "percent_off": 100}).status_code == 403
    assert new(code="bad code!", percent_off=10).status_code == 400
    assert new(code="BOTH", percent_off=10, amount_off_rupees=5).status_code == 422
    assert new(code="FREE100", percent_off=100, topic_slug=COURSE, max_uses=1).status_code == 201
    assert new(code="free100", percent_off=50).status_code == 409                       # codes ignore case
    assert new(code="FLAT100", amount_off_rupees=100).status_code == 201
    assert new(code="OLD", percent_off=10, valid_until=str(date.today() - timedelta(days=2))).status_code == 422

    q = client.get(f"/api/topics/{COURSE}/access?coupon=flat100", headers=h).json()
    assert q["coupon"]["valid"] and q["final_paise"] == 34900 and q["coupon"]["message"] == "₹100 off every course"
    q = client.get("/api/topics/dsa/access?coupon=FREE100", headers=h).json()
    assert not q["coupon"]["valid"] and "for Python" in q["coupon"]["message"]
    assert client.get(f"/api/topics/{COURSE}/access?coupon=NOPE", headers=h).json()["coupon"]["message"] == "This coupon code isn't valid."

    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": "free100"}, headers=h)
    assert r.json() == {"unlocked": True, "method": "coupon"} and client.created == []     # no payment needed
    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": "FREE100"}, headers=other)
    assert r.status_code == 400 and r.json()["detail"] == "This coupon has been used up."
    coupons = {c["code"]: c for c in client.get("/api/admin/coupons", headers=boss).json()}
    assert (coupons["FREE100"]["uses"], coupons["FREE100"]["state"]) == (1, "used up")
    assert client.delete(f"/api/admin/coupons/{coupons['FREE100']['id']}", headers=boss).status_code == 409
    assert client.patch(f"/api/admin/coupons/{coupons['FLAT100']['id']}", json={"active": False}, headers=boss).json()["state"] == "off"
    assert client.get(f"/api/topics/{COURSE}/access?coupon=FLAT100", headers=other).json()["coupon"]["valid"] is False
    assert client.delete(f"/api/admin/coupons/{coupons['FLAT100']['id']}", headers=boss).status_code == 204


def test_razorpay_payment_with_a_coupon(client):
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, uid = _user(client, "payer@example.com", "Payer")
    client.post("/api/admin/coupons", headers=boss, json={"code": "HALF", "percent_off": 50})
    r = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": "HALF"}, headers=h).json()
    assert r["unlocked"] is False and client.created == [22400]                    # ₹449 − 50%: ₹225 off (rounded for the learner), pay ₹224
    order = r["order"]
    assert (order["key"], order["amount"], order["currency"], order["prefill"]["email"]) == ("rzp_test_key", 22400, "INR", "payer@example.com")
    good = {"razorpay_order_id": order["order_id"], "razorpay_payment_id": "pay_1",
            "razorpay_signature": _sig("test_secret", f"{order['order_id']}|pay_1".encode())}
    bad = {**good, "razorpay_signature": "0" * 64}
    assert client.post("/api/payments/verify", json=bad, headers=h).status_code == 400
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["unlocked"] is False
    r = client.post("/api/payments/verify", json=good, headers=h)
    assert r.status_code == 200 and r.json()["receipt"].startswith("SF-")
    assert client.post("/api/payments/verify", json=good, headers=h).status_code == 200        # twice is fine
    p = client.get("/api/me/purchases", headers=h).json()[0]
    assert (p["method"], p["amount_paise"], p["discount_paise"], p["payment_id"]) == ("paid", 22400, 22500, "pay_1")
    # the coupon was used by paying
    assert client.get("/api/topics/dsa/access?coupon=HALF", headers=h).json()["coupon"]["message"] == "You've already used this coupon."
    o = client.get("/api/admin/overview", headers=boss).json()
    assert (o["revenue_paise"], o["sales"], o["unlocks_by_method"]) == (22400, 1, {"paid": 1})
    pay = client.get("/api/admin/payments", headers=boss).json()
    assert pay["total"] == 1 and pay["payments"][0]["coupon"] == "HALF" and pay["payments"][0]["email"] == "payer@example.com"
    # someone else can't claim this order
    stranger, _ = _user(client, "stranger@example.com")
    assert client.post("/api/payments/verify", json=good, headers=stranger).status_code == 404
    # deleting the account keeps the sale on record
    client.request("DELETE", "/api/auth/me", json={"password": "forge-ahead-42", "confirm": "DELETE"}, headers=h)
    with client.Session() as s:
        row = s.scalar(select(PaymentOrder))
        assert row.user_id is None and row.status == "paid" and row.email == "payer@example.com"
        assert s.scalar(select(CourseUnlock).where(CourseUnlock.user_id == uid)) is None


def test_webhook_unlocks_when_the_browser_closed(client):
    h, _ = _user(client, "closed@example.com")
    order_id = client.post(f"/api/topics/{COURSE}/checkout", json={}, headers=h).json()["order"]["order_id"]
    event = lambda amount: json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {  # noqa: E731
        "id": "pay_9", "order_id": order_id, "amount": amount}}}}).encode()
    hook = lambda body, sig: client.post("/api/payments/razorpay/webhook", content=body,  # noqa: E731
                                         headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"})
    assert hook(event(44900), "nope").status_code == 400
    assert hook(event(100), _sig("hook_secret", event(100))).json().get("ignored") is True        # wrong amount
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["unlocked"] is False
    assert hook(event(44900), _sig("hook_secret", event(44900))).json() == {"ok": True}
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["method"] == "paid"
    assert hook(event(44900), _sig("hook_secret", event(44900))).json() == {"ok": True}           # again: no change


def test_admin_prices_free_courses_and_access(client, monkeypatch):
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, uid = _user(client, "kid@example.com")
    prices = {p["slug"]: p for p in client.get("/api/admin/pricing", headers=boss).json()}
    assert len(prices) == len(registry.topics)
    assert (prices["python"]["price_paise"], prices["dsa"]["price_paise"], prices["sql-postgres"]["price_paise"]) == (44900, 59900, 24900)
    assert all(100_00 <= p["price_paise"] <= 1000_00 and p["xp_cost"] > 0 for p in prices.values())
    assert client.put(f"/api/admin/pricing/{COURSE}", json={"price_rupees": 0, "xp_cost": 0}, headers=h).status_code == 403
    client.put(f"/api/admin/pricing/{COURSE}", json={"price_rupees": 0, "xp_cost": 0}, headers=boss)   # free for all
    _, m2 = _mods()
    client.post(f"/api/topics/{COURSE}/enroll", headers=h)
    assert client.get(f"/api/topics/{COURSE}/modules/{m2.slug}/sections/{m2.sections[0].slug}", headers=h).status_code != 402  # paywall gone (403 = finish module 1 first)
    assert client.post(f"/api/topics/{COURSE}/checkout", json={}, headers=h).status_code == 409
    assert client.delete(f"/api/admin/pricing/{COURSE}", headers=boss).json()["price_paise"] == 44900
    assert client.get(f"/api/topics/{COURSE}/modules/{m2.slug}/sections/{m2.sections[0].slug}", headers=h).status_code == 402
    # give it, then take it back (XP spent on a course comes back when it's taken away)
    assert client.post(f"/api/admin/users/{uid}/access/{COURSE}", headers=boss).json()["unlocked"] is True
    acc = {c["slug"]: c for c in client.get(f"/api/admin/users/{uid}/access", headers=boss).json()["courses"]}
    assert acc[COURSE]["method"] == "admin" and acc["dsa"]["unlocked"] is False
    client.delete(f"/api/admin/users/{uid}/access/{COURSE}", headers=boss)
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["unlocked"] is False
    # payments off (no keys): a clear message, XP and coupons still work
    monkeypatch.setattr(get_settings(), "razorpay_key_id", None)
    monkeypatch.setattr(payments, "create_order", payments.__dict__["create_order"])
    assert client.get(f"/api/topics/{COURSE}/access", headers=h).json()["payments_enabled"] is False


def test_prices_are_whole_rupees_and_sensible():
    registry.load(get_settings().content_dir)
    for slug, topic in registry.topics.items():
        p = pricing.default_price(topic)
        assert p.price_paise % 100 == 0 and 199_00 <= p.price_paise <= 699_00, slug
        assert 3_000 <= p.xp_cost <= 12_000, slug
    assert pricing.rupees(44900) == "₹449" and pricing.rupees(22450) == "₹224.50"


def test_featured_offers_and_the_next_xp_unlock(client):
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, uid = _user(client, "offers@example.com")
    new = lambda **kw: client.post("/api/admin/coupons", headers=boss, json=kw).json()  # noqa: E731
    launch = new(code="LAUNCH20", percent_off=20, featured=True)
    py = new(code="PYFREE", percent_off=100, topic_slug=COURSE, featured=True, max_uses=1)
    new(code="SECRET50", percent_off=50)                                       # not featured: never shown
    assert launch["featured"] is True
    o = client.get("/api/me/offers", headers=h).json()
    assert {x["code"] for x in o["offers"]} == {"LAUNCH20", "PYFREE"}
    assert next(x for x in o["offers"] if x["code"] == "PYFREE")["topic_slug"] == COURSE
    # once used (by anyone, for a 1-use coupon) or switched off, it's no longer offered
    other, _ = _user(client, "other@example.com")
    client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": "PYFREE"}, headers=other)
    client.patch(f"/api/admin/coupons/{launch['id']}", json={"featured": False}, headers=boss)
    assert client.get("/api/me/offers", headers=h).json()["offers"] == []
    assert client.patch(f"/api/admin/coupons/{py['id']}", json={"active": False}, headers=boss).json()["featured"] is True

    # the XP nudge: enrolled courses first, then the cheapest to reach
    nxt = client.get("/api/me/offers", headers=h).json()
    assert nxt["xp_balance"] == 0 and nxt["next_xp_unlock"]["xp_cost"] == 4_000 and nxt["xp_affordable"] == 0
    client.post("/api/topics/dsa/enroll", headers=h)
    _xp(client, uid, 3000)
    nxt = client.get("/api/me/offers", headers=h).json()
    assert nxt["next_xp_unlock"] == {"slug": "dsa", "title": registry.topic("dsa").title, "xp_cost": 10_000,
                                     "xp_needed": 7_000, "enrolled": True, "price_paise": 59900}
    _xp(client, uid, 12000)            # a better score in the same section: 12,000 XP now
    nxt = client.get("/api/me/offers", headers=h).json()
    assert nxt["next_xp_unlock"]["xp_needed"] == 0 and nxt["xp_affordable"] > 0


def test_admins_have_every_paid_course_open_without_unlocking(client):
    """An admin (confirmed email on ADMIN_EMAILS) can open every course, its exam and the search text, with no
    unlock row and no payment; a learner still hits the paywall, and so does an admin email that isn't confirmed."""
    _, m2 = _mods()
    lesson = f"/api/topics/{COURSE}/modules/{m2.slug}/sections/{m2.sections[0].slug}"
    boss, boss_id = _user(client, "boss@example.com", "Boss")
    learner, _ = _user(client, "learner@example.com")
    for h in (boss, learner):
        client.post(f"/api/topics/{COURSE}/enroll", headers=h)

    assert client.get(lesson, headers=learner).status_code == 402
    assert client.get(lesson, headers=boss).status_code != 402          # 403 = finish module 1 first, not a paywall
    assert client.get(f"/api/topics/{COURSE}/exam", headers=boss).status_code != 402
    access = client.get(f"/api/topics/{COURSE}/access", headers=boss).json()
    assert access["unlocked"] is True and access["method"] == "admin"
    assert client.post(f"/api/topics/{COURSE}/checkout", headers=boss, json={}).status_code == 409   # nothing to buy
    hits = client.get("/api/search", params={"q": "decorator", "topic": COURSE}, headers=boss).json()["results"]
    assert hits and not any(h["paywalled"] for h in hits)
    with client.Session() as s:
        assert s.scalars(select(CourseUnlock).where(CourseUnlock.user_id == boss_id)).first() is None

    with client.Session() as s:                                         # an unconfirmed admin email isn't an admin
        s.get(User, boss_id).email_verified_at = None
        s.commit()
    assert client.get(lesson, headers=boss).status_code == 402
