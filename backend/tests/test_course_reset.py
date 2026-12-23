"""Start a course over (app/course_reset.py): what goes, what stays, and nobody else's progress is touched."""
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app import course_reset
from app.models import (
    Certificate,
    CourseUnlock,
    Enrollment,
    FlashcardReview,
    LessonNote,
    ModulePlacement,
    PlacementTest,
    ProblemProgress,
    ProjectHint,
    ProjectSkip,
    ProjectSubmission,
    QuizAttempt,
    QuizMistake,
    StudyPlan,
    TopicViewMode,
    User,
)
from tests.test_pricing import COURSE, _mods, _user, client  # noqa: F401  (the fixture)

pytestmark = [pytest.mark.pricing, pytest.mark.enrollment]
OTHER = "javascript" if COURSE != "javascript" else "python"
KEPT = (Enrollment, CourseUnlock, Certificate, LessonNote, ProjectHint)


def _fill(s, uid, topic, when):
    m = _mods()[0].slug
    at = {"user_id": uid, "topic_slug": topic}
    s.add_all([
        QuizAttempt(**at, module_slug=m, section_slug=_mods()[0].sections[0].slug, score=10, total=10, created_at=when),
        ProjectSubmission(**at, module_slug=m, filename="a.py", score=80, created_at=when),
        ProjectSkip(**at, module_slug=m), PlacementTest(**at, score=1, total=3), ModulePlacement(**at, module_slug=m),
        QuizMistake(**at, module_slug=m, section_slug="s", qindex=0, due=date.today()),
        FlashcardReview(**at, card_id=topic[:20], due=date.today(), first_seen=date.today()),
        StudyPlan(**at, start_date=date.today(), target_date=date.today()), TopicViewMode(**at),
        Enrollment(**at), CourseUnlock(**at, method="paid"), LessonNote(**at, module_slug=m, section_slug="s"),
        Certificate(**at, code=f"{uid}-{topic}"[:32], name="A", exam_score=30, exam_total=30),
        ProjectHint(**at, module_slug=m, criterion_id="c", level=1, xp_spent=5, source="guide", text="t"),
    ])


def _count(c, model, uid, topic):
    with c.Session() as s:
        return s.scalar(select(func.count()).select_from(model).where(model.user_id == uid, model.topic_slug == topic))


def test_starting_over_clears_one_course_of_one_learner(client):  # noqa: F811
    h, uid = _user(client, "again@example.com")
    _, other = _user(client, "other@example.com")
    yesterday = datetime.now(UTC) - timedelta(days=1)
    with client.Session() as s:
        for u, t in ((uid, COURSE), (uid, OTHER), (other, COURSE)):
            _fill(s, u, t, yesterday)
        s.commit()
    before = client.get("/api/me/insights", headers=h).json()
    assert client.get(f"/api/topics/{COURSE}", headers=h).json()["xp"] == 180

    r = client.post(f"/api/topics/{COURSE}/reset", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["cleared"]["quiz_attempts"] == 1
    for model in course_reset.CLEARED:
        assert [_count(client, model, *who) for who in ((uid, COURSE), (uid, OTHER), (other, COURSE))] == [0, 1, 1], model
    for model in KEPT:
        assert _count(client, model, uid, COURSE) == 1, model

    topic = client.get(f"/api/topics/{COURSE}", headers=h).json()
    assert (topic["xp"], topic["percent"], topic["enrolled"], topic["view_mode"]) == (0, 0, True, False)
    assert topic["exam"]["certificate"] and topic["modules"][0]["unlocked"] and not topic["modules"][1]["unlocked"]
    after = client.get("/api/me/insights", headers=h).json()
    if "insights" in before:
        before, after = before["insights"], after["insights"]
    assert before["totals"]["current_streak"] == after["totals"]["current_streak"] == 1
    assert client.post(f"/api/topics/{COURSE}/reset", headers=h).json()["cleared"]["quiz_attempts"] == 0      # twice is fine


def test_the_streak_survives_when_it_was_all_in_this_course(client):  # noqa: F811
    from app.insights import insights
    h, uid = _user(client, "streak@example.com")
    now = datetime.now(UTC)
    with client.Session() as s:
        s.add(Enrollment(user_id=uid, topic_slug=COURSE))
        for days in range(5):
            s.add(QuizAttempt(user_id=uid, topic_slug=COURSE, module_slug="m", section_slug="s", score=1, total=5, created_at=now - timedelta(days=days)))
        s.commit()
    client.post(f"/api/topics/{COURSE}/reset", headers=h)
    with client.Session() as s:
        out = insights(s, s.get(User, uid))
    assert out["totals"]["current_streak"] == 5 and out["heatmap"][-1]["earlier"] == 1


def test_imported_xp_of_the_course_goes_too(client):  # noqa: F811
    h, uid = _user(client, "imp@example.com")
    m = _mods()[0]
    with client.Session() as s:
        s.get(User, uid).xp_imported = 150
        s.add_all([Enrollment(user_id=uid, topic_slug=COURSE),
                   QuizAttempt(user_id=uid, topic_slug=COURSE, module_slug=m.slug, section_slug=m.sections[0].slug, score=10, total=10, imported=True)])
        s.commit()
    client.post(f"/api/topics/{COURSE}/reset", headers=h)
    with client.Session() as s:
        assert s.get(User, uid).xp_imported == 50                 # the other 50 came with another course


def test_solved_problems_and_who_may_reset(client):  # noqa: F811
    from app.content.loader import registry
    h, uid = _user(client, "prob@example.com")
    assert client.post(f"/api/topics/{COURSE}/reset", headers=h).status_code == 403                # not enrolled
    assert client.post("/api/topics/nope/reset", headers=h).status_code == 404
    client.cookies.clear()
    assert client.post(f"/api/topics/{COURSE}/reset").status_code == 401                          # signed out
    topic = next(t for t in registry.topics.values() if any(s.problems for m in t.modules for s in m.sections))
    slug = next(p["slug"] for m in topic.modules for s in m.sections for p in s.problems)
    with client.Session() as s:
        s.add_all([Enrollment(user_id=uid, topic_slug=topic.slug), ProblemProgress(user_id=uid, slug=slug), ProblemProgress(user_id=uid, slug="elsewhere")])
        s.commit()
    assert client.post(f"/api/topics/{topic.slug}/reset", headers=h).json()["cleared"]["problem_progress"] == 1
    with client.Session() as s:
        assert s.scalars(select(ProblemProgress.slug).where(ProblemProgress.user_id == uid)).all() == ["elsewhere"]
