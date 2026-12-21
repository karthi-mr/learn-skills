"""Import a "Download my data" file (GET /api/auth/export) into this account — to move to another SkillForge install.

It merges, never overwrites wholesale:
  • notes and bookmarks, flashcard progress and study plans: the newer copy wins;
  • history (quiz attempts, project results, focus sessions, solved problems, pins, saved notebooks…): rows that
    are already here are skipped, so importing the same file twice changes nothing.
Certificates and share links aren't imported — their codes must be unique on each server (earn / share them again).
Quiz, module-test and project results are imported as `imported`: they open the next lessons, but a certificate
needs results earned on this server (the file is plain JSON, so it could say anything). Final exams aren't imported.
Every value is checked against the column it goes into (type, length); anything unexpected is skipped.
"""
from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, Date, DateTime, Integer, String, select
from sqlalchemy.orm import Session

from .attempts import EXAM_SLUG
from .models import (
    Enrollment,
    FlashcardReview,
    FocusSession,
    LessonNote,
    ModulePlacement,
    PlacementTest,
    PlaygroundNotebook,
    PlaygroundSnippet,
    ProblemProgress,
    ProjectSkip,
    ProjectSubmission,
    QuizAttempt,
    StudyPlan,
    TopicPin,
    TopicViewMode,
    User,
)

MAX_ROWS = 20_000            # per table — far above a real learner's history

# table name in the export → (model, columns that identify the same row, column deciding which copy is newer or None)
TABLES: dict[str, tuple[Any, tuple[str, ...], str | None]] = {
    "quiz_attempts": (QuizAttempt, ("topic_slug", "module_slug", "section_slug", "created_at"), None),
    "project_submissions": (ProjectSubmission, ("topic_slug", "module_slug", "created_at"), None),
    "problem_progress": (ProblemProgress, ("slug",), None),
    "topic_pins": (TopicPin, ("topic_slug",), None),
    "project_skips": (ProjectSkip, ("topic_slug", "module_slug"), None),
    "placement_tests": (PlacementTest, ("topic_slug",), None),
    "module_placements": (ModulePlacement, ("topic_slug", "module_slug"), None),
    "lesson_notes": (LessonNote, ("topic_slug", "module_slug", "section_slug"), "updated_at"),
    "topic_view_modes": (TopicViewMode, ("topic_slug",), None),
    "enrollments": (Enrollment, ("topic_slug",), None),
    "flashcard_reviews": (FlashcardReview, ("card_id",), "last_reviewed"),
    "focus_sessions": (FocusSession, ("started_at",), None),
    "study_plans": (StudyPlan, ("topic_slug",), "created_at"),
    "playground_notebooks": (PlaygroundNotebook, ("title", "created_at"), None),
    "playground_snippets": (PlaygroundSnippet, ("title", "created_at"), "updated_at"),
}
NOT_IMPORTED = ("certificates", "path_certificates", "shared_playgrounds", "course_unlocks", "coupon_redemptions", "payments",
                "access_passes", "lesson_feedback")


class ImportError_(ValueError):
    """The file isn't a SkillForge export."""


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _coerce(col: Any, value: Any) -> Any:
    """`value` as the column's type, or raise ValueError."""
    t = col.type
    if value is None:
        if col.nullable:
            return None
        raise ValueError("null")
    if isinstance(t, DateTime):
        return _aware(datetime.fromisoformat(str(value)))
    if isinstance(t, Date):
        return date.fromisoformat(str(value)[:10])
    if isinstance(t, Boolean):
        if isinstance(value, bool):
            return value
        raise ValueError("bool")
    if isinstance(t, Integer):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("int")
        return int(value)
    if isinstance(t, String):
        if not isinstance(value, str):
            raise ValueError("str")
        return value[: t.length] if t.length else value
    if isinstance(t, JSON):
        if not isinstance(value, (dict, list)):
            raise ValueError("json")
        return value
    raise ValueError("type")


def _clean(model: Any, raw: Any) -> dict[str, Any] | None:
    """The row's columns, checked — or None if it can't go in."""
    if not isinstance(raw, dict):
        return None
    out: dict[str, Any] = {}
    for col in model.__table__.columns:
        if col.name in ("id", "user_id"):
            continue
        if col.name not in raw:
            if col.nullable or col.default is not None or col.server_default is not None:
                continue
            return None                                   # a required value is missing
        try:
            out[col.name] = _coerce(col, raw[col.name])
        except (ValueError, TypeError):
            return None
    return out


def _key(row: dict[str, Any] | Any, cols: tuple[str, ...]) -> tuple:
    get = row.get if isinstance(row, dict) else (lambda c: getattr(row, c))
    return tuple(_aware(v) if isinstance(v, datetime) else v for v in (get(c) for c in cols))


def import_data(db: Session, user: User, data: Any) -> dict[str, Any]:
    """Merge an export into `user`'s account. → {"tables": {name: {added, updated, skipped}}, "not_imported": […]}"""
    if not isinstance(data, dict) or not any(k in data for k in TABLES) or "profile" not in data:
        raise ImportError_("This isn't a SkillForge data file — use “Download my data” on the other install.")
    report: dict[str, dict[str, int]] = {}
    for name, (model, key_cols, newer_col) in TABLES.items():
        rows = data.get(name) or []
        if not isinstance(rows, list):
            continue
        counts = {"added": 0, "updated": 0, "skipped": 0}
        existing = {_key(r, key_cols): r for r in db.scalars(select(model).where(model.user_id == user.id)).all()}
        for raw in rows[:MAX_ROWS]:
            clean = _clean(model, raw)
            if clean is None or (model is QuizAttempt and clean.get("module_slug") == EXAM_SLUG):
                counts["skipped"] += 1                    # final exams are taken here, never imported
                continue
            if model in (QuizAttempt, ProjectSubmission):
                clean["imported"] = True                  # the file isn't signed: these don't count for certificates
            k = _key(clean, key_cols)
            here = existing.get(k)
            if here is None:
                obj = model(user_id=user.id, **clean)
                db.add(obj)
                existing[k] = obj
                counts["added"] += 1
            elif newer_col and clean.get(newer_col) is not None and _aware_or(clean[newer_col]) > _aware_or(getattr(here, newer_col)):
                for c, v in clean.items():
                    setattr(here, c, v)
                counts["updated"] += 1
            else:
                counts["skipped"] += 1
        report[name] = counts
    db.commit()
    return {"tables": report, "not_imported": [t for t in NOT_IMPORTED if data.get(t)]}


def _aware_or(v: Any) -> Any:
    if isinstance(v, datetime):
        return _aware(v)
    if isinstance(v, date):
        return datetime(v.year, v.month, v.day, tzinfo=UTC)
    return datetime.min.replace(tzinfo=UTC)
