"""Progress + unlocking rules.

* Module N is unlocked only when module N-1 is completed — or when all of module N-1's quizzes are passed
  and the learner chose to do its project later ("skip for now"). A deferred project stays open; passing it
  completes the module.
* Inside a module, section N is unlocked once section N-1's quiz is passed.
* The module project unlocks after every section quiz in the module is passed.
* A lesson added to a course later never closes what a learner had already reached. Its quiz still counts towards
  completing the module, but lessons and projects they had started stay open, and a module whose project (or module
  test) they had passed or put off still unlocks the next one.
* A module is completed when all quizzes AND the project are passed. Modules without a project end in a
  module test instead (a longer quiz, stored as a QuizAttempt with section_slug TEST_SLUG); it unlocks after
  every section quiz and must reach its own pass mark (percent).
* Each topic ends with a final exam (30 questions drawn across every module, stored as a QuizAttempt whose
  module_slug and section_slug are EXAM_SLUG). It unlocks once every module is cleared. Passing it on a fully
  completed topic earns a certificate.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import func, literal, select, union_all
from sqlalchemy.orm import Session

from . import pricing
from .attempts import EXAM_PASS_MARK, EXAM_QUESTIONS, EXAM_SLUG, TEST_SLUG, module_test_size
from .config import get_settings
from .content.loader import Topic, registry
from .models import (
    Certificate,
    Enrollment,
    ModulePlacement,
    PlacementTest,
    ProblemProgress,
    ProjectSkip,
    ProjectSubmission,
    QuizAttempt,
    TopicViewMode,
    User,
)

settings = get_settings()



def test_passed(score: int, total: int, pass_mark: int) -> bool:
    return total > 0 and score * 100 >= pass_mark * total


def quiz_passed(score: int, total: int) -> bool:
    return total > 0 and score * 10 >= settings.quiz_pass_mark * total


@dataclass
class Activity:
    """Everything progress depends on for one learner, loaded with four queries for ALL topics at once."""
    quiz_best: dict[tuple[str, str, str], tuple[int, int, int]]     # (topic, module, section) → (best, total, attempts)
    proj_best: dict[tuple[str, str], tuple[int, int]]               # (topic, module) → (best, attempts)
    skipped: set[tuple[str, str]]                                    # (topic, module) projects deferred
    solved: set[str]                                                 # practice-problem slugs
    certificates: dict[str, Certificate]                             # topic → certificate earned
    view_modes: set[str]                                             # topics in view-only mode
    enrolled: dict[str, Any]                                         # topic → enrollment date (registered courses)
    unlocked: set[str] = field(default_factory=set)                  # courses fully open (app/pricing.py)
    placed: set[tuple[str, str]] = field(default_factory=set)        # (topic, module) skipped by the placement test
    placement_taken: set[str] = field(default_factory=set)           # topics whose placement test was taken
    prices: dict[str, Any] = field(default_factory=dict)             # topic → pricing.Price


def load_activity(db: Session, user: User, *, earned_here: bool = False) -> Activity:
    """earned_here: leave out results brought in with "Import a data file" (for certificates)."""
    quiz_only = (QuizAttempt.imported.is_(False),) if earned_here else ()
    proj_only = (ProjectSubmission.imported.is_(False),) if earned_here else ()
    quiz_rows = db.execute(
        select(
            QuizAttempt.topic_slug,
            QuizAttempt.module_slug,
            QuizAttempt.section_slug,
            func.max(QuizAttempt.score),
            func.max(QuizAttempt.total),
            func.count(QuizAttempt.id),
        )
        .where(QuizAttempt.user_id == user.id, *quiz_only)
        .group_by(QuizAttempt.topic_slug, QuizAttempt.module_slug, QuizAttempt.section_slug)
    ).all()
    proj_rows = db.execute(
        select(ProjectSubmission.topic_slug, ProjectSubmission.module_slug, func.max(ProjectSubmission.score), func.count(ProjectSubmission.id))
        .where(ProjectSubmission.user_id == user.id, *proj_only)
        .group_by(ProjectSubmission.topic_slug, ProjectSubmission.module_slug)
    ).all()
    # deferred projects and modules the placement test skipped, in one query
    skips = db.execute(union_all(
        select(ProjectSkip.topic_slug, ProjectSkip.module_slug, literal("skip")).where(ProjectSkip.user_id == user.id),
        select(ModulePlacement.topic_slug, ModulePlacement.module_slug, literal("placed")).where(ModulePlacement.user_id == user.id),
        select(PlacementTest.topic_slug, literal(""), literal("test")).where(PlacementTest.user_id == user.id),
    )).all()
    solved = db.scalars(select(ProblemProgress.slug).where(ProblemProgress.user_id == user.id)).all()
    certificates = db.scalars(select(Certificate).where(Certificate.user_id == user.id)).all()
    view_modes = db.scalars(select(TopicViewMode.topic_slug).where(TopicViewMode.user_id == user.id)).all()
    enrolled = db.execute(select(Enrollment.topic_slug, Enrollment.created_at).where(Enrollment.user_id == user.id)).all()
    prices = pricing.all_prices(db)
    return Activity(
        quiz_best={(t, m, s): (best, total, n) for t, m, s, best, total, n in quiz_rows},
        proj_best={(t, m): (best, n) for t, m, best, n in proj_rows},
        skipped={(t, m) for t, m, kind in skips if kind == "skip"},
        placed={(t, m) for t, m, kind in skips if kind == "placed"},
        placement_taken={t for t, _m, kind in skips if kind == "test"},
        solved=set(solved),
        certificates={c.topic_slug: c for c in certificates},
        view_modes=set(view_modes),
        enrolled={t: at for t, at in enrolled},
        unlocked=pricing.unlocked_topics(db, user, prices),
        prices=prices,
    )


def enrolled_topics(db: Session, user: User) -> set[str]:
    """Slugs of the courses the learner is enrolled in (call as progress.enrolled_topics so tests can stub it)."""
    return set(db.scalars(select(Enrollment.topic_slug).where(Enrollment.user_id == user.id)).all())


def enroll_user(db: Session, user: User, topic_slug: str) -> Enrollment:
    """Enroll the learner in a course if they aren't already (idempotent; commits)."""
    row = db.scalar(select(Enrollment).where(Enrollment.user_id == user.id, Enrollment.topic_slug == topic_slug))
    if row is None:
        row = Enrollment(user_id=user.id, topic_slug=topic_slug)
        db.add(row)
        db.commit()
    return row


def _access(slug: str, activity: Activity) -> dict[str, Any]:
    price = activity.prices.get(slug) or pricing.price_of_default(slug)
    return {"unlocked": slug in activity.unlocked, "free": price.free, "price_paise": price.price_paise,
            "xp_cost": price.xp_cost}


def all_progress(db: Session, user: User, activity: Activity | None = None) -> dict[str, dict[str, Any]]:
    """Progress for every topic, computed from one Activity load (use this for cross-topic pages)."""
    activity = activity or load_activity(db, user)
    return {slug: topic_progress(db, user, topic, activity) for slug, topic in registry.topics.items()}


def topic_progress(db: Session, user: User, topic: Topic, activity: Activity | None = None) -> dict[str, Any]:
    activity = activity or load_activity(db, user)
    quiz_best = {(m, s): v for (t, m, s), v in activity.quiz_best.items() if t == topic.slug}
    proj_best = {m: v for (t, m), v in activity.proj_best.items() if t == topic.slug}
    skipped = {m for t, m in activity.skipped if t == topic.slug}
    placed = {m for t, m in activity.placed if t == topic.slug}
    solved = activity.solved

    modules: list[dict[str, Any]] = []
    prev_complete = True
    problems_total = problems_solved = 0
    xp = 0
    for index, m in enumerate(topic.modules):
        unlocked = prev_complete
        sections = []
        prev_passed = True
        final_attempts = quiz_best.get((m.slug, TEST_SLUG), (0, 0, 0))[2] if m.test is not None else proj_best.get(m.slug, (0, 0))[1]
        for s in m.sections:
            best, total, attempts = quiz_best.get((m.slug, s.slug), (None, len(s.quiz), 0))
            passed = best is not None and quiz_passed(best, total)
            xp += (best or 0) * 10
            sections.append({
                "slug": s.slug,
                "title": s.title,
                "summary": s.summary,
                "minutes": s.minutes,
                "questions": len(s.quiz),
                "problems_total": len(s.problems),
                "problems_solved": sum(1 for pr in s.problems if pr["slug"] in solved),
                "unlocked": unlocked and (prev_passed or attempts > 0),
                "best_score": best,
                "attempts": attempts,
                "passed": passed,
            })
            prev_passed = passed
            problems_total += len(s.problems)
            problems_solved += sections[-1]["problems_solved"]
        quizzes_passed = sum(1 for s in sections if s["passed"])
        all_quizzes = quizzes_passed == len(sections)
        final_open = unlocked and (all_quizzes or final_attempts > 0)      # once opened, it stays open
        test_out = None
        if m.test is not None:
            t_best, t_total, t_attempts = quiz_best.get((m.slug, TEST_SLUG), (None, module_test_size(m), 0))
            project_passed = t_best is not None and test_passed(t_best, t_total, m.test.pass_mark)   # the final step
            xp += (t_best or 0) * 10
            project_skipped = False
            test_out = {
                "title": m.test.title,
                "summary": m.test.summary,
                "questions": module_test_size(m),
                "unlocked": final_open,
                "best_score": t_best,
                "attempts": t_attempts,
                "passed": project_passed,
                "pass_mark": m.test.pass_mark,
            }
        else:
            p_best, p_attempts = proj_best.get(m.slug, (None, 0))
            xp += p_best or 0
            project_passed = p_best is not None and p_best >= m.project.pass_mark
            project_skipped = not project_passed and m.slug in skipped       # only possible once every quiz was passed
        completed = all_quizzes and project_passed
        module_placed = m.slug in placed and not completed
        cleared = project_passed or project_skipped or module_placed     # cleared modules unlock the next one
        steps_total = len(sections) + 1
        steps_done = quizzes_passed + (1 if project_passed else 0)
        if completed:
            status = "completed"
        elif module_placed:
            status = "placed"
        elif not unlocked:
            status = "locked"
        elif project_skipped:
            status = "deferred"
        elif steps_done == 0 and not any(s["attempts"] for s in sections):
            status = "available"
        else:
            status = "in_progress"
        modules.append({
            "index": index + 1,
            "slug": m.slug,
            "title": m.title,
            "subtitle": m.subtitle,
            "description": m.description,
            "icon": m.icon,
            "color": m.color,
            "outcomes": m.outcomes,
            "status": status,
            "unlocked": unlocked,
            # past the free preview (module 1) of a course that isn't unlocked yet
            "paywalled": index > 0 and topic.slug not in activity.unlocked,
            "completed": completed,
            "cleared": cleared,
            "placed": module_placed,
            "percent": round(100 * steps_done / steps_total),
            "sections": sections,
            "quizzes_passed": quizzes_passed,
            "final": "test" if m.test is not None else "project",
            "test": test_out,
            "project": None if m.test is not None else {
                "title": m.project.title,
                "summary": m.project.summary,
                "unlocked": final_open,
                "best_score": p_best,
                "attempts": p_attempts,
                "passed": project_passed,
                "pass_mark": m.project.pass_mark,
                "skipped": project_skipped,
                "can_skip": final_open and not project_passed and not project_skipped,
            },
        })
        prev_complete = cleared

    done = sum(1 for m in modules if m["completed"])
    e_best, e_total, e_attempts = activity.quiz_best.get((topic.slug, EXAM_SLUG, EXAM_SLUG), (None, EXAM_QUESTIONS, 0))
    xp += (e_best or 0) * 10
    exam_passed = e_best is not None and test_passed(e_best, e_total, EXAM_PASS_MARK)
    cert = activity.certificates.get(topic.slug)
    topic_completed = done == len(modules) and len(modules) > 0
    exam = {
        "questions": EXAM_QUESTIONS,
        "pass_mark": EXAM_PASS_MARK,
        "unlocked": bool(modules) and all(m["cleared"] for m in modules),
        "best_score": e_best,
        "total": e_total,
        "attempts": e_attempts,
        "passed": exam_passed,
        "certificate": {"code": cert.code, "issued_at": cert.issued_at.isoformat(),
                        "timed": bool((cert.details or {}).get("timed"))} if cert else None,
        "certificate_ready": exam_passed and topic_completed,
    }
    total_steps = sum(len(m["sections"]) + 1 for m in modules) or 1
    finished_steps = sum(m["quizzes_passed"] + (1 if (m["project"] or m["test"])["passed"] else 0) for m in modules)
    return {
        "slug": topic.slug,
        "title": topic.title,
        "tagline": topic.tagline,
        "description": topic.description,
        "icon": topic.icon,
        "gradient": topic.gradient,
        "level": topic.level,
        "tags": topic.tags,
        "playground": topic.playground,
        "view_mode": topic.slug in activity.view_modes,
        "placement": {"taken": topic.slug in activity.placement_taken, "placed": sum(1 for m in modules if m["placed"]),
                      "available": topic.slug in activity.enrolled and topic.slug not in activity.placement_taken
                      and topic.slug not in activity.view_modes and len(modules) >= 2
                      and not any(m["completed"] for m in modules[1:])},
        "enrolled": topic.slug in activity.enrolled,
        "access": _access(topic.slug, activity),
        "enrolled_at": activity.enrolled[topic.slug].isoformat() if topic.slug in activity.enrolled else None,
        "modules": modules,
        "modules_completed": done,
        "projects_deferred": sum(1 for m in modules if m["project"] and m["project"]["skipped"]),
        "projects_total": sum(1 for m in modules if m["project"]),
        "tests_total": sum(1 for m in modules if m["test"]),
        "modules_total": len(modules),
        "sections_total": sum(len(m["sections"]) for m in modules),
        "percent": round(100 * finished_steps / total_steps),
        "xp": xp,
        "problems_total": problems_total,
        "problems_solved": problems_solved,
        "completed": topic_completed,
        "exam": exam,
    }
