"""Topics, modules, lessons, quizzes and projects."""

import re
import secrets
from datetime import date, datetime
from typing import Annotated, Any, Literal

from fastapi.responses import HTMLResponse, Response
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..content.loader import Module, Section, Topic, registry
from ..db import get_db
from .. import react_preview
from .. import web_runner
from ..hints import build_hints, failure_counts
from ..grader import notebook as nb_runner
from ..grader import gitbox
from ..grader.kernel import kernels as nb_kernels
from ..ratelimit import limiter
from .. import insights as learner_insights
from .. import review as daily_review
from .. import flashcards as flashcard_srs
from .. import focus as focus_log
from .. import planner
from .. import shares as playground_shares
from .. import saved_notebooks
from ..glossary import glossary as build_glossary
from ..search import search as search_lessons
from ..grader.service import (PRACTICE_FILES, SAMPLE_DATA, SubmissionError, compile_react, grade, resource_files, run_javascript, run_playground, run_python, run_shell,
                              run_typescript)
from ..models import Certificate, LessonNote, TopicViewMode, ProblemProgress, ProjectSkip, ProjectSubmission, QuizAttempt, TopicPin, User
from .. import attempts
from ..attempts import EXAM_PASS_MARK, EXAM_SECONDS_PER_QUESTION, EXAM_SLUG, TEST_SLUG
from ..progress import all_progress, load_activity, quiz_passed, test_passed, topic_progress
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
    return topic_progress(db, user, _topic(topic_slug))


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


# ---------------------------------------------------------------- project
def _project_module(topic: Topic, module_slug: str) -> Module:
    module = _module(topic, module_slug)
    if module.project is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module ends with a module test, not a project.")
    return module


def _hints(db: Session, user: User, topic: Topic, module: Module) -> dict[str, Any]:
    if module.project.notebook or module.project.web:     # notebook and web tasks carry their own hints
        return {}
    results = db.scalars(
        select(ProjectSubmission.results)
        .where(ProjectSubmission.user_id == user.id, ProjectSubmission.topic_slug == topic.slug, ProjectSubmission.module_slug == module.slug)
        .order_by(ProjectSubmission.created_at.desc())
        .limit(100)
    ).all()
    return build_hints(module, topic.slug, failure_counts(results))


def _public_criteria(module: Module) -> list[dict[str, Any]]:
    return [
        {"id": c["id"], "title": c["title"], "points": c["points"], "category": c.get("category", c["type"]), "type": c["type"]}
        for c in module.project.criteria
    ]


def _submission_out(s: ProjectSubmission) -> dict[str, Any]:
    return {"id": s.id, "filename": s.filename, "score": s.score, "created_at": s.created_at.isoformat(), **s.results}


@router.get("/topics/{topic_slug}/modules/{module_slug}/project")
def get_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    # Readable while the module is locked (brief + rubric preview); submitting checks the lock.
    subs = db.scalars(
        select(ProjectSubmission)
        .where(ProjectSubmission.user_id == user.id, ProjectSubmission.topic_slug == topic.slug, ProjectSubmission.module_slug == module.slug)
        .order_by(ProjectSubmission.created_at.desc())
        .limit(10)
    ).all()
    p = module.project
    return {
        "module": {"slug": module.slug, "title": module.title, "color": module.color, "index": mp["index"]},
        "topic": {"slug": topic.slug, "title": topic.title},
        "title": p.title,
        "summary": p.summary,
        "brief": p.brief,
        "deliverable": p.deliverable,
        "entrypoint": p.entrypoint,
        "starter": p.starter,
        "starter_files": p.starter_files,
        "pass_mark": p.pass_mark,
        "criteria": _public_criteria(module),
        "status": mp["project"],
        "sections": mp["sections"],
        "submissions": [_submission_out(s) for s in subs],
        "module_locked": not mp["unlocked"],
        "hints": _hints(db, user, topic, module),
        "notebook": _public_notebook(p.notebook, subs) if p.notebook else None,
        "web": _public_web(p.web, subs) if p.web else None,
    }


def _public_notebook(notebook: dict[str, Any], subs: list[ProjectSubmission]) -> dict[str, Any]:
    """Notebook cells without the hidden checks; solutions only once the learner has submitted at least once.
    `answers` restores the learner's latest submitted code."""
    cells = []
    for c in notebook["cells"]:
        if c["type"] == "task":
            cells.append({k: c[k] for k in ("id", "type", "title", "points", "prompt", "starter", "hint")})
        else:
            cells.append(c)
    latest = subs[0].results.get("answers", {}) if subs else {}
    solutions = {c["id"]: c["solution"] for c in notebook["cells"] if c["type"] == "task" and c["solution"]} if subs else {}
    return {"intro": notebook["intro"], "cells": cells, "answers": latest, "solutions": solutions}


def _public_web(web: dict[str, Any], subs: list[ProjectSubmission]) -> dict[str, Any]:
    """The HTML & CSS skills test: tasks with their checks (they run in the learner's browser), the latest submitted
    answers, and the reference solutions once the learner has submitted at least once."""
    tasks = [{k: t[k] for k in ("id", "title", "points", "prompt", "html", "css", "hint", "checks")} for t in web["tasks"]]
    latest = subs[0].results.get("answers", {}) if subs else {}
    solutions = {t["id"]: {"html": t["solution_html"], "css": t["solution_css"]} for t in web["tasks"]} if subs else {}
    return {"intro": web["intro"], "tasks": tasks, "answers": latest, "solutions": solutions}


class WebAnswer(BaseModel):
    html: str = Field(default="", max_length=60_000)
    css: str = Field(default="", max_length=60_000)


class WebResult(BaseModel):
    passed: list[bool] = Field(default_factory=list, max_length=60)     # one per check, in order
    messages: list[str] = Field(default_factory=list, max_length=60)


class WebSubmitIn(BaseModel):
    answers: dict[str, WebAnswer] = Field(default_factory=dict, max_length=30)
    results: dict[str, WebResult] = Field(default_factory=dict, max_length=30)


def grade_web(project: Any, body: WebSubmitIn) -> dict[str, Any]:
    """Score an HTML & CSS skills test from the checks the browser ran: each task earns its points in proportion to
    the checks that passed. A task left at its starter code earns nothing."""
    by_id = {t["id"]: t for t in project.web["tasks"]}
    results, score = [], 0
    for c in project.criteria:
        task = by_id[c["id"]]
        answer = body.answers.get(c["id"])
        r = body.results.get(c["id"])
        n = len(task["checks"])
        untouched = answer is None or (answer.html.strip() == task["html"].strip() and answer.css.strip() == task["css"].strip())
        passed = [bool(x) for x in (r.passed if r else [])][:n] if not untouched else []
        ok_count = sum(passed) if len(passed) == n else 0
        points = int(c["points"])
        earned = round(points * ok_count / n)
        score += earned
        failing = [task["checks"][i]["message"] for i in range(n) if i >= len(passed) or not passed[i]]
        msg = None if ok_count == n else ("You haven't changed the starter code yet." if untouched
                                         else f"{ok_count}/{n} checks pass — " + "; ".join(failing[:3]))
        results.append({"id": c["id"], "title": c["title"], "category": "web", "points": points, "earned": earned,
                        "passed": ok_count == n, "message": msg, "hint": None if ok_count == n else c.get("hint")})
    return {"score": score, "passed": score >= project.pass_mark, "pass_mark": project.pass_mark, "criteria": results,
            "import_error": None, "files": [],
            "answers": {k: v.model_dump() for k, v in body.answers.items() if k in by_id}}


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/web/submit")
def submit_web(topic_slug: str, module_slug: str, body: WebSubmitIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Save an HTML & CSS skills test: the browser runs each task's checks against the learner's page (real layout and
    computed styles need a browser) and sends the answers with the results; the score is worked out here."""
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if not module.project.web:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module's project isn't an HTML & CSS skills test.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the skills test.")
    limiter.hit(f"websubmit:{user.id}", 30, 3600)
    return _save_submission(db, user, topic, module, mp, "web", grade_web(module.project, body))


class NotebookIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict, max_length=60)
    upto: str | None = Field(default=None, max_length=40)


def _notebook_project(db: Session, user: User, topic_slug: str, module_slug: str, body: NotebookIn) -> tuple[Topic, Module, dict]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if not module.project.notebook:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module's project isn't a notebook.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the notebook.")
    if any(len(code) > 20000 for code in body.answers.values()):
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "A cell is too long (20,000 characters max).")
    limiter.hit(f"notebook:{user.id}", 40, 60)
    return topic, module, mp


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/notebook/run")
def run_notebook(topic_slug: str, module_slug: str, body: NotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Run the notebook up to a cell (practice — nothing is saved). Task cells report their check result."""
    _, module, _ = _notebook_project(db, user, topic_slug, module_slug, body)
    return nb_runner.run_upto(module.project.notebook, body.answers, body.upto)


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/notebook/submit")
def submit_notebook(topic_slug: str, module_slug: str, body: NotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Run the whole notebook, score the tasks and save the result as a project submission."""
    _block_if_viewing(db, user, topic_slug)
    topic, module, mp = _notebook_project(db, user, topic_slug, module_slug, body)
    result = nb_runner.grade_notebook(module.project, body.answers)
    task_ids = {c["id"] for c in module.project.criteria}
    result["answers"] = {k: v for k, v in body.answers.items() if k in task_ids}
    for cell in result.get("cells", []):          # plots are shown while running, not stored with the submission
        cell.pop("images", None)
    return _save_submission(db, user, topic, module, mp, "notebook", result)


class CodeFilesIn(BaseModel):
    """A project written in the browser editor: {relative path: file content}."""
    files: dict[str, str] = Field(min_length=1, max_length=60)


CODE_PATH = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.\-]*(/[A-Za-z0-9_][A-Za-z0-9_.\-]*)*$")


def files_to_zip(entrypoint: str, files: dict[str, str]) -> bytes:
    """Pack editor files into the same .zip an upload would be, so they're graded exactly like an upload."""
    import io
    import zipfile

    total = 0
    clean: dict[str, str] = {}
    for path, content in files.items():
        path = path.strip()
        if not CODE_PATH.match(path) or ".." in path.split("/") or len(path) > 200:
            raise SubmissionError(f"“{path}” isn't a valid file path — use letters, digits, dots, dashes and / only.")
        if len(content) > 300_000:
            raise SubmissionError(f"`{path}` is too large (300 KB max per file).")
        total += len(content)
        clean[path] = content
    if total > 2_000_000:
        raise SubmissionError("Your files are too large altogether (2 MB max).")
    if not clean.get(entrypoint, "").strip():
        raise SubmissionError(f"`{entrypoint}` is empty — write your solution in it first.")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, content in sorted(clean.items()):
            zf.writestr(path, content)
    return buf.getvalue()


def _grade_editor(topic_slug: str, module_slug: str, body: CodeFilesIn, db: Session, user: User) -> tuple[Topic, Module, dict, dict]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if module.project.notebook or module.project.web:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This project is completed in its own editor on the project page.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    try:
        result = grade(module.project, "editor.zip", files_to_zip(module.project.entrypoint, body.files))
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return topic, module, mp, result


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/check")
def check_project_code(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Practice run of the grader on code written in the browser: every criterion is checked, nothing is saved."""
    limiter.hit(f"project-check:{user.id}", 30, 600)
    _, _, _, result = _grade_editor(topic_slug, module_slug, body, db, user)
    return {**result, "practice": True}


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/submit-code")
def submit_project_code(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Submit code written (or pasted) in the browser editor — graded and saved exactly like an uploaded file."""
    _block_if_viewing(db, user, topic_slug)
    limiter.hit(f"project-submit:{user.id}", 30, 600)
    topic, module, mp, result = _grade_editor(topic_slug, module_slug, body, db, user)
    return _save_submission(db, user, topic, module, mp, "editor", result)


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/submit")
def submit_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser, file: Annotated[UploadFile, File()]) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug)
    limiter.hit(f"project-submit:{user.id}", 30, 600)
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    if module.project.notebook or module.project.web:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This project is completed in the browser, not uploaded.")
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File too large (2 MB max)")
    filename = file.filename or "upload"
    try:
        result = grade(module.project, filename, data)
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    return _save_submission(db, user, topic, module, mp, filename, result)


def _save_submission(db: Session, user: User, topic: Topic, module: Module, mp: dict, filename: str, result: dict) -> dict[str, Any]:
    module_slug = module.slug
    was_complete = mp["completed"]
    sub = ProjectSubmission(user_id=user.id, topic_slug=topic.slug, module_slug=module.slug, filename=filename, score=result["score"], results=result)
    db.add(sub)
    db.commit()
    db.refresh(sub)

    progress = topic_progress(db, user, topic)
    mp_after = _module_progress(progress, module_slug)
    idx = mp_after["index"]
    next_module = topic.modules[idx].slug if idx < len(topic.modules) else None
    return {
        **_submission_out(sub),
        "module_completed": mp_after["completed"],
        "module_newly_completed": mp_after["completed"] and not was_complete,
        "next_module": next_module if mp_after["completed"] else None,
        "topic_completed": progress["completed"],
        "best_score": mp_after["project"]["best_score"],
        "hints": _hints(db, user, topic, module),
    }


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/skip")
def skip_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Do this module's project later: once every quiz is passed, the next module unlocks without it.
    The project stays open — passing it later completes the module and clears the deferral."""
    _block_if_viewing(db, user, topic_slug)
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module before skipping its project.")
    if mp["project"]["passed"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "This project is already passed.")
    exists = db.scalar(select(ProjectSkip).where(
        ProjectSkip.user_id == user.id, ProjectSkip.topic_slug == topic.slug, ProjectSkip.module_slug == module.slug))
    if not exists:
        db.add(ProjectSkip(user_id=user.id, topic_slug=topic.slug, module_slug=module.slug))
        db.commit()
    idx = mp["index"]
    return {
        "skipped": True,
        "next_module": topic.modules[idx].slug if idx < len(topic.modules) else None,
        "status": _module_progress(topic_progress(db, user, topic), module_slug)["project"],
    }


# ---------------------------------------------------------------- playground
class PlaygroundIn(BaseModel):
    code: str = Field(max_length=20_000)
    method: str = "GET"
    path: str = "/"
    json_body: Any | None = Field(default=None, alias="json")
    headers: dict[str, str] | None = None


# Python, Bash, FastAPI, TypeScript and JavaScript runs share one budget per learner (lesson blocks + Playground).
RUNS_PER_MINUTE = 60


@router.post("/playground/run")
def playground(body: PlaygroundIn, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60)
    if not body.path.startswith("/"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Path must start with /")
    req: dict[str, Any] = {"method": body.method, "path": body.path}
    if body.json_body is not None:
        req["json"] = body.json_body
    if body.headers:
        req["headers"] = body.headers
    return run_playground(body.code, req)


class PythonRunIn(BaseModel):
    code: str = Field(max_length=20_000)
    stdin: str = Field(default="", max_length=10_000)


@router.post("/playground/python")
def python_playground(body: PythonRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a plain Python snippet (used by ```python-run lesson blocks)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60)
    return run_python(body.code, body.stdin)


class ShellRunIn(PythonRunIn):
    practice: bool = Field(default=False, description="Start in a fresh copy of the practice files (the Playground's Bash tab)")


@router.post("/playground/shell")
def shell_playground(body: ShellRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a bash snippet in a throwaway directory: empty for ```bash-run lesson blocks, the practice file tree for
    the Playground. Every run starts from a fresh copy, so nothing a script changes is kept."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60)
    return run_shell(body.code, body.stdin, practice=body.practice)


class GitRunIn(BaseModel):
    command: str = Field(default="", max_length=2000)
    state: str | None = Field(default=None, max_length=3_000_000, description="The packed repository from the last run")
    scenario: str | None = Field(default=None, max_length=40, description="Start from this scenario (when there's no state)")
    write_path: str | None = Field(default=None, max_length=200)
    write_content: str | None = Field(default=None, max_length=100_000)
    setup: str | None = Field(default=None, max_length=8_000, description="A lesson lab's setup script (when there's no state)")
    checks: list[str] | None = Field(default=None, max_length=12, description="A lesson lab's checks — shell tests run after the command")


@router.get("/playground/git/scenarios")
def git_scenarios(user: CurrentUser) -> dict[str, Any]:
    """Starting repositories for the Git playground, each with a short task."""
    return {"scenarios": gitbox.scenarios()}


@router.post("/playground/git")
def git_playground(body: GitRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run one command in the learner's throwaway repository (sent back and forth as `state`) and return the output,
    the new state and the commit graph for the history diagram."""
    limiter.hit(f"git:{user.id}", 60, 60)
    write = {"path": body.write_path, "content": body.write_content or ""} if body.write_path else None
    try:
        if body.checks and any(len(c) > 1000 for c in body.checks):
            raise gitbox.GitBoxError("A check is too long.")
        return gitbox.run(body.command, body.state, body.scenario, write, body.setup, body.checks)
    except gitbox.GitBoxError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from e


class ShareIn(BaseModel):
    kind: str = Field(max_length=20)
    title: str = Field(default="", max_length=120)
    payload: dict[str, Any]


@router.post("/playground/shares", status_code=status.HTTP_201_CREATED)
def share_playground(body: ShareIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Save a copy of a Playground tab behind an unguessable link (/playground?share=<id>)."""
    limiter.hit(f"share:{user.id}", 30, 3600)
    try:
        return playground_shares.create(db, user, body.kind, body.title, body.payload)
    except playground_shares.ShareError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from e


@router.get("/playground/shares/{share_id}")
def open_playground_share(share_id: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Open a shared playground (anyone signed in with the link gets their own copy)."""
    found = playground_shares.open_share(db, user, share_id[:32])
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That shared link doesn't exist — it may have been deleted.")
    return found


@router.delete("/playground/shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_playground_share(share_id: str, db: DB, user: CurrentUser) -> Response:
    if not playground_shares.delete(db, user, share_id[:32]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such link of yours.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/shares")
def my_playground_shares(db: DB, user: CurrentUser) -> dict[str, Any]:
    return {"shares": playground_shares.mine(db, user)}


class SavedNotebookIn(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    cells: list[dict[str, Any]] | None = Field(default=None, max_length=201)


def _notebook_error(e: saved_notebooks.NotebookError) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e))


@router.get("/playground/notebooks")
def list_saved_notebooks(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Your saved Playground notebooks, most recently changed first (titles only)."""
    return {"notebooks": saved_notebooks.listing(db, user), "max": saved_notebooks.MAX_PER_USER}


@router.post("/playground/notebooks", status_code=status.HTTP_201_CREATED)
def create_saved_notebook(body: SavedNotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"nb-save:{user.id}", 60, 3600)
    try:
        return saved_notebooks.create(db, user, body.title, body.cells or [])
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e


@router.get("/playground/notebooks/{nb_id}")
def get_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> dict[str, Any]:
    found = saved_notebooks.get(db, user, nb_id)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.put("/playground/notebooks/{nb_id}")
def update_saved_notebook(nb_id: int, body: SavedNotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Rename and/or save the cells (the Playground autosaves a moment after you stop typing)."""
    limiter.hit(f"nb-autosave:{user.id}", 600, 3600)
    try:
        found = saved_notebooks.update(db, user, nb_id, body.title, body.cells)
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.post("/playground/notebooks/{nb_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> dict[str, Any]:
    try:
        found = saved_notebooks.duplicate(db, user, nb_id)
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.delete("/playground/notebooks/{nb_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> Response:
    if not saved_notebooks.delete(db, user, nb_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    nb_kernels.shutdown(user.id, f"saved-{nb_id}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/playground/shell/files")
def shell_practice_files(user: CurrentUser) -> dict[str, Any]:
    """The practice files the Bash playground starts in (for the file browser)."""
    return {"files": resource_files(PRACTICE_FILES)}


class ScratchCell(BaseModel):
    id: str = Field(max_length=40)
    code: str = Field(default="", max_length=20_000)


class ScratchNotebookIn(BaseModel):
    cells: list[ScratchCell] = Field(max_length=60)
    upto: str | None = Field(default=None, max_length=40)


@router.post("/playground/notebook")
def notebook_playground(body: ScratchNotebookIn, user: CurrentUser) -> dict[str, Any]:
    """Run a scratch notebook's code cells (up to `upto`) in one fresh sandboxed process, sharing variables like
    Jupyter. The sample datasets are available as data/*.csv; charts come back as PNG images."""
    limiter.hit(f"notebook:{user.id}", 40, 60)
    if sum(len(c.code) for c in body.cells) > 100_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The notebook is too large to run (100 000 characters max).")
    cells = []
    for c in body.cells:
        cells.append({"id": c.id, "code": c.code, "check": None})
        if body.upto is not None and c.id == body.upto:
            break
    return nb_runner.execute(cells, sample_data=True)


class KernelRunIn(BaseModel):
    nb: str = Field(min_length=1, max_length=40)
    kernel_id: str | None = Field(default=None, max_length=40)
    setup: list[ScratchCell] = Field(default_factory=list, max_length=60)   # replayed quietly if the kernel is new
    cells: list[ScratchCell] = Field(min_length=1, max_length=60)


class KernelIn(BaseModel):
    nb: str = Field(min_length=1, max_length=40)


class KernelInspectIn(KernelIn):
    name: str = Field(min_length=1, max_length=200)


@router.post("/playground/kernel/run")
def kernel_run(body: KernelRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run cells in the notebook's live kernel (variables stay between runs, like Jupyter). When the kernel is new —
    first run, or it was closed while idle — the `setup` cells (those above) are replayed first, quietly."""
    limiter.hit(f"notebook:{user.id}", 40, 60)
    if sum(len(c.code) for c in [*body.setup, *body.cells]) > 100_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The notebook is too large to run (100 000 characters max).")
    try:
        return nb_kernels.run(user.id, body.nb, body.kernel_id, [c.model_dump() for c in body.setup], [c.model_dump() for c in body.cells])
    except SubmissionError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None


@router.post("/playground/kernel/interrupt")
def kernel_interrupt(body: KernelIn, user: CurrentUser) -> dict[str, Any]:
    """Stop the cell that is running (KeyboardInterrupt) — the kernel and its variables survive."""
    return {"interrupted": nb_kernels.interrupt(user.id, body.nb)}


@router.post("/playground/kernel/restart")
def kernel_restart(body: KernelIn, user: CurrentUser) -> dict[str, Any]:
    """Throw the kernel away (all variables are forgotten); the next run starts a fresh one."""
    return {"stopped": nb_kernels.shutdown(user.id, body.nb) > 0}


@router.post("/playground/kernel/inspect")
def kernel_inspect(body: KernelInspectIn, user: CurrentUser) -> dict[str, Any]:
    """A closer look at one variable (a DataFrame's first rows and column types, a list's contents…)."""
    return nb_kernels.inspect(user.id, body.nb, body.name)


@router.get("/playground/notebook/datasets")
def notebook_datasets(user: CurrentUser) -> dict[str, Any]:
    """The sample CSVs the notebook playground can read, with their columns and first rows."""
    out = []
    for f in resource_files(SAMPLE_DATA, max_chars=1200):
        lines = f["content"].splitlines()
        out.append({"path": f"data/{f['path']}", "rows": f["lines"] - 1, "columns": lines[0].split(",") if lines else [],
                    "preview": lines[:6], "bytes": f["bytes"]})
    return {"datasets": out}


class TypeScriptRunIn(BaseModel):
    code: str = Field(max_length=30_000)
    stdin: str = Field(default="", max_length=10_000)


@router.post("/playground/typescript")
def typescript_playground(body: TypeScriptRunIn, user: CurrentUser) -> dict[str, Any]:
    """Type-check (tsc --strict) and run a TypeScript snippet (```ts-run lesson blocks and the Playground)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60)
    return run_typescript(body.code, body.stdin)


@router.post("/playground/javascript")
def javascript_playground(body: TypeScriptRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a JavaScript snippet with Node.js in the sandbox (the Playground's JavaScript tab)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60)
    return run_javascript(body.code, body.stdin)


class ReactRunIn(BaseModel):
    code: str = Field(max_length=30_000)
    lang: Literal["jsx", "tsx"] = "jsx"


@router.post("/playground/react")
def react_playground(body: ReactRunIn, user: CurrentUser) -> dict[str, Any]:
    """Compile a ```jsx-run lesson snippet or the Playground's React tab; the browser shows it via /api/preview/<id>
    in a sandboxed iframe."""
    limiter.hit(f"react:{user.id}", 60, 60)            # the Playground auto-runs while you type
    result = compile_react(body.code, body.lang)
    if not result["ok"]:
        return {"ok": False, "error": result["error"]}
    return {"ok": True, "preview_id": react_preview.save(result["js"]), "bytes": len(result["js"])}


@router.get("/preview/web-runner", include_in_schema=False)
def web_runner_page() -> Response:
    """The HTML & CSS runner page (lessons, the Playground and the skills tests show learner pages in it). Static, so
    no login — an iframe can't send one; isolated by its own CSP sandbox like the React previews."""
    page, nonce = web_runner.page()
    return HTMLResponse(page, headers={
        "Content-Security-Policy": web_runner.csp(nonce),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
    })


@router.get("/preview/{preview_id}", include_in_schema=False)
def react_preview_page(preview_id: str) -> Response:
    """Serve a compiled preview (unguessable, short-lived id; isolated by its own CSP sandbox)."""
    found = react_preview.load(preview_id)
    if not found:
        return HTMLResponse("<p style='font-family:sans-serif'>This preview expired — press Run again.</p>", status_code=404,
                            headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox"})
    page, nonce = found
    return HTMLResponse(page, headers={
        "Content-Security-Policy": react_preview.csp(nonce),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
    })


# ---------------------------------------------------------------- practice problems
@router.get("/problems/progress")
def problem_progress(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Slugs of every practice problem the learner has ticked as solved."""
    slugs = db.scalars(select(ProblemProgress.slug).where(ProblemProgress.user_id == user.id)).all()
    return {"solved": sorted(slugs)}


class ProblemToggle(BaseModel):
    done: bool


@router.put("/problems/{slug}")
def set_problem(slug: str, body: ProblemToggle, db: DB, user: CurrentUser) -> dict[str, Any]:
    if not slug or len(slug) > 200:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid problem slug")
    row = db.scalar(select(ProblemProgress).where(ProblemProgress.user_id == user.id, ProblemProgress.slug == slug))
    if body.done and row is None:
        db.add(ProblemProgress(user_id=user.id, slug=slug))
        db.commit()
    elif not body.done and row is not None:
        db.delete(row)
        db.commit()
    return {"slug": slug, "done": body.done}


# ---------------------------------------------------------------- stats
@router.get("/me/stats")
def my_stats(db: DB, user: CurrentUser) -> dict[str, Any]:
    return _stats(db, user)


def _stats(db: Session, user: User, progress: dict[str, dict] | None = None) -> dict[str, Any]:
    xp = 0
    modules_done = sections_done = 0
    progress = progress or all_progress(db, user)
    for topic in registry.topics.values():
        p = progress[topic.slug]
        xp += p["xp"]
        modules_done += p["modules_completed"]
        sections_done += sum(m["quizzes_passed"] for m in p["modules"])
    quizzes = db.scalars(select(QuizAttempt).where(QuizAttempt.user_id == user.id).order_by(QuizAttempt.created_at.desc()).limit(8)).all()
    projects = db.scalars(select(ProjectSubmission).where(ProjectSubmission.user_id == user.id).order_by(ProjectSubmission.created_at.desc()).limit(8)).all()
    activity = [
        {"kind": "quiz", "label": _attempt_label(q) if q.section_slug in (TEST_SLUG, EXAM_SLUG) else f"{q.section_slug.replace('-', ' ').title()} quiz", "score": f"{q.score}/{q.total}", "passed": quiz_passed(q.score, q.total), "at": q.created_at.isoformat()}
        for q in quizzes
    ] + [
        {"kind": "project", "label": f"{p.module_slug.replace('-', ' ').title()} project", "score": f"{p.score}/100", "passed": bool(p.results.get("passed")), "at": p.created_at.isoformat()}
        for p in projects
    ]
    activity.sort(key=lambda a: a["at"], reverse=True)
    level = 1 + xp // 500
    return {
        "xp": xp,
        "level": level,
        "level_progress": round((xp % 500) / 5),
        "modules_completed": modules_done,
        "problems_solved": db.query(ProblemProgress).filter(ProblemProgress.user_id == user.id).count(),
        "sections_completed": sections_done,
        "quiz_attempts": db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).count(),
        "project_submissions": db.query(ProjectSubmission).filter(ProjectSubmission.user_id == user.id).count(),
        "activity": activity[:10],
    }


# ---------------------------------------------------------------- goals
class GoalsIn(BaseModel):
    daily_goal: int | None = Field(default=None, ge=1, le=20, description="Activities per day")
    weekly_goal: int | None = Field(default=None, ge=1, le=50, description="Lessons mastered per week")


@router.put("/me/goals")
def set_goals(body: GoalsIn, db: DB, user: CurrentUser) -> dict[str, int]:
    """Save the learner's daily and weekly goals (on the account, so every device sees them)."""
    if body.daily_goal is not None:
        user.daily_goal = body.daily_goal
    if body.weekly_goal is not None:
        user.weekly_goal = body.weekly_goal
    db.commit()
    return {"daily_goal": user.daily_goal, "weekly_goal": user.weekly_goal}


# ---------------------------------------------------------------- insights & summary
TzOffset = Annotated[int, Query(ge=-14 * 60, le=14 * 60, description="Minutes to add to UTC for the learner's local time")]


@router.get("/me/insights")
def my_insights(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Learning analytics: activity heatmap, streaks, trends, accuracy, weak spots and next steps."""
    return learner_insights.insights(db, user, tz_offset)


@router.get("/me/dashboard")
def my_dashboard(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Everything the dashboard needs in one request: progress and raw activity are loaded once and shared."""
    progress = all_progress(db, user)
    loaded = learner_insights._load(db, user)
    return {
        "stats": _stats(db, user, progress),
        "insights": learner_insights.insights(db, user, tz_offset, progress=progress, loaded=loaded),
        "summary": learner_insights.summary(db, user, tz_offset, progress=progress, loaded=loaded),
    }


@router.get("/me/summary")
def my_summary(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Progress report: totals, per-topic progress, completed modules and achievements."""
    return learner_insights.summary(db, user, tz_offset)


# ---------------------------------------------------------------- bookmarks, notes & glossary
class NoteIn(BaseModel):
    bookmarked: bool | None = None
    note: str | None = Field(default=None, max_length=10_000)


def _note_row(db: Session, user: User, t: str, m: str, s: str) -> LessonNote | None:
    return db.scalar(select(LessonNote).where(
        LessonNote.user_id == user.id, LessonNote.topic_slug == t, LessonNote.module_slug == m, LessonNote.section_slug == s))


def _note_out(row: LessonNote | None) -> dict[str, Any]:
    if row is None:
        return {"bookmarked": False, "note": "", "updated_at": None}
    return {"bookmarked": row.bookmarked, "note": row.note, "updated_at": row.updated_at.isoformat() if row.updated_at else None}


@router.get("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/note")
def get_note(topic_slug: str, module_slug: str, section_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    _section(_module(_topic(topic_slug), module_slug), section_slug)
    return _note_out(_note_row(db, user, topic_slug, module_slug, section_slug))


@router.put("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/note")
def save_note(topic_slug: str, module_slug: str, section_slug: str, body: NoteIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Bookmark a lesson and/or save a private note on it. An unbookmarked, empty note is deleted."""
    _section(_module(_topic(topic_slug), module_slug), section_slug)
    row = _note_row(db, user, topic_slug, module_slug, section_slug)
    if row is None:
        row = LessonNote(user_id=user.id, topic_slug=topic_slug, module_slug=module_slug, section_slug=section_slug, bookmarked=False, note="")
        db.add(row)
    if body.bookmarked is not None:
        row.bookmarked = body.bookmarked
    if body.note is not None:
        row.note = body.note
    if not row.bookmarked and not row.note.strip():
        if row.id is not None:
            db.delete(row)
        db.commit()
        return _note_out(None)
    db.commit()
    db.refresh(row)
    return _note_out(row)


@router.get("/me/notebook")
def my_notebook(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Every bookmarked or annotated lesson, newest first, with titles for display."""
    rows = db.scalars(select(LessonNote).where(LessonNote.user_id == user.id).order_by(LessonNote.updated_at.desc())).all()
    items = []
    for r in rows:
        topic = registry.topic(r.topic_slug)
        module = topic.module(r.module_slug) if topic else None
        section = next((s for s in module.sections if s.slug == r.section_slug), None) if module else None
        if not section:
            continue                                     # content removed since
        items.append({
            "topic": {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient},
            "module": {"slug": module.slug, "title": module.title, "index": topic.modules.index(module) + 1},
            "section": {"slug": section.slug, "title": section.title},
            **_note_out(r),
        })
    return {"items": items}


@router.get("/glossary")
def get_glossary(user: CurrentUser) -> dict[str, Any]:
    """Terms extracted from every lesson's definition boxes (see app/glossary.py)."""
    return {"entries": build_glossary()}


# ---------------------------------------------------------------- daily review
@router.get("/me/review")
def my_daily_review(db: DB, user: CurrentUser, tz_offset: TzOffset = 0, n: int = Query(0, ge=0, le=1000)) -> dict[str, Any]:
    """Today's practice question (from passed sections); `n` = another question from the same day's pool."""
    q = daily_review.daily_question(db, user, tz_offset, n)
    if q is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No review questions available yet.")
    return q


class ReviewAnswer(BaseModel):
    topic: str = Field(max_length=100)
    module: str = Field(max_length=100)
    section: str = Field(max_length=100)
    index: int = Field(ge=0, le=100)
    choice: int = Field(ge=0, le=10)


@router.post("/me/review")
def answer_daily_review(body: ReviewAnswer, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Check a review answer (practice only — progress and XP are unchanged)."""
    result = daily_review.check_answer(db, user, body.topic, body.module, body.section, body.index, body.choice)
    if result is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found or not unlocked yet.")
    return result


# ---------------------------------------------------------------- flashcards (spaced repetition)
@router.get("/me/flashcards")
def my_flashcards(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Today's flashcard session: due reviews first, then a few new cards from lessons you've passed."""
    return flashcard_srs.session(db, user, tz_offset)


class FlashcardGrade(BaseModel):
    grade: Literal["again", "good", "easy"]


@router.post("/me/flashcards/{card_id}")
def grade_flashcard(card_id: str, body: FlashcardGrade, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Record how well you remembered a card; returns its new box and next due date."""
    result = flashcard_srs.grade(db, user, card_id[:32], body.grade, tz_offset)
    if result is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Card not found, or its lesson isn't passed yet.")
    return result


# ---------------------------------------------------------------- focus timer (Pomodoro)
class FocusIn(BaseModel):
    minutes: int = Field(ge=1, le=180)
    started_at: datetime | None = None
    topic: str | None = Field(default=None, max_length=100)
    module: str | None = Field(default=None, max_length=100)
    section: str | None = Field(default=None, max_length=100)
    label: str = Field(default="", max_length=120)


@router.get("/me/focus")
def my_focus(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Pomodoro stats: today, the last 7 days, streak, totals, top topics this week and recent sessions."""
    return focus_log.stats(db, user, tz_offset)


@router.post("/me/focus", status_code=status.HTTP_201_CREATED)
def log_focus(body: FocusIn, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Record one completed focus block (sent by the browser timer when it finishes); returns updated stats."""
    limiter.hit(f"focus:{user.id}", 30, 3600)
    focus_log.record(db, user, body.minutes, body.started_at, body.topic, body.module, body.section, body.label)
    return focus_log.stats(db, user, tz_offset)


# ---------------------------------------------------------------- study planner
class PlanIn(BaseModel):
    target_date: date
    study_days: list[int] = Field(min_length=1, max_length=7, description="Weekdays to study on, Monday = 0")


class PlanPreviewIn(PlanIn):
    topic: str = Field(max_length=100)


@router.get("/me/plans")
def my_plans(db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Every study plan with its pace (on track / ahead / behind / overdue / completed) and day-by-day schedule."""
    return {"date": planner.local_today(tz_offset).isoformat(), "plans": planner.list_plans(db, user, tz_offset)}


@router.post("/me/plans/preview")
def preview_plan(body: PlanPreviewIn, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """What a plan would look like, without saving it."""
    try:
        return planner.preview(db, user, _topic(body.topic), body.target_date, planner.parse_days(body.study_days), tz_offset)
    except planner.PlanError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from e


@router.put("/me/plans/{topic_slug}")
def save_plan(topic_slug: str, body: PlanIn, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Create or replace the plan for a topic; progress is measured from today."""
    try:
        return planner.save(db, user, _topic(topic_slug), body.target_date, planner.parse_days(body.study_days), tz_offset)
    except planner.PlanError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from e


@router.delete("/me/plans/{topic_slug}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(topic_slug: str, db: DB, user: CurrentUser) -> Response:
    if not planner.delete(db, user, topic_slug):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No plan for this topic.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- search
@router.get("/search")
def search(db: DB, user: CurrentUser, q: str = Query("", max_length=100), topic: str | None = None, limit: int = Query(40, ge=1, le=40)) -> dict[str, Any]:
    """Search every lesson's title, summary and content. Locked sections are listed (with `unlocked: false`)."""
    hits = search_lessons(q, topic_slug=topic, limit=limit)
    access: dict[str, dict[tuple[str, str], bool]] = {}
    activity = load_activity(db, user) if hits else None
    for hit in hits:
        t = hit["topic"]["slug"]
        if t not in access:
            progress = topic_progress(db, user, _topic(t), activity)
            access[t] = {(m["slug"], s["slug"]): s["unlocked"] for m in progress["modules"] for s in m["sections"]}
        hit["unlocked"] = access[t].get((hit["module"]["slug"], hit["section"]["slug"]), False)
    return {"query": q, "results": hits}
