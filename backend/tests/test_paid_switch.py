"""Admin → Overview → Paid courses: off by default (everything free); on, the prices apply."""
import pytest

from app.content.loader import registry
from tests.test_pricing import COURSE, _mods, _user, client  # noqa: F401

pytestmark = [pytest.mark.pricing, pytest.mark.enrollment, pytest.mark.paid_switch]
SWITCH = "/api/admin/paid-courses"


def _lesson(c, h, module, topic=COURSE):
    return c.get(f"/api/topics/{topic}/modules/{module.slug}/sections/{module.sections[0].slug}", headers=h).status_code


def _access(c, h, topic=COURSE):
    return c.get(f"/api/topics/{topic}/access", headers=h).json()


def test_every_course_is_free_by_default(client):  # noqa: F811
    h, _ = _user(client, "a@example.com")
    boss, _ = _user(client, "boss@example.com")
    m1, m2 = _mods()
    client.post(f"/api/topics/{COURSE}/enroll", headers=h)
    a = _access(client, h)
    assert a["free"] and a["unlocked"] and a["price_paise"] == 0
    assert _lesson(client, h, m1) == 200
    assert _lesson(client, h, m2) != 402                       # not behind the paywall (it opens in order)
    assert all(c["free"] for c in client.get("/api/catalog").json())
    # nothing can be sold, and nothing is offered
    assert client.post(f"/api/topics/{COURSE}/checkout", json={}, headers=h).status_code == 409
    assert client.post(f"/api/topics/{COURSE}/unlock/xp", headers=h).status_code == 409
    assert client.post("/api/pass/checkout", json={"plan": "month"}, headers=h).status_code == 409
    p = client.get("/api/pass", headers=h).json()
    assert p["all_free"] and p["plans"] == []
    assert client.get("/api/me/referrals", headers=h).json()["code"] is None
    offers = client.get("/api/me/offers", headers=h).json()
    assert offers["offers"] == [] and offers["next_xp_unlock"] is None
    # the admin still sees the prices that would apply
    assert all(r["price_paise"] > 0 for r in client.get("/api/admin/pricing", headers=boss).json())


def test_the_project_starter_locks_only_while_courses_are_paid(client):  # noqa: F811
    h, _ = _user(client, "a@example.com")
    boss, _ = _user(client, "boss@example.com")
    client.put(SWITCH, json={"paid": True}, headers=boss)
    client.post(f"/api/topics/{COURSE}/enroll", headers=h)
    base = f"/api/topics/{COURSE}/modules/{_mods()[1].slug}/project"
    body = client.get(base, headers=h).json()
    assert body["brief"] and body["starter_locked"] and body["starter"] is None and not body["starter_files"]
    assert client.get(f"{base}/starter", headers=h).status_code == 402
    client.put(SWITCH, json={"paid": False}, headers=boss)
    assert not client.get(base, headers=h).json()["starter_locked"]
    assert client.get(f"{base}/starter", headers=h).status_code == 200


def test_only_admins_can_switch(client):  # noqa: F811
    h, _ = _user(client, "a@example.com")
    assert client.get(SWITCH, headers=h).status_code == 403
    assert client.put(SWITCH, json={"paid": True}, headers=h).status_code == 403
    client.cookies.clear()
    assert client.put(SWITCH, json={"paid": True}).status_code == 401
    assert _access(client, h)["free"]


def test_turning_prices_on_and_off(client):  # noqa: F811
    early, _ = _user(client, "early@example.com")
    late, _ = _user(client, "late@example.com")
    boss, _ = _user(client, "boss@example.com")
    _, m2 = _mods()
    client.post(f"/api/topics/{COURSE}/enroll", headers=early)
    assert client.get(SWITCH, headers=boss).json() == {"paid": False, "joined_free": 1, "payments_enabled": True}
    r = client.put(SWITCH, json={"paid": True}, headers=boss).json()
    assert r["paid"] and r["kept"] == 1
    assert client.put(SWITCH, json={"paid": True}, headers=boss).json()["kept"] == 0     # again: no change

    # enrolled while free: that course stays theirs, others cost money
    a = _access(client, early)
    assert a["unlocked"] and not a["free"] and a["method"] == "legacy"
    assert not _access(client, early, "dsa")["unlocked"]
    # enrolled after: asked to pay
    client.post(f"/api/topics/{COURSE}/enroll", headers=late)
    assert _lesson(client, late, m2) == 402
    assert _access(client, late)["price_paise"] > 0
    assert "order" in client.post(f"/api/topics/{COURSE}/checkout", json={}, headers=late).json()
    assert not all(c["free"] for c in client.get("/api/catalog").json())

    # off again: free for everyone
    client.put(SWITCH, json={"paid": False}, headers=boss)
    assert _access(client, late)["free"] and _lesson(client, late, m2) != 402
    # and back on: an enrollment from the paid time (module 1 only) isn't given away, a new free one is
    client.post("/api/topics/dsa/enroll", headers=late)
    assert client.put(SWITCH, json={"paid": True}, headers=boss).json()["kept"] == 1
    assert not _access(client, late)["unlocked"] and _access(client, late, "dsa")["unlocked"]
    log = client.get("/api/admin/activity", headers=boss)
    if log.status_code == 200:
        assert "price.mode" in log.text
    assert registry.topic("dsa")
