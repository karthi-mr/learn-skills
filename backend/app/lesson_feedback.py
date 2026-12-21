""""Was this lesson helpful?" — a thumbs up or down per learner and lesson, with an optional comment.
Admin → Insights lists the lessons learners found least helpful, with their comments, so you know what to rewrite."""
from __future__ import annotations

from typing import Any

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from .content.loader import registry
from .models import LessonFeedback, User

MAX_COMMENT = 1000


def mine(db: Session, user: User, t: str, m: str, s: str) -> dict[str, Any]:
    row = _row(db, user, t, m, s)
    return {"helpful": row.helpful if row else None, "comment": row.comment if row else ""}


def _row(db: Session, user: User, t: str, m: str, s: str) -> LessonFeedback | None:
    return db.scalar(select(LessonFeedback).where(LessonFeedback.user_id == user.id, LessonFeedback.topic_slug == t,
                                                  LessonFeedback.module_slug == m, LessonFeedback.section_slug == s))


def save(db: Session, user: User, t: str, m: str, s: str, helpful: bool | None, comment: str | None) -> dict[str, Any]:
    """Set (or with helpful=None, take back) your answer. The comment is kept with the answer."""
    row = _row(db, user, t, m, s)
    if helpful is None:
        if row is not None:
            db.delete(row)
            db.commit()
        return {"helpful": None, "comment": ""}
    if row is None:
        row = LessonFeedback(user_id=user.id, topic_slug=t, module_slug=m, section_slug=s, helpful=helpful, comment="")
        db.add(row)
    row.helpful = helpful
    if comment is not None:
        row.comment = comment.strip()[:MAX_COMMENT]
    db.commit()
    return {"helpful": row.helpful, "comment": row.comment}


def _title(t: str, m: str, s: str) -> tuple[str, str, str] | None:
    topic = registry.topic(t)
    module = topic.module(m) if topic else None
    section = next((x for x in module.sections if x.slug == s), None) if module else None
    return (topic.title, module.title, section.title) if section else None


def report(db: Session, topic_slug: str | None = None, limit: int = 30) -> dict[str, Any]:
    """Lessons with any answers, least helpful first (most 👎, then lowest share of 👍), with recent comments."""
    down = func.sum(case((LessonFeedback.helpful.is_(False), 1), else_=0))
    up = func.sum(case((LessonFeedback.helpful.is_(True), 1), else_=0))
    q = select(LessonFeedback.topic_slug, LessonFeedback.module_slug, LessonFeedback.section_slug, up, down,
               func.max(LessonFeedback.updated_at)).group_by(
        LessonFeedback.topic_slug, LessonFeedback.module_slug, LessonFeedback.section_slug)
    if topic_slug:
        q = q.where(LessonFeedback.topic_slug == topic_slug)
    rows = db.execute(q).all()
    lessons = []
    for t, m, s, ups, downs, last in rows:
        names = _title(t, m, s)
        if names is None:
            continue                                   # lesson removed since
        ups, downs = int(ups or 0), int(downs or 0)
        lessons.append({"topic": t, "module": m, "section": s, "course": names[0], "module_title": names[1],
                        "title": names[2], "up": ups, "down": downs, "helpful_pct": round(100 * ups / (ups + downs)),
                        "last_at": last.isoformat() if last else None, "comments": []})
    lessons.sort(key=lambda r: (-r["down"], r["helpful_pct"], r["title"]))
    lessons = lessons[:limit]
    for r in lessons:
        r["comments"] = [{"helpful": h, "text": c, "at": at.isoformat()} for h, c, at in db.execute(
            select(LessonFeedback.helpful, LessonFeedback.comment, LessonFeedback.updated_at).where(
                LessonFeedback.topic_slug == r["topic"], LessonFeedback.module_slug == r["module"],
                LessonFeedback.section_slug == r["section"], LessonFeedback.comment != "")
            .order_by(LessonFeedback.updated_at.desc()).limit(5))]
    totals = db.execute(select(up, down).select_from(LessonFeedback).where(
        LessonFeedback.topic_slug == topic_slug if topic_slug else True)).one()
    return {"lessons": lessons, "up": int(totals[0] or 0), "down": int(totals[1] or 0)}
