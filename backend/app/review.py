"""Daily review: one practice question per day, drawn from sections the learner has already passed
(spaced recall). Learners who haven't passed anything yet get a question from an opening lesson instead.

The pick is deterministic per user and local day (refreshing shows the same question); `n` asks for the
next one in the day's shuffled pool ("another question"). Answering doesn't change progress or XP.

Quiz questions the learner got wrong come first while they're due (app/mistakes.py): `n` counts through those, then
through the usual pool.
"""

from __future__ import annotations

import hashlib
import random
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import mistakes, progress
from .content.loader import registry
from .models import QuizAttempt, User
from .progress import quiz_passed, topic_progress


def _pool(db: Session, user: User) -> tuple[list[tuple[str, str, str, int]], str]:
    """(topic, module, section, question index) candidates and where they came from."""
    passed = set()
    enrolled = progress.enrolled_topics(db, user)
    for a in db.scalars(select(QuizAttempt).where(QuizAttempt.user_id == user.id)):
        if a.topic_slug in enrolled and quiz_passed(a.score, a.total):
            passed.add((a.topic_slug, a.module_slug, a.section_slug))
    pool = []
    for topic in registry.topics.values():
        for m in topic.modules:
            for s in m.sections:
                if (topic.slug, m.slug, s.slug) in passed:
                    pool += [(topic.slug, m.slug, s.slug, i) for i in range(len(s.quiz))]
    if pool:
        return pool, "passed"
    # Nothing passed yet: a taste of the very first lesson of each enrolled course (of every course if none yet).
    for topic in sorted(registry.topics.values(), key=lambda t: t.order):
        if enrolled and topic.slug not in enrolled:
            continue
        if topic.modules and topic.modules[0].sections:
            m, s = topic.modules[0], topic.modules[0].sections[0]
            pool += [(topic.slug, m.slug, s.slug, i) for i in range(len(s.quiz))]
    return pool, "starter"


def _lookup(topic_slug: str, module_slug: str, section_slug: str):
    topic = registry.topic(topic_slug)
    module = topic.module(module_slug) if topic else None
    section = next((s for s in module.sections if s.slug == section_slug), None) if module else None
    return topic, module, section


def _due_mistakes(db: Session, user: User, today) -> list[tuple[str, str, str, int]]:
    out = []
    for r in mistakes.due(db, user, today):
        _, _, section = _lookup(r.topic_slug, r.module_slug, r.section_slug)
        if section is not None and r.qindex < len(section.quiz):        # still in the course as written
            out.append((r.topic_slug, r.module_slug, r.section_slug, r.qindex))
    return out


def daily_question(db: Session, user: User, offset_min: int = 0, n: int = 0, now: datetime | None = None) -> dict[str, Any] | None:
    now = now or datetime.now(UTC)
    today = (now + timedelta(minutes=offset_min)).date()
    day = today.isoformat()
    due = _due_mistakes(db, user, today)
    pool, source = _pool(db, user)
    if n < len(due):
        t_slug, m_slug, s_slug, qi = due[n]
        source = "mistake"
    elif pool:
        seed = int.from_bytes(hashlib.sha256(f"{user.id}:{day}".encode()).digest()[:8], "big")
        order = list(range(len(pool)))
        random.Random(seed).shuffle(order)
        t_slug, m_slug, s_slug, qi = pool[order[(n - len(due)) % len(pool)]]
    else:
        return None
    topic, module, section = _lookup(t_slug, m_slug, s_slug)
    q = section.quiz[qi]
    return {
        "date": day,
        "n": n,
        "pool_size": len(pool),
        "mistakes_due": max(0, len(due) - n),
        "source": source,
        "ref": {"topic": t_slug, "module": m_slug, "section": s_slug, "index": qi},
        "topic": {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient},
        "module": {"slug": module.slug, "title": module.title},
        "section": {"slug": section.slug, "title": section.title},
        "q": q.q, "code": q.code, "code_lang": q.code_lang, "options": q.options,
    }


def check_answer(db: Session, user: User, topic_slug: str, module_slug: str, section_slug: str, index: int, choice: int,
                 offset_min: int = 0, now: datetime | None = None) -> dict[str, Any] | None:
    """Grade a review answer. Only questions from sections the learner has unlocked can be checked. A wrong answer is
    kept as a mistake to ask again; a right one moves a mistake along (or clears it)."""
    topic, module, section = _lookup(topic_slug, module_slug, section_slug)
    if not section or not 0 <= index < len(section.quiz):
        return None
    mp = next(m for m in topic_progress(db, user, topic)["modules"] if m["slug"] == module_slug)
    if not next(s for s in mp["sections"] if s["slug"] == section_slug)["unlocked"]:
        return None
    q = section.quiz[index]
    correct = choice == q.answer
    today = ((now or datetime.now(UTC)) + timedelta(minutes=offset_min)).date()
    mistake = mistakes.answered(db, user, topic_slug, module_slug, section_slug, index, correct, today)
    db.commit()
    return {"correct": correct, "answer": q.answer, "explain": q.explain, "working": q.working, "mistake": mistake}
