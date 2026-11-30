"""Topics, modules and lessons, quizzes, module tests, the final exam and certificates — plus the helpers the other
routers share (routers/projects.py, playground.py, study.py)."""

import secrets
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import attempts
from ..attempts import EXAM_PASS_MARK, EXAM_SECONDS_PER_QUESTION, EXAM_SLUG, TEST_SLUG
from ..config import get_settings
from ..content.loader import Module, Section, Topic, registry
from ..db import get_db
from ..models import Certificate, QuizAttempt, TopicPin, TopicViewMode, User
from ..progress import all_progress, quiz_passed, test_passed, topic_progress
from ..related import related_lessons
from ..security import get_current_user

router = APIRouter(prefix="/api", tags=["learn"])
settings = get_settings()

DB = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


# ---------------------------------------------------------------- helpers
def _topic(slug: str) -> Topic:
    topic = registry.topic(slug)
    if not topic:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Topic '{slug}' not found")
    return topic


def _module(topic: Topic, slug: str) -> Module:
    module = topic.module(slug)
    if not module:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Module '{slug}' not found")
    return module


def _section(module: Module, slug: str) -> Section:
    section = next((s for s in module.sections if s.slug == slug), None)
    if not section:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Section '{slug}' not found")
    return section


def _module_progress(progress: dict, module_slug: str) -> dict:
    return next(m for m in progress["modules"] if m["slug"] == module_slug)


VIEW_MODE_BLOCKED = ("View mode is on for this topic — lessons are read-only and quizzes, tests and projects are "
                     "paused. Turn view mode off on the topic page to take them.")


def _block_if_viewing(db: Session, user: User, topic_slug: str) -> None:
    """Quizzes, module tests, project submissions and the final exam are closed while a topic is in view mode."""
    if db.scalar(select(TopicViewMode.id).where(TopicViewMode.user_id == user.id, TopicViewMode.topic_slug == topic_slug)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, VIEW_MODE_BLOCKED)


def _require_section_unlocked(mp: dict, section_slug: str) -> dict:
    sp = next(s for s in mp["sections"] if s["slug"] == section_slug)
    if not sp["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This section is locked. Pass the previous quiz first.")
    return sp


# ---------------------------------------------------------------- catalog
def _search_text(topic: Topic) -> str:
    """Lower-cased text a topic can be found by: title, tagline, tags, description, module and section titles."""
    parts = [topic.title, topic.tagline, topic.description, topic.level, *topic.tags]
    for m in topic.modules:
        parts += [m.title, getattr(m, "subtitle", "") or ""]
        parts += [s.title for s in m.sections]
    return " ".join(p for p in parts if p).lower()


@router.get("/topics")
def list_topics(db: DB, user: CurrentUser) -> list[dict[str, Any]]:
    """All topics for the learner — pinned ones first (in the order they were pinned), then the rest."""
    pins = db.execute(
        select(TopicPin.topic_slug, TopicPin.created_at).where(TopicPin.user_id == user.id)
    ).all()
    pinned_at = {slug: at for slug, at in pins}
    out = []
    progress = all_progress(db, user)
    for index, topic in enumerate(registry.topics.values()):
        p = {k: v for k, v in progress[topic.slug].items() if k != "modules"}
        p["pinned"] = topic.slug in pinned_at
        p["search_text"] = _search_text(topic)
        p["order"] = index
        p["pinned_at"] = pinned_at[topic.slug].isoformat() if p["pinned"] else None
        out.append((0 if p["pinned"] else 1, pinned_at.get(topic.slug).timestamp() if p["pinned"] else 0, index, p))
    out.sort(key=lambda row: row[:3])
    return [row[3] for row in out]


class PinToggle(BaseModel):
    pinned: bool


class ViewModeToggle(BaseModel):
    enabled: bool


@router.put("/topics/{topic_slug}/view-mode")
def set_view_mode(topic_slug: str, body: ViewModeToggle, db: DB, user: CurrentUser) -> dict[str, Any]:
    """View mode: read every lesson of the topic (even in locked modules) while quizzes, module tests, projects and
    the final exam stay closed. Progress isn't changed — switching it off returns to the normal path."""
    _topic(topic_slug)
    existing = db.scalar(select(TopicViewMode).where(TopicViewMode.user_id == user.id, TopicViewMode.topic_slug == topic_slug))
    if body.enabled and existing is None:
        db.add(TopicViewMode(user_id=user.id, topic_slug=topic_slug))
        db.commit()
    elif not body.enabled and existing is not None:
        db.delete(existing)
        db.commit()
    return {"slug": topic_slug, "view_mode": body.enabled}


@router.put("/topics/{topic_slug}/pin")
def set_topic_pin(topic_slug: str, body: PinToggle, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Pin or unpin a topic on the learner's dashboard."""
    _topic(topic_slug)
    existing = db.scalar(select(TopicPin).where(TopicPin.user_id == user.id, TopicPin.topic_slug == topic_slug))
    if body.pinned and existing is None:
        db.add(TopicPin(user_id=user.id, topic_slug=topic_slug))
        db.commit()
    elif not body.pinned and existing is not None:
        db.delete(existing)
        db.commit()
    return {"slug": topic_slug, "pinned": body.pinned}


@router.get("/topics/{topic_slug}")
def get_topic(topic_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    topic = _topic(topic_slug)
    return {**topic_progress(db, user, topic), "further_reading": topic.further_reading}


@router.get("/topics/{topic_slug}/modules/{module_slug}")
def get_module(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    topic = _topic(topic_slug)
    _module(topic, module_slug)
    progress = topic_progress(db, user, topic)
    mp = _module_progress(progress, module_slug)
    # Locked modules are returned as a read-only preview (outline, outcomes, project summary);
    # lessons, quizzes and project submissions stay locked behind their own endpoints.
    previous = progress["modules"][mp["index"] - 2] if mp["index"] > 1 else None
    return {
        **mp,
        "locked": not mp["unlocked"],
        "previous": {"slug": previous["slug"], "title": previous["title"], "index": previous["index"], "percent": previous["percent"]} if previous else None,
        "topic": {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient},
        "modules_total": len(topic.modules),
        "view_mode": progress["view_mode"],
    }


@router.get("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}")
def get_section(topic_slug: str, module_slug: str, section_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    topic = _topic(topic_slug)
    module = _module(topic, module_slug)
    section = _section(module, section_slug)
    progress = topic_progress(db, user, topic)
    mp = _module_progress(progress, module_slug)
    if progress["view_mode"]:           # view mode: every lesson is readable, even in locked modules
        sp = next(s for s in mp["sections"] if s["slug"] == section_slug)
    else:
        sp = _require_section_unlocked(mp, section_slug)
    idx = [s.slug for s in module.sections].index(section_slug)
    return {
        "view_mode": progress["view_mode"],
        "topic": {"slug": topic.slug, "title": topic.title},
        "module": {"slug": module.slug, "title": module.title, "color": module.color, "index": mp["index"]},
        "section": {"slug": section.slug, "title": section.title, "summary": section.summary, "minutes": section.minutes,
                    "content": section.content, "problems": section.problems},
        "progress": sp,
        "index": idx + 1,
        "sections": mp["sections"],
        "project": mp["project"],
        "test": mp["test"],
        "final": mp["final"],
        "prev": module.sections[idx - 1].slug if idx > 0 else None,
        "next": module.sections[idx + 1].slug if idx + 1 < len(module.sections) else None,
        "related": related_lessons(topic.slug, module.slug, section.slug),     # app/related.py
        "further_reading": topic.further_reading,
    }


# ---------------------------------------------------------------- quiz
@router.get("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/quiz")
def get_quiz(topic_slug: str, module_slug: str, section_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    module = _module(topic, module_slug)
    section = _section(module, section_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    sp = _require_section_unlocked(mp, section_slug)
    return {
        "section": {"slug": section.slug, "title": section.title},
        "module": {"slug": module.slug, "title": module.title, "color": module.color},
        "pass_mark": settings.quiz_pass_mark,
        "progress": sp,
        # a fresh order every attempt; answers are never sent to the browser before submission
        **attempts.serve(topic, attempts.draw_section_quiz(module, section.slug), user.id, "quiz", f"{module.slug}/{section.slug}"),
    }


class QuizSubmission(BaseModel):
    answers: list[int | None] = Field(description="Selected option index per question, as shown (null = skipped)")
    attempt: str | None = Field(default=None, description="The `attempt` token that came with the questions")


@router.post("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/quiz")
def submit_quiz(topic_slug: str, module_slug: str, section_slug: str, body: QuizSubmission, db: DB, user: CurrentUser) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    module = _module(topic, module_slug)
    section = _section(module, section_slug)
    mp_before = _module_progress(topic_progress(db, user, topic), module_slug)
    _require_section_unlocked(mp_before, section_slug)
    refs = attempts.read_token(body.attempt, user.id, "quiz", topic, f"{module.slug}/{section.slug}")
    score, review, original = attempts.grade(topic, refs, body.answers)

    db.add(QuizAttempt(
        user_id=user.id, topic_slug=topic.slug, module_slug=module.slug, section_slug=section.slug,
        score=score, total=len(refs), answers={"answers": attempts.original_order(original, len(section.quiz))},
    ))
    db.commit()

    progress = topic_progress(db, user, topic)
    mp = _module_progress(progress, module_slug)
    idx = [s.slug for s in module.sections].index(section_slug)
    next_section = module.sections[idx + 1].slug if idx + 1 < len(module.sections) else None
    return {
        "score": score,
        "total": len(section.quiz),
        "passed": quiz_passed(score, len(section.quiz)),
        "pass_mark": settings.quiz_pass_mark,
        "review": review,
        "best_score": next(s for s in mp["sections"] if s["slug"] == section_slug)["best_score"],
        "next_section": next_section,
        "final": mp["final"],
        "project_unlocked": (mp["project"] or mp["test"])["unlocked"],
        "project_newly_unlocked": (mp["project"] or mp["test"])["unlocked"] and not (mp_before["project"] or mp_before["test"])["unlocked"],
        "xp": progress["xp"],
    }


# ---------------------------------------------------------------- module test (instead of a project)
def _test_module(topic_slug: str, module_slug: str) -> tuple[Topic, Module]:
    topic = _topic(topic_slug)
    module = _module(topic, module_slug)
    if module.test is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module ends with a project, not a test.")
    return topic, module


@router.get("/topics/{topic_slug}/modules/{module_slug}/test")
def get_module_test(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    topic, module = _test_module(topic_slug, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["test"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the module test.")
    t = module.test
    return {
        "kind": "test",
        "section": {"slug": "test", "title": t.title},
        "module": {"slug": module.slug, "title": module.title, "color": module.color, "index": mp["index"]},
        "summary": t.summary,
        "intro": t.intro,
        "pass_mark": t.pass_mark,
        "progress": mp["test"],
        # drawn from the module's question bank, freshly shuffled every attempt; answers stay on the server
        **attempts.serve(topic, attempts.draw_module_test(module), user.id, "test", module.slug, with_source=True),
    }


@router.post("/topics/{topic_slug}/modules/{module_slug}/test")
def submit_module_test(topic_slug: str, module_slug: str, body: QuizSubmission, db: DB, user: CurrentUser) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    topic, module = _test_module(topic_slug, module_slug)
    mp_before = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp_before["test"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the module test.")
    t = module.test
    refs = attempts.read_token(body.attempt, user.id, "test", topic, module.slug)
    score, review, original = attempts.grade(topic, refs, body.answers, with_source=True)
    db.add(QuizAttempt(user_id=user.id, topic_slug=topic.slug, module_slug=module.slug, section_slug=TEST_SLUG,
                       score=score, total=len(refs), answers={"served": original}))
    db.commit()
    progress = topic_progress(db, user, topic)
    mp = _module_progress(progress, module_slug)
    idx = mp["index"]
    next_module = topic.modules[idx].slug if idx < len(topic.modules) else None
    return {
        "kind": "test",
        "score": score,
        "total": len(refs),
        "passed": test_passed(score, len(refs), t.pass_mark),
        "pass_mark": t.pass_mark,
        "review": review,
        "best_score": mp["test"]["best_score"],
        "next_section": None,
        "module_completed": mp["completed"],
        "module_newly_completed": mp["completed"] and not mp_before["completed"],
        "next_module": next_module if mp["completed"] else None,
        "topic_completed": progress["completed"],
        "xp": progress["xp"],
    }


# ---------------------------------------------------------------- final exam + certificate
def _attempt_label(q: QuizAttempt) -> str:
    if q.section_slug == EXAM_SLUG:
        topic = registry.topic(q.topic_slug)
        return f"{topic.title if topic else q.topic_slug} final exam"
    return f"{q.module_slug.replace('-', ' ').title()} module test"


EXAM_INTRO = (
    "**{n} questions** drawn from every module of the track — lesson quizzes and module tests — in a fresh mix "
    "every attempt. Pass with **{pass_mark}%**. Pass it after completing every module to earn your certificate."
)


@router.get("/topics/{topic_slug}/exam")
def get_exam(topic_slug: str, db: DB, user: CurrentUser, timed: bool = False) -> dict[str, Any]:
    """A fresh exam paper. `timed=true` starts a clock (90 s per question); the server checks it on submit."""
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    exam = topic_progress(db, user, topic)["exam"]
    if not exam["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Clear every module in this track to unlock the final exam.")
    refs = attempts.draw_exam(topic)
    limit = len(refs) * EXAM_SECONDS_PER_QUESTION if timed else None
    served = attempts.serve(topic, refs, user.id, "exam", topic.slug, with_source=True, with_context=True, time_limit=limit)
    return {
        "kind": "exam",
        "section": {"slug": "exam", "title": f"{topic.title} — final exam"},
        "module": {"slug": "", "title": topic.title, "color": topic.gradient[0]},
        "intro": EXAM_INTRO.format(n=len(served["questions"]), pass_mark=EXAM_PASS_MARK)
                 + (f" **Timed:** {limit // 60} minutes — it submits itself when time runs out." if limit else ""),
        "pass_mark": EXAM_PASS_MARK,
        "progress": exam,
        **served,
    }


def _issue_certificate(db: Session, user: User, topic: Topic, progress: dict[str, Any]) -> Certificate | None:
    """Create the topic's certificate if it's earned (idempotent). Returns it, or None if not earned yet."""
    existing = db.scalar(select(Certificate).where(Certificate.user_id == user.id, Certificate.topic_slug == topic.slug))
    exam = progress["exam"]
    timed = _passed_timed(db, user, topic)
    if existing:
        # a better retake (higher score, or a first pass in timed mode) updates the certificate
        better = (exam["best_score"] or 0) * existing.exam_total > existing.exam_score * (exam["total"] or 1)
        if better or (timed and not existing.details.get("timed")):
            if better:
                existing.exam_score, existing.exam_total = exam["best_score"], exam["total"]
            existing.details = {**existing.details, "timed": timed or bool(existing.details.get("timed"))}
            db.commit()
        return existing
    if not exam["certificate_ready"]:
        return None
    modules = [{
        "title": m["title"],
        "result": f'{m["project"]["best_score"]}/100 project' if m["project"] else f'{m["test"]["best_score"]}/{m["test"]["questions"]} test',
    } for m in progress["modules"]]
    minutes = sum(s.minutes for m in topic.modules for s in m.sections)
    cert = Certificate(code=secrets.token_urlsafe(9), user_id=user.id, topic_slug=topic.slug, name=user.name,
                       exam_score=exam["best_score"], exam_total=exam["total"],
                       details={"modules": modules, "hours": round(minutes / 60, 1), "sections": progress["sections_total"],
                                "timed": timed})
    db.add(cert)
    db.commit()
    return cert


def _passed_timed(db: Session, user: User, topic: Topic) -> bool:
    rows = db.scalars(select(QuizAttempt).where(QuizAttempt.user_id == user.id, QuizAttempt.topic_slug == topic.slug,
                                                QuizAttempt.module_slug == EXAM_SLUG)).all()
    return any((r.answers or {}).get("timed") and test_passed(r.score, r.total, EXAM_PASS_MARK) for r in rows)


def _certificate_out(c: Certificate) -> dict[str, Any]:
    topic = registry.topic(c.topic_slug)
    return {
        "code": c.code,
        "name": c.name,
        "topic": {"slug": c.topic_slug, "title": topic.title if topic else c.topic_slug,
                  "tagline": topic.tagline if topic else "", "gradient": topic.gradient if topic else ["#7c5cff", "#00d4ff"],
                  "icon": topic.icon if topic else "book"},
        "exam_score": c.exam_score,
        "exam_total": c.exam_total,
        "exam_percent": round(100 * c.exam_score / c.exam_total) if c.exam_total else 0,
        "issued_at": c.issued_at.isoformat(),
        **c.details,
    }


@router.post("/topics/{topic_slug}/exam")
def submit_exam(topic_slug: str, body: QuizSubmission, db: DB, user: CurrentUser) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    before = topic_progress(db, user, topic)
    if not before["exam"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Clear every module in this track to unlock the final exam.")
    refs = attempts.read_token(body.attempt, user.id, "exam", topic, topic.slug)
    score, review, original = attempts.grade(topic, refs, body.answers, with_source=True, with_context=True)
    on_time, seconds, limit = attempts.timing(body.attempt)
    db.add(QuizAttempt(user_id=user.id, topic_slug=topic.slug, module_slug=EXAM_SLUG, section_slug=EXAM_SLUG,
                       score=score, total=len(refs),
                       answers={"served": original, "timed": on_time, "seconds": seconds, "time_limit": limit}))
    db.commit()
    progress = topic_progress(db, user, topic)
    cert = _issue_certificate(db, user, topic, progress)
    return {
        "kind": "exam",
        "score": score,
        "total": len(refs),
        "passed": test_passed(score, len(refs), EXAM_PASS_MARK),
        "pass_mark": EXAM_PASS_MARK,
        "review": review,
        "best_score": progress["exam"]["best_score"],
        "next_section": None,
        "topic_completed": progress["completed"],
        "contexts": {r["context"]: topic.module(r["context"]).test.intro for r in review if r.get("context")},
        "timed": on_time,
        "late": bool(limit) and not on_time,           # over the limit: counts as an untimed attempt
        "seconds": seconds,
        "time_limit": limit,
        "certificate": _certificate_out(cert) if cert else None,
        "certificate_new": bool(cert) and before["exam"]["certificate"] is None,
        "xp": progress["xp"],
    }


@router.post("/topics/{topic_slug}/certificate")
def claim_certificate(topic_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Issue the certificate once it's earned — e.g. the exam was passed before a deferred project was finished."""
    topic = _topic(topic_slug)
    cert = _issue_certificate(db, user, topic, topic_progress(db, user, topic))
    if cert is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Complete every module and pass the final exam to earn this certificate.")
    return _certificate_out(cert)


@router.get("/me/certificates")
def my_certificates(db: DB, user: CurrentUser) -> list[dict[str, Any]]:
    certs = db.scalars(select(Certificate).where(Certificate.user_id == user.id).order_by(Certificate.issued_at.desc())).all()
    return [_certificate_out(c) for c in certs]


@router.get("/certificates/{code}")
def public_certificate(code: str, db: DB) -> dict[str, Any]:
    """Public, shareable certificate page data — no login needed. Shows the learner's name, never their email."""
    cert = db.scalar(select(Certificate).where(Certificate.code == code)) if len(code) <= 32 else None
    if cert is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Certificate not found")
    return _certificate_out(cert)
