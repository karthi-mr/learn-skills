"""Quiz mistakes come back in the daily review until they stick.

A question answered wrong (or skipped) in a section quiz — or missed in the daily review itself — is kept here and
asked again in the daily review: 1 day later, then 3, then 7. Each right answer moves it along; a wrong one starts it
over. After three right answers in a row it's cleared. Due mistakes come before the usual review questions.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import QuizMistake, User

INTERVALS = (1, 3, 7)            # days until the next ask, by box 1…3; a right answer in box 3 clears it


def record_quiz(db: Session, user: User, topic: str, module: str, section: str, answers: list[int | None],
                correct: list[int], today: date) -> int:
    """Remember the questions answered wrong in a section quiz (answers and correct options in authored order).
    The caller commits. Returns how many were wrong."""
    wrong = [i for i, (a, c) in enumerate(zip(answers, correct)) if a != c]
    for i in wrong:
        miss(db, user, topic, module, section, i, today)
    return len(wrong)


def _row(db: Session, user: User, topic: str, module: str, section: str, index: int) -> QuizMistake | None:
    return db.scalar(select(QuizMistake).where(
        QuizMistake.user_id == user.id, QuizMistake.topic_slug == topic, QuizMistake.module_slug == module,
        QuizMistake.section_slug == section, QuizMistake.qindex == index))


def miss(db: Session, user: User, topic: str, module: str, section: str, index: int, today: date) -> None:
    row = _row(db, user, topic, module, section, index)
    if row is None:
        db.add(QuizMistake(user_id=user.id, topic_slug=topic, module_slug=module, section_slug=section, qindex=index,
                           box=1, due=today + timedelta(days=INTERVALS[0]), misses=1))
    else:
        row.box, row.due, row.misses = 1, today + timedelta(days=INTERVALS[0]), (row.misses or 0) + 1


def due(db: Session, user: User, today: date) -> list[QuizMistake]:
    return list(db.scalars(select(QuizMistake).where(QuizMistake.user_id == user.id, QuizMistake.due <= today)
                           .order_by(QuizMistake.due, QuizMistake.id)))


def answered(db: Session, user: User, topic: str, module: str, section: str, index: int, correct: bool,
             today: date) -> dict[str, Any] | None:
    """Move a mistake along after a review answer (adds one if a review question is missed). The caller commits.
    → {"cleared": bool, "next_in_days": int | None} for a question that is (now) a mistake, else None."""
    row = _row(db, user, topic, module, section, index)
    if not correct:
        miss(db, user, topic, module, section, index, today)
        return {"cleared": False, "next_in_days": INTERVALS[0]}
    if row is None:
        return None
    if row.box >= len(INTERVALS):
        db.delete(row)
        return {"cleared": True, "next_in_days": None}
    row.box += 1
    row.due = today + timedelta(days=INTERVALS[row.box - 1])
    return {"cleared": False, "next_in_days": INTERVALS[row.box - 1]}
