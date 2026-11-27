"""Pomodoro focus sessions: record completed focus blocks and summarise them for the dashboard.

The timer itself runs in the browser (it must keep working across page changes and survive reloads). When a focus
block finishes, the browser posts it here; breaks aren't stored. Days are the learner's local days (tz offset).
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .content.loader import registry
from .models import FocusSession, User, utcnow

MAX_MINUTES = 180


def _local_day(dt: datetime, offset_min: int) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return (dt.astimezone(timezone.utc) + timedelta(minutes=offset_min)).date()


def _lesson(topic: str | None, module: str | None, section: str | None) -> tuple[str | None, str | None, str | None]:
    """Keep the lesson reference only if it exists (a stale or made-up slug is dropped, not stored)."""
    t = registry.topic(topic) if topic else None
    if not t:
        return None, None, None
    m = t.module(module) if module else None
    if not m:
        return t.slug, None, None
    s = next((x for x in m.sections if x.slug == section), None) if section else None
    return t.slug, m.slug, s.slug if s else None


def record(db: Session, user: User, minutes: int, started_at: datetime | None = None, topic: str | None = None,
           module: str | None = None, section: str | None = None, label: str = "") -> FocusSession:
    minutes = max(1, min(MAX_MINUTES, int(minutes)))
    now = utcnow()
    start = started_at or now - timedelta(minutes=minutes)
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    if start > now or start < now - timedelta(days=2):     # clamp clocks that are off or replayed old sessions
        start = now - timedelta(minutes=minutes)
    t, m, s = _lesson(topic, module, section)
    row = FocusSession(user_id=user.id, started_at=start, minutes=minutes, topic_slug=t, module_slug=m, section_slug=s,
                       label=(label or "").strip()[:120])
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _titles(topic: str | None, module: str | None, section: str | None) -> dict[str, Any] | None:
    t = registry.topic(topic) if topic else None
    if not t:
        return None
    m = t.module(module) if module else None
    s = next((x for x in m.sections if x.slug == section), None) if m and section else None
    return {"topic": {"slug": t.slug, "title": t.title},
            "module": {"slug": m.slug, "title": m.title} if m else None,
            "section": {"slug": s.slug, "title": s.title} if s else None}


def stats(db: Session, user: User, offset_min: int = 0, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    today = _local_day(now, offset_min)
    rows = db.scalars(select(FocusSession).where(FocusSession.user_id == user.id).order_by(FocusSession.started_at)).all()

    per_day: dict[date, list[FocusSession]] = defaultdict(list)
    for r in rows:
        per_day[_local_day(r.started_at, offset_min)].append(r)

    week = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        sessions = per_day.get(d, [])
        week.append({"date": d.isoformat(), "sessions": len(sessions), "minutes": sum(s.minutes for s in sessions)})

    # current streak: consecutive days with at least one pomodoro, ending today (or yesterday if none yet today)
    streak, d = 0, today if per_day.get(today) else today - timedelta(days=1)
    while per_day.get(d):
        streak += 1
        d -= timedelta(days=1)

    week_start = today - timedelta(days=6)
    by_topic: Counter = Counter()
    for r in rows:
        if r.topic_slug and _local_day(r.started_at, offset_min) >= week_start:
            by_topic[r.topic_slug] += r.minutes
    top_topics = []
    for slug, minutes in by_topic.most_common(3):
        t = registry.topic(slug)
        if t:
            top_topics.append({"slug": slug, "title": t.title, "gradient": t.gradient, "minutes": minutes})

    today_rows = per_day.get(today, [])
    return {
        "date": today.isoformat(),
        "today": {"sessions": len(today_rows), "minutes": sum(r.minutes for r in today_rows)},
        "week": week,
        "week_minutes": sum(w["minutes"] for w in week),
        "streak": streak,
        "total": {"sessions": len(rows), "minutes": sum(r.minutes for r in rows)},
        "top_topics": top_topics,
        "recent": [{"started_at": r.started_at.isoformat(), "minutes": r.minutes, "label": r.label,
                    "lesson": _titles(r.topic_slug, r.module_slug, r.section_slug)} for r in reversed(rows[-5:])],
    }
