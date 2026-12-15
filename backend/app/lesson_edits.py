"""Admin → Lessons: edit the text of a built-in lesson (title, summary, the lesson itself) without touching the
course files.

Edits live in the lesson_overrides table and are applied over the courses read from the files: at start-up, after
"Reload content", and on every save. The file's own text is kept on the lesson (`_orig`), so "Reset to the original"
deletes the row and puts it back. Quizzes, projects and exercises stay file-only (they're graded). One server
process holds the registry, so a save shows up for everyone at once; search re-indexes itself (registry._combine
makes a new topics dict).
"""

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .content.loader import Section, registry
from .models import LessonOverride, utcnow

MAX_CONTENT = 200_000
MAX_SUMMARY = 1_000
MAX_TITLE = 200


def _original(sec: Section) -> tuple[str, str, str]:
    orig = getattr(sec, "_orig", None)
    if orig is None:
        orig = (sec.title, sec.summary, sec.content)
        sec._orig = orig                                   # type: ignore[attr-defined]
    return orig


def find(topic_slug: str, module_slug: str, section_slug: str) -> Section:
    topic = registry.file_topics.get(topic_slug)
    module = topic.module(module_slug) if topic else None
    section = next((s for s in module.sections if s.slug == section_slug), None) if module else None
    if section is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such lesson in the built-in courses")
    return section


def apply(db: Session) -> int:
    """Put every file lesson back to its own text, then apply the saved edits (returns how many were applied)."""
    for topic in registry.file_topics.values():
        for module in topic.modules:
            for sec in module.sections:
                if getattr(sec, "_orig", None) is not None:
                    sec.title, sec.summary, sec.content = sec._orig  # type: ignore[attr-defined]
    applied = 0
    for row in db.scalars(select(LessonOverride)).all():
        try:
            sec = find(row.topic_slug, row.module_slug, row.section_slug)
        except HTTPException:
            continue                                       # the lesson left the course files: keep the row, skip it
        _original(sec)
        sec.title, sec.summary, sec.content = row.title, row.summary, row.content
        applied += 1
    registry._combine()                                    # a new topics dict: search and caches see the change
    return applied


def tree(db: Session) -> list[dict[str, Any]]:
    edited = {(r.topic_slug, r.module_slug, r.section_slug) for r in db.scalars(select(LessonOverride)).all()}
    return [{
        "slug": t.slug, "title": t.title,
        "modules": [{"slug": m.slug, "title": m.title, "sections": [
            {"slug": s.slug, "title": s.title, "edited": (t.slug, m.slug, s.slug) in edited} for s in m.sections]}
            for m in t.modules],
    } for t in sorted(registry.file_topics.values(), key=lambda t: t.order)]


def get(db: Session, topic_slug: str, module_slug: str, section_slug: str) -> dict[str, Any]:
    sec = find(topic_slug, module_slug, section_slug)
    title, summary, content = _original(sec)
    row = db.scalar(select(LessonOverride).where(LessonOverride.topic_slug == topic_slug, LessonOverride.module_slug == module_slug,
                                                 LessonOverride.section_slug == section_slug))
    return {"title": sec.title, "summary": sec.summary, "content": sec.content,
            "original": {"title": title, "summary": summary, "content": content},
            "edited": row is not None, "updated_by": row.updated_by if row else None,
            "updated_at": row.updated_at.isoformat() if row else None}


def save(db: Session, topic_slug: str, module_slug: str, section_slug: str, title: str, summary: str, content: str,
         by: str) -> bool:
    """Save an edit (True), or drop it when the text is back to the file's own (False). The caller commits."""
    sec = find(topic_slug, module_slug, section_slug)
    title, summary = title.strip(), summary.strip()
    if not title:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A lesson needs a title.")
    if len(title) > MAX_TITLE or len(summary) > MAX_SUMMARY or len(content) > MAX_CONTENT:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                            f"Too long: titles up to {MAX_TITLE} characters, summaries {MAX_SUMMARY}, lessons {MAX_CONTENT:,}.")
    row = db.scalar(select(LessonOverride).where(LessonOverride.topic_slug == topic_slug, LessonOverride.module_slug == module_slug,
                                                 LessonOverride.section_slug == section_slug))
    if (title, summary, content) == _original(sec):
        if row is not None:
            db.delete(row)
        return False
    if row is None:
        row = LessonOverride(topic_slug=topic_slug, module_slug=module_slug, section_slug=section_slug,
                             title=title, summary=summary, content=content, updated_by=by)
        db.add(row)
    else:
        row.title, row.summary, row.content, row.updated_by = title, summary, content, by
        row.updated_at = utcnow()
    return True


def reset(db: Session, topic_slug: str, module_slug: str, section_slug: str) -> bool:
    find(topic_slug, module_slug, section_slug)
    row = db.scalar(select(LessonOverride).where(LessonOverride.topic_slug == topic_slug, LessonOverride.module_slug == module_slug,
                                                 LessonOverride.section_slug == section_slug))
    if row is None:
        return False
    db.delete(row)
    return True
