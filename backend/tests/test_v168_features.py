"""v1.0.168: lesson feedback, certificate nudges, the all-access pass, referral codes and Admin → Sales."""
from datetime import UTC, datetime, timedelta

import pytest

from app import nudges, pricing
from app.content.loader import registry
from app.models import AccessPass, PassPlan, ReferralReward, User
from tests.test_pricing import (
    COURSE,
    _mods,
    _sig,
    _user,
    _xp,
    client,  # noqa: F401  (the fixture)
)

pytestmark = [pytest.mark.pricing, pytest.mark.enrollment]
PW = "forge-ahead-42"


def _plans(c):
    with c.Session() as s:                      # the migration seeds these; the test database is built from the models
        if s.get(PassPlan, "month") is None:
            s.add_all([PassPlan(slug="month", title="Monthly", days=30, price_paise=39_900, active=True),
                       PassPlan(slug="year", title="Yearly", days=365, price_paise=2_99_900, active=True)])
            s.commit()


def _pay(c, h, order):
    body = {"razorpay_order_id": order["order_id"], "razorpay_payment_id": "pay_" + order["order_id"],
            "razorpay_signature": _sig("test_secret", f"{order['order_id']}|pay_{order['order_id']}".encode())}
    r = c.post("/api/payments/verify", json=body, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- lesson feedback
def test_lesson_feedback_is_saved_changed_taken_back_and_reported(client):  # noqa: F811
    h, _ = _user(client, "fb@example.com")
    h2, _ = _user(client, "fb2@example.com")
    boss, _ = _user(client, "boss@example.com", "Boss")
    m1, _ = _mods()
    s1, s2 = m1.sections[0].slug, m1.sections[1].slug
    url = f"/api/topics/{COURSE}/modules/{m1.slug}/sections/{{}}/feedback"
    assert client.get(url.format(s1), headers=h).json() == {"helpful": None, "comment": ""}
    assert client.put(url.format(s1), json={"helpful": False, "comment": "  Too fast  "}, headers=h).json() == \
        {"helpful": False, "comment": "Too fast"}
    assert client.put(url.format(s1), json={"helpful": False}, headers=h2).status_code == 200
    assert client.put(url.format(s2), json={"helpful": True}, headers=h).status_code == 200
    assert client.put(url.format("nope"), json={"helpful": True}, headers=h).status_code == 404
    assert client.get("/api/admin/feedback", headers=h).status_code == 403
    rep = client.get("/api/admin/feedback", headers=boss).json()
    assert (rep["up"], rep["down"]) == (1, 2)
    worst = rep["lessons"][0]
    assert (worst["section"], worst["down"], worst["helpful_pct"]) == (s1, 2, 0)
    assert [c["text"] for c in worst["comments"]] == ["Too fast"]
    assert rep["lessons"][1]["section"] == s2
    # changing your mind replaces the answer; null takes it back
    client.put(url.format(s1), json={"helpful": True}, headers=h)
    assert client.get(url.format(s1), headers=h).json() == {"helpful": True, "comment": "Too fast"}
    client.put(url.format(s1), json={"helpful": None}, headers=h)
    rep = client.get(f"/api/admin/feedback?topic={COURSE}", headers=boss).json()
    assert (rep["up"], rep["down"]) == (1, 1)


# ---------------------------------------------------------------- certificate nudges
def _fake_progress(left_of=4, total=4, percent=60, exam_passed=False, cert=False):
    mods = [{"slug": f"m{i}", "title": f"Module {i}", "cleared": i < total - left_of, "unlocked": i <= total - left_of,
             "paywalled": False, "sections": [{"slug": "s", "title": "Lesson", "unlocked": True, "passed": False}],
             "project": None, "test": {"unlocked": False}} for i in range(total)]
    return {"slug": "py", "title": "Python", "modules": mods, "modules_total": total, "percent": percent,
            "exam": {"passed": exam_passed, "unlocked": left_of == 0, "certificate": {"code": "x"} if cert else None}}


def test_certificate_nudges_pick_courses_close_to_done():
    near = _fake_progress(left_of=2, total=6, percent=55)
    out = nudges.certificate_nudges({"py": near}, {"py"})
    assert out[0]["text"] == "You're 2 modules and the final exam from your Python certificate"
    assert out[0]["next"]["path"] == "/learn/py/m4/s"
    exam = _fake_progress(left_of=0, total=4, percent=95)
    assert nudges.certificate_nudges({"py": exam}, {"py"})[0]["text"].startswith("Only the final exam")
    assert nudges.certificate_nudges({"py": _fake_progress(left_of=5, total=8, percent=30)}, {"py"}) == []   # too early
    assert nudges.certificate_nudges({"py": _fake_progress(left_of=0, exam_passed=True, cert=True)}, {"py"}) == []
    assert nudges.certificate_nudges({"py": near}, set()) == []                                           # not enrolled


def test_dashboard_carries_the_nudges(client):  # noqa: F811
    h, _ = _user(client, "nudge@example.com")
    assert client.get("/api/me/dashboard", headers=h).json()["nudges"] == []


# ---------------------------------------------------------------- all-access pass
def test_a_pass_opens_every_course_and_buying_again_extends_it(client):  # noqa: F811
    _plans(client)
    h, uid = _user(client, "pass@example.com")
    _, m2 = _mods()
    lesson = f"/api/topics/{COURSE}/modules/{m2.slug}/sections/{m2.sections[0].slug}"
    client.post(f"/api/topics/{COURSE}/enroll", headers=h)
    assert client.get(lesson, headers=h).status_code == 402
    info = client.get("/api/pass", headers=h).json()
    assert [(p["slug"], p["price_paise"], p["final_paise"]) for p in info["plans"]] == [("month", 39900, 39900), ("year", 299900, 299900)]
    assert info["current"] is None and info["courses"] == len(registry.topics)
    assert client.post("/api/pass/checkout", json={"plan": "week"}, headers=h).status_code == 404
    r = client.post("/api/pass/checkout", json={"plan": "month"}, headers=h).json()
    assert r["order"]["amount"] == 39900 and client.created[-1] == 39900
    v = _pay(client, h, r["order"])
    assert v["kind"] == "pass" and v["title"] == "All-access pass · Monthly"
    _pay(client, h, r["order"])                                           # the browser and the webhook: still one pass
    assert client.get(lesson, headers=h).status_code != 402                # no paywall (module 1 must still come first)
    assert client.get(f"/api/topics/{COURSE}", headers=h).json()["modules"][1]["paywalled"] is False
    a = client.get(f"/api/topics/{COURSE}/access", headers=h).json()
    assert (a["unlocked"], a["method"]) == (True, "pass")
    cur = client.get("/api/pass", headers=h).json()["current"]
    assert cur["plan"] == "month" and cur["days_left"] in (29, 30)
    # buying again adds the days after the current pass
    r2 = client.post("/api/pass/checkout", json={"plan": "year"}, headers=h).json()
    _pay(client, h, r2["order"])
    with client.Session() as s:
        rows = s.query(AccessPass).filter_by(user_id=uid).order_by(AccessPass.id).all()
        assert len(rows) == 2
        assert abs((rows[1].starts_at - rows[0].ends_at).total_seconds()) < 2
    kinds = [p.get("kind") for p in client.get("/api/me/purchases", headers=h).json()]
    assert kinds.count("pass") == 2
    # when the passes end, the course locks again
    with client.Session() as s:
        for row in s.query(AccessPass).filter_by(user_id=uid):
            row.starts_at, row.ends_at = datetime.now(UTC) - timedelta(days=40), datetime.now(UTC) - timedelta(days=1)
        s.commit()
    assert client.get(lesson, headers=h).status_code == 402
    assert client.get("/api/pass", headers=h).json()["current"] is None


def test_admins_take_a_pass_back_and_later_ones_move_forward(client):  # noqa: F811
    _plans(client)
    h, uid = _user(client, "back@example.com")
    boss, _ = _user(client, "boss@example.com", "Boss")
    access, give = f"/api/admin/users/{uid}/access", f"/api/admin/users/{uid}/pass"
    paid = client.post("/api/pass/checkout", json={"plan": "month"}, headers=h).json()["order"]
    _pay(client, h, paid)
    client.post(give, json={"plan": "year"}, headers=boss)
    client.post(give, json={"plan": "month"}, headers=boss)
    first, year, last = client.get(access, headers=boss).json()["passes"]
    assert (first["paid"], year["paid"], first["ends_at"]) == (True, False, year["starts_at"])
    assert client.delete(f"{give}/{year['id']}", headers=h).status_code == 403
    # the mistaken year in the middle goes: the paid month is untouched, the last one follows it directly
    assert client.delete(f"{give}/{year['id']}", headers=boss).status_code == 200
    a, b = client.get(access, headers=boss).json()["passes"]
    assert a == first and (b["id"], b["starts_at"]) == (last["id"], first["ends_at"])
    days = lambda p: (datetime.fromisoformat(p["ends_at"]) - datetime.fromisoformat(p["starts_at"])).days  # noqa: E731
    assert days(b) == 30
    # the running one goes: the next starts now, and the course stays open
    client.delete(f"{give}/{first['id']}", headers=boss)
    (b,) = client.get(access, headers=boss).json()["passes"]
    assert abs(datetime.fromisoformat(b["starts_at"]) - datetime.now(UTC)) < timedelta(minutes=1) and days(b) == 30
    assert client.get("/api/pass", headers=h).json()["current"] is not None
    # the last one goes: no pass, the course locks, and a repeated payment notice doesn't bring it back
    assert client.delete(f"{give}/{b['id']}", headers=boss).json() == {"ends_at": None}
    assert client.delete(f"{give}/{b['id']}", headers=boss).status_code == 404
    _pay(client, h, paid)
    assert client.get("/api/pass", headers=h).json()["current"] is None
    assert client.get(f"/api/topics/{COURSE}", headers=h).json()["access"]["unlocked"] is False
    assert [p["ends_at"] <= datetime.now(UTC).isoformat() for p in client.get("/api/me/purchases", headers=h).json() if p.get("kind") == "pass"] == [True] * 3


def test_admins_set_pass_prices_and_give_passes(client):  # noqa: F811
    _plans(client)
    boss, _ = _user(client, "boss@example.com", "Boss")
    h, uid = _user(client, "gift@example.com")
    assert client.put("/api/admin/pass-plans/month", json={"price_rupees": 299, "active": True}, headers=h).status_code == 403
    assert client.put("/api/admin/pass-plans/month", json={"price_rupees": 299, "active": True}, headers=boss).json()["price_paise"] == 29900
    client.put("/api/admin/pass-plans/year", json={"price_rupees": 2999, "active": False}, headers=boss)
    assert [p["slug"] for p in client.get("/api/pass", headers=h).json()["plans"]] == ["month"]
    assert client.post("/api/pass/checkout", json={"plan": "year"}, headers=h).status_code == 404
    access = f"/api/admin/users/{uid}/access"
    before = client.get(access, headers=boss).json()
    assert before["pass_ends_at"] is None and [p["slug"] for p in before["pass_plans"]] == ["month", "year"]   # off sale too
    assert client.post(f"/api/admin/users/{uid}/pass", json={"plan": "month"}, headers=h).status_code == 403
    given = client.post(f"/api/admin/users/{uid}/pass", json={"plan": "month"}, headers=boss)
    assert given.status_code == 200
    assert client.get(access, headers=boss).json()["pass_ends_at"] == given.json()["ends_at"]
    with client.Session() as s:
        assert pricing.unlocked_topics(s, s.get(User, uid)) >= set(registry.topics)


# ---------------------------------------------------------------- referral codes
def test_referral_discount_and_reward(client):  # noqa: F811
    _plans(client)
    boss, _ = _user(client, "boss@example.com", "Boss")
    ha, a_id = _user(client, "asha@example.com", "Asha Rao")
    ref = client.get("/api/me/referrals", headers=ha).json()
    code = ref["code"]
    assert code.startswith("ASHA") and len(code) == 8 and ref["link"].endswith(f"/login?ref={code}")
    assert client.get("/api/me/referrals", headers=ha).json()["code"] == code                # made once
    # a friend signs up with the code (any case, spaces ignored); an unknown code is ignored
    r = client.post("/api/auth/register", json={"name": "Bala", "email": "bala@example.com", "password": PW, "adult": True,
                                                "referral": f" {code.lower()} "})
    hb = {"Authorization": f"Bearer {r.json()['access_token']}"}
    b_id = r.json()["user"]["id"]
    r = client.post("/api/auth/register", json={"name": "Chitra", "email": "chitra@example.com", "password": PW, "adult": True,
                                                "referral": "NOPE1234"})
    assert r.status_code == 201
    with client.Session() as s:
        assert s.get(User, b_id).referred_by_id == a_id
        assert s.get(User, r.json()["user"]["id"]).referred_by_id is None
    # the friend sees 10% off their first purchase (₹449 → ₹404); a coupon would replace it
    acc = client.get(f"/api/topics/{COURSE}/access", headers=hb).json()
    assert acc["referral"] == {"percent_off": 10, "discount_paise": 4500} and acc["final_paise"] == 40400
    assert client.get("/api/pass", headers=hb).json()["plans"][0]["final_paise"] == 35900
    order = client.post(f"/api/topics/{COURSE}/checkout", json={"coupon": ""}, headers=hb).json()["order"]
    assert order["amount"] == 40400
    _pay(client, hb, order)
    # the inviter gets 500 spendable XP, once
    _xp(client, a_id, 100)
    assert client.get("/api/me/stats", headers=ha).json()["xp_balance"] == 600
    s2 = client.get("/api/me/referrals", headers=ha).json()
    assert (s2["joined"], s2["bought"], s2["xp_earned"]) == (1, 1, 500)
    # the discount was for the first purchase only, and a second purchase gives no second reward
    assert client.get("/api/topics/dsa/access", headers=hb).json()["referral"] is None
    order2 = client.post("/api/pass/checkout", json={"plan": "month"}, headers=hb).json()["order"]
    assert order2["amount"] == 39900
    _pay(client, hb, order2)
    with client.Session() as s:
        assert s.query(ReferralReward).count() == 1
    # Admin → Sales sees it all
    sales = client.get("/api/admin/sales?days=30", headers=boss).json()
    assert sales["revenue_paise"] == 40400 + 39900 and sales["orders"] == 2 and len(sales["series"]) == 30
    assert {p["title"] for p in sales["products"]} == {registry.topic(COURSE).title, "All-access pass · Monthly"}
    assert sales["referrals"]["signed_up"] == 1 and sales["referrals"]["bought"] == 1 and sales["referrals"]["xp_given"] == 500
    assert sales["referrals"]["orders"] == 1 and sales["referrals"]["paise"] == 40400
    assert sum(d["paise"] for d in sales["series"]) == 80300
    assert client.get("/api/admin/sales", headers=hb).status_code == 403


def test_referrals_can_be_switched_off(client, monkeypatch):  # noqa: F811
    from app.config import get_settings
    ha, _ = _user(client, "off@example.com", "Off")
    code = client.get("/api/me/referrals", headers=ha).json()["code"]
    monkeypatch.setattr(get_settings(), "referrals", False)
    r = client.post("/api/auth/register", json={"name": "D", "email": "d@example.com", "password": PW, "adult": True, "referral": code})
    with client.Session() as s:
        assert s.get(User, r.json()["user"]["id"]).referred_by_id is None
    assert client.get("/api/me/referrals", headers=ha).json()["code"] is None
