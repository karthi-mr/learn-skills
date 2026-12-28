"""v1.0.188: public profiles (/u/<handle>)."""
import pytest

from app import public_profile
from app.config import get_settings
from app.content.loader import registry
from app.models import AdminAction, Certificate, ProjectSubmission, PublicProfile, QuizAttempt, User
from tests.test_account import client  # noqa: F401  (the fixture)
from tests.test_v166_features import PASSWORD, _user, no_2fa  # noqa: F401  (no_2fa is a fixture)

ME = "/api/me/public-profile"


def _course():
    """A course with at least two projects, and its first two modules that have one (loaded by the client fixture)."""
    topic = next(t for t in registry.topics.values() if len([m for m in t.modules if m.project]) >= 2)
    return topic, [m for m in topic.modules if m.project][:2]


def _save(c, h, handle="lee-learner", **more):
    return c.put(ME, json={"handle": handle, "public": True, **more}, headers=h)


def _results(c, email="learner@example.com"):
    topic, (first, second) = _course()
    with c.Session() as db:
        uid = db.query(User).filter_by(email=email).one().id
        mark = first.project.pass_mark
        for module, score, imported in ((first, mark - 1, False), (first, mark, False), (first, 100, False), (second, 100, True)):
            db.add(ProjectSubmission(user_id=uid, topic_slug=topic.slug, module_slug=module.slug, filename="secret.py", score=score,
                                     results={}, imported=imported))
        s = first.sections[0].slug
        db.add(QuizAttempt(user_id=uid, topic_slug=topic.slug, module_slug=first.slug, section_slug=s, score=8, total=10, answers={}))
        db.add(QuizAttempt(user_id=uid, topic_slug=topic.slug, module_slug=first.slug, section_slug=s, score=10, total=10, answers={},
                           imported=True))
        db.add(Certificate(code="CERT1", user_id=uid, topic_slug=topic.slug, name="Lee", exam_score=9, exam_total=10, details={}))
        db.commit()


def test_a_profile_is_off_until_it_is_turned_on(client):  # noqa: F811
    h = _user(client)
    before = client.get(ME, headers=h).json()
    assert (before["saved"], before["public"], before["handle"]) == (False, False, "lee-learner")      # from the name, not the email
    assert client.get("/api/profiles/lee-learner").status_code == 404
    assert client.get(f"{ME}/preview", headers=h).status_code == 404
    assert client.put(ME, json={"handle": "Lee-Learner", "public": False}, headers=h).json()["handle"] == "lee-learner"
    off = client.get("/api/profiles/lee-learner")
    never = client.get("/api/profiles/nobody-here")
    assert client.get(f"{ME}/preview", headers=h).json()["name"] == "Lee Learner"
    assert _save(client, h).json()["public"] is True
    r = client.get("/api/profiles/LEE-learner")
    assert r.status_code == 200 and r.headers["x-robots-tag"] == "noindex" and r.headers["cache-control"] == "no-store"
    with client.Session() as db:
        db.query(PublicProfile).one().hidden_at = db.query(User).one().created_at
        db.commit()
    hidden = client.get("/api/profiles/lee-learner")
    assert [(x.status_code, x.json(), x.headers["x-robots-tag"]) for x in (off, hidden)] == [(404, never.json(), "noindex")] * 2
    client.cookies.clear()
    assert client.put(ME, json={"handle": "x-y-z", "public": True}).status_code == 401


def test_it_shows_checked_results_and_nothing_private(client):  # noqa: F811
    h = _user(client)
    _results(client)
    topic, (first, _) = _course()
    _save(client, h, bio=" Hello\n there ", link="github.com/lee")
    p = client.get("/api/profiles/lee-learner").json()
    assert set(p) == {"handle", "name", "bio", "link", "certificates", "projects", "badges"}
    assert (p["name"], p["bio"], p["link"]) == ("Lee Learner", "Hello there", "https://github.com/lee")
    (cert,), (project,) = p["certificates"], p["projects"]
    assert (cert["kind"], cert["code"], cert["title"], cert["exam_percent"]) == ("course", "CERT1", topic.title, 90)
    assert set(project) == {"title", "course", "score", "finished_at"}                       # the imported project is left out
    assert (project["title"], project["score"]) == (first.project.title, 100)
    ids = {b["id"] for b in p["badges"]}
    assert {"first-quiz", "first-project", "perfect-project", "certified"} <= ids and "perfect-quiz" not in ids      # that one was imported
    assert not ids & public_profile.UNCHECKED_BADGES
    text = client.get("/api/profiles/lee-learner").text
    assert "learner@example.com" not in text and "secret.py" not in text
    _save(client, h, show_badges=False, show_projects=False)
    p = client.get("/api/profiles/lee-learner").json()
    assert (p["badges"], p["projects"], len(p["certificates"])) == ([], [], 1)


@pytest.mark.parametrize("handle", ["ab", "a" * 31, "-abc", "abc-", "a--b", "a b c", "a/b", "ünal", "a_b", "admin", "Preview", "abc\n1"])
def test_bad_and_reserved_addresses_are_refused(handle):
    with pytest.raises(ValueError):
        public_profile.clean_handle(handle)


def test_an_address_belongs_to_one_learner_until_it_changes(client):  # noqa: F811
    a, b = _user(client), _user(client, "two@example.com")
    assert _save(client, a).status_code == 200
    assert client.get(ME, headers=b).json()["handle"].startswith("lee-learner-")
    assert _save(client, b).status_code == 409
    assert _save(client, a, "lee-two").status_code == 200
    assert client.get("/api/profiles/lee-learner").status_code == 404
    assert _save(client, b).status_code == 200


@pytest.mark.parametrize("link", ["http://a.com", "javascript://a.com/%0aalert(1)", "https://user:pw@a.com", "https://localhost/x", "https://a.com\\@b.com",
                                  "https://127.0.0.1", "https://a.com/\"x", "https://а.com", "https://a.com:x", "https://a.com/a b", "data:text/html,x"])
def test_unsafe_links_are_refused(link):
    with pytest.raises(ValueError):
        public_profile.clean_link(link)


def test_the_api_refuses_them_too(client):  # noqa: F811
    h = _user(client)
    assert _save(client, h, "admin").status_code == 400
    assert _save(client, h, link="http://a.com").status_code == 400
    assert client.get(ME, headers=h).json()["saved"] is False


def test_a_long_bio_is_refused_and_direction_tricks_are_removed(client):  # noqa: F811
    h = _user(client)
    assert _save(client, h, bio="x" * 201).status_code == 400
    assert _save(client, h, bio="a\u202eb\u0000c").json()["bio"] == "ab c"


def test_the_shared_link_is_escaped_and_redirects(client):  # noqa: F811
    h = _user(client)
    client.patch("/api/auth/me", json={"name": '<script>"x'}, headers=h)
    _save(client, h, bio='"><img src=x>')
    r = client.get("/api/profiles/share/lee-learner")
    assert r.status_code == 200 and "/profile/lee-learner" in r.text and "noindex" in r.text
    assert "<script>" not in r.text and "<img" not in r.text
    r = client.get("/api/profiles/share/nobody%22%3E")
    assert r.status_code == 404 and "/profile/not-found" in r.text and "nobody" not in r.text


def test_the_email_must_be_confirmed_when_the_server_sends_email(client, monkeypatch):  # noqa: F811
    h = _user(client, verified=False)
    monkeypatch.setattr(get_settings(), "smtp_host", "mail.example.com")
    assert client.get(ME, headers=h).json()["needs_email"] is True
    assert _save(client, h).status_code == 403
    assert client.put(ME, json={"handle": "lee", "public": False}, headers=h).status_code == 200
    monkeypatch.setattr(get_settings(), "smtp_host", None)
    assert _save(client, h).status_code == 200


def test_admins_can_hide_a_profile(client, no_2fa):  # noqa: F811
    h, boss = _user(client), _user(client, "boss@example.com", admin=True)
    with client.Session() as db:
        uid = db.query(User).filter_by(email="learner@example.com").one().id
    url = f"/api/admin/users/{uid}"
    assert client.get(f"{url}/access", headers=boss).json()["profile"] is None
    assert client.put(f"{url}/profile", json={"hidden": True}, headers=boss).status_code == 404
    _save(client, h)
    assert client.put(f"{url}/profile", json={"hidden": True}, headers=h).status_code == 403
    assert client.put(f"{url}/profile", json={"hidden": True}, headers=boss).json()["hidden"] is True
    assert client.get("/api/profiles/lee-learner").status_code == 404
    assert client.get(ME, headers=h).json()["hidden"] is True
    # turning it off and on again doesn't get around it, and neither does a new address
    client.put(ME, json={"handle": "lee-learner", "public": False}, headers=h)
    assert _save(client, h, "lee-new").status_code == 403
    client.put(ME, json={"handle": "lee-new", "public": False}, headers=h)
    assert client.get(f"{url}/access", headers=boss).json()["profile"] == {"handle": "lee-new", "public": False, "hidden": True}
    client.put(f"{url}/profile", json={"hidden": False}, headers=boss)
    assert _save(client, h, "lee-new").status_code == 200 and client.get("/api/profiles/lee-new").status_code == 200
    with client.Session() as db:
        assert [a.action for a in db.query(AdminAction).order_by(AdminAction.id) if a.action.startswith("profile.")] == ["profile.hide", "profile.show"]


def test_it_is_in_the_data_export_and_goes_with_the_account(client):  # noqa: F811
    h = _user(client)
    _save(client, h, bio="Hi")
    (row,) = client.get("/api/auth/export", headers=h).json()["public_profiles"]
    assert (row["handle"], row["bio"], row["public"]) == ("lee-learner", "Hi", True)
    r = client.request("DELETE", "/api/auth/me", json={"password": PASSWORD, "confirm": "DELETE"}, headers=h)
    assert r.status_code == 204, r.text
    assert client.get("/api/profiles/lee-learner").status_code == 404
    with client.Session() as db:
        assert db.query(PublicProfile).count() == 0
