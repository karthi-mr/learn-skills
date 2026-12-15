"""Project hints bought with XP: in order, charged once, kept, refused without enough XP — written by Claude when the
API is on (the learner's code goes in the prompt), from the check itself when it isn't."""
from types import SimpleNamespace

import httpx

from app import explain, project_hints
from app.config import get_settings
from app.content.loader import registry
from app.models import ProjectHint, QuizAttempt
from tests.test_pricing import _user, client  # noqa: F401  (the fixture)

TOPIC = "python"


def _ready(c, uid, extra_xp=0):
    """Pass every section quiz of module 1 (the project opens), plus `extra_xp` more XP on top."""
    m = registry.topic(TOPIC).modules[0]
    with c.Session() as s:
        for sec in m.sections:
            n = len(sec.quiz)
            s.add(QuizAttempt(user_id=uid, topic_slug=TOPIC, module_slug=m.slug, section_slug=sec.slug, score=n, total=n))
        if extra_xp:
            s.add(QuizAttempt(user_id=uid, topic_slug="git", module_slug=registry.topic("git").modules[0].slug,
                              section_slug=registry.topic("git").modules[0].sections[0].slug, score=extra_xp // 10,
                              total=extra_xp // 10))
        s.commit()
    return m, m.project.criteria[0]["id"]


def _url(m, what):
    return f"/api/topics/{TOPIC}/modules/{m.slug}/project/{what}"


def test_hints_are_bought_in_order_charged_once_and_kept(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    h, uid = _user(client, "hints@example.com")
    m, crit = _ready(client, uid)
    start = client.get(_url(m, "hints"), headers=h).json()
    assert start["ai"] is False and start["hints"] == {} and start["costs"] == {"1": 5, "2": 10, "3": 20}
    balance = start["balance"]

    assert client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 2}, headers=h).status_code == 409
    r = client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 1, "message": "expected 3, got 2"}, headers=h)
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["balance"] == balance - 5 and got["hints"][crit][0]["level"] == 1 and got["hints"][crit][0]["source"] == "guide"
    assert m.project.criteria[0]["title"] in got["hints"][crit][0]["text"]
    # the same hint again is free
    again = client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 1}, headers=h).json()
    assert again["balance"] == balance - 5 and len(again["hints"][crit]) == 1
    for level in (2, 3):
        assert client.post(_url(m, "hint"), json={"criterion_id": crit, "level": level}, headers=h).status_code == 200
    final = client.get(_url(m, "hints"), headers=h).json()
    assert final["balance"] == balance - 35 and [x["level"] for x in final["hints"][crit]] == [1, 2, 3]
    assert "```" in final["hints"][crit][2]["text"]                  # level 3 without Claude: the exact check
    assert client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 4}, headers=h).status_code == 422
    assert client.post(_url(m, "hint"), json={"criterion_id": "nope", "level": 1}, headers=h).status_code == 404
    # the spend shows in the learner's stats like a course unlock does
    stats = client.get("/api/me/stats", headers=h).json()
    assert stats["xp_spent"] == 35


def test_not_enough_xp_and_locked_projects(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    h, uid = _user(client, "poor@example.com")
    m = registry.topic(TOPIC).modules[0]
    crit = m.project.criteria[0]["id"]
    assert client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 1}, headers=h).status_code == 403   # locked
    _ready(client, uid)
    with client.Session() as s:                           # spend it all elsewhere
        bal = client.get(_url(m, "hints"), headers=h).json()["balance"]
        s.add(ProjectHint(user_id=uid, topic_slug="git", module_slug="x", criterion_id="y", level=1, xp_spent=bal - 3,
                          source="guide", text="."))
        s.commit()
    r = client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 1}, headers=h)
    assert r.status_code == 402 and "costs 5 XP" in r.json()["detail"]


def test_with_claude_the_code_goes_in_and_nothing_is_charged_on_failure(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "sk-test")
    sent = []

    def create(**kw):
        sent.append(kw)
        return SimpleNamespace(stop_reason="end_turn", model="claude-opus-5-5",
                               content=[SimpleNamespace(type="text", text="Look at what `add` **returns**.")])

    monkeypatch.setattr(explain, "_client", lambda: SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=create))))
    h, uid = _user(client, "ai@example.com")
    m, crit = _ready(client, uid)
    files = {m.project.entrypoint: "def add(a, b):\n    print(a + b)\n"}
    r = client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 1, "files": files, "message": "got None"}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["hints"][crit][0] == {"level": 1, "name": "A nudge", "text": "Look at what `add` **returns**.", "xp": 5, "source": "ai"}
    prompt = sent[0]["messages"][0]["content"]
    assert "print(a + b)" in prompt and "got None" in prompt and "level 1 hint" in prompt
    assert "Never write the complete solution" in sent[0]["system"]
    # level 2 is told what level 1 said
    client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 2, "files": files}, headers=h)
    assert "<earlier_hint level=\"1\">" in sent[1]["messages"][0]["content"]

    def broken(**kw):
        raise explain.anthropic.APIConnectionError(request=httpx.Request("POST", "https://api.anthropic.com/v1/messages"))

    monkeypatch.setattr(explain, "_client", lambda: SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=broken))))
    before = client.get(_url(m, "hints"), headers=h).json()["balance"]
    r = client.post(_url(m, "hint"), json={"criterion_id": crit, "level": 3, "files": files}, headers=h)
    assert r.status_code == 503
    after = client.get(_url(m, "hints"), headers=h).json()
    assert after["balance"] == before and len(after["hints"][crit]) == 2


def test_costs_are_what_the_page_says():
    assert project_hints.COST == {1: 5, 2: 10, 3: 20} and project_hints.LEVELS == 3
