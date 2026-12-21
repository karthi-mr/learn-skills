"""Study tools around the lessons: practice problems, stats and goals, insights and the summary, bookmarks, notes and
the glossary, daily review, flashcards, the focus timer, the study planner and search."""
from datetime import date, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import flashcards as flashcard_srs
from .. import focus as focus_log
from .. import insights as learner_insights
from .. import lesson_feedback, nudges, planner, pricing
from .. import review as daily_review
from ..attempts import EXAM_SLUG, TEST_SLUG
from ..content.loader import registry
from ..glossary import glossary as build_glossary
from ..models import LessonNote, ProblemProgress, ProjectSubmission, QuizAttempt, User
from ..progress import all_progress, enroll_user, load_activity, quiz_passed, topic_progress
from ..ratelimit import limiter
from ..search import search as search_lessons
from .learn import DB, CurrentUser, _attempt_label, _module, _section, _topic

router = APIRouter(prefix="/api", tags=["study"])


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
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Invalid problem slug")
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
    spent, bonus = pricing.xp_ledger(db, user)
    return {
        "xp": xp,
        "xp_spent": spent,                                # unlocking courses with XP spends it…
        "xp_referrals": bonus,                            # …friends you invited add spendable XP…
        "xp_balance": max(0, xp - (user.xp_imported or 0) + bonus - spent),   # …but the level stays with what you earned
        "xp_imported": user.xp_imported or 0,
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
    activity = load_activity(db, user)
    progress = all_progress(db, user, activity)
    loaded = learner_insights._load(db, user)
    return {
        "stats": _stats(db, user, progress),
        "nudges": nudges.certificate_nudges(progress, activity.enrolled),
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


class FeedbackIn(BaseModel):
    helpful: bool | None = None                      # None takes your answer back
    comment: str | None = Field(default=None, max_length=lesson_feedback.MAX_COMMENT)


@router.get("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/feedback")
def get_feedback(topic_slug: str, module_slug: str, section_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    _section(_module(_topic(topic_slug), module_slug), section_slug)
    return lesson_feedback.mine(db, user, topic_slug, module_slug, section_slug)


@router.put("/topics/{topic_slug}/modules/{module_slug}/sections/{section_slug}/feedback")
def save_feedback(topic_slug: str, module_slug: str, section_slug: str, body: FeedbackIn, db: DB,
                  user: CurrentUser) -> dict[str, Any]:
    """"Was this lesson helpful?" — your thumbs up or down, and what could be better."""
    _section(_module(_topic(topic_slug), module_slug), section_slug)
    limiter.hit(f"lesson-feedback:{user.id}", 120, 3600, "You've sent a lot of lesson feedback in the last hour")
    return lesson_feedback.save(db, user, topic_slug, module_slug, section_slug, body.helpful, body.comment)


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
def answer_daily_review(body: ReviewAnswer, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Check a review answer (practice only — progress and XP are unchanged; wrong answers come back later)."""
    result = daily_review.check_answer(db, user, body.topic, body.module, body.section, body.index, body.choice, tz_offset)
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
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


@router.put("/me/plans/{topic_slug}")
def save_plan(topic_slug: str, body: PlanIn, db: DB, user: CurrentUser, tz_offset: TzOffset = 0) -> dict[str, Any]:
    """Create or replace the plan for a topic; progress is measured from today. Planning a course enrolls you in it."""
    _topic(topic_slug)
    enroll_user(db, user, topic_slug)
    try:
        return planner.save(db, user, _topic(topic_slug), body.target_date, planner.parse_days(body.study_days), tz_offset)
    except planner.PlanError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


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
            access[t] = {(m["slug"], s["slug"]): s["unlocked"] and progress["enrolled"]
                         for m in progress["modules"] for s in m["sections"]}
            access[t]["enrolled"] = progress["enrolled"]
        hit["enrolled"] = access[t]["enrolled"]
        hit["unlocked"] = access[t].get((hit["module"]["slug"], hit["section"]["slug"]), False)
        # a paid lesson's text stays behind the paywall: no snippet until the course is unlocked (many searches
        # could otherwise piece a course together)
        topic = registry.topic(t)
        hit["paywalled"] = bool(topic and not pricing.is_preview_module(topic, hit["module"]["slug"])
                                and not (activity.prices.get(t) or pricing.price_of(db, t)).free and t not in activity.unlocked)
        if hit["paywalled"]:
            hit["snippet"] = ""
    return {"query": q, "results": hits}
