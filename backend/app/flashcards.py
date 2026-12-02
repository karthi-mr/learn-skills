"""Spaced-repetition flashcards.

Every ```flashcards block in a lesson ("front :: back" per line) becomes reviewable cards once the learner has passed
that lesson's quiz. Scheduling uses Leitner boxes: "Got it" moves a card up one box (two for "Easy") and spaces the
next review further out; "Again" sends it back to box 1, due tomorrow. New cards are introduced at most
NEW_PER_DAY a day so a big backlog never turns into a wall of cards.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .content.loader import registry
from .models import FlashcardReview, QuizAttempt, User, utcnow
from . import progress
from .progress import quiz_passed

INTERVALS = [1, 3, 7, 16, 35, 90]        # days until the next review, by box 1…6
MAX_BOX = len(INTERVALS)
MATURE_BOX = 4                           # a card reviewed at ≥ 16-day spacing counts as "learned"
NEW_PER_DAY = 10
SESSION_LIMIT = 30
GRADES = ("again", "good", "easy")

_FENCE = re.compile(r"```flashcards\n(.*?)```", re.S)
_cache: dict[str, Any] = {"key": None, "cards": [], "by_id": {}}


@dataclass(frozen=True)
class Card:
    id: str
    topic: str
    module: str
    section: str
    front: str
    back: str
    order: tuple[int, int, int, int]          # topic order, module index, section index, card index


def card_id(topic: str, module: str, section: str, front: str) -> str:
    return hashlib.sha256(f"{topic}|{module}|{section}|{front}".encode()).hexdigest()[:16]


def all_cards() -> tuple[list[Card], dict[str, Card]]:
    key = id(registry.topics)
    if _cache["key"] != key:
        cards: list[Card] = []
        for topic in registry.topics.values():
            for mi, module in enumerate(topic.modules):
                for si, section in enumerate(module.sections):
                    n = 0
                    for block in _FENCE.findall(section.content):
                        for line in block.splitlines():
                            if "::" not in line:
                                continue
                            front, back = (part.strip() for part in line.split("::", 1))
                            if not front or not back:
                                continue
                            cards.append(Card(card_id(topic.slug, module.slug, section.slug, front), topic.slug, module.slug,
                                              section.slug, front, back, (topic.order, mi, si, n)))
                            n += 1
        _cache.update(key=key, cards=cards, by_id={c.id: c for c in cards})
    return _cache["cards"], _cache["by_id"]


def _passed_sections(db: Session, user: User) -> set[tuple[str, str, str]]:
    rows = db.execute(select(QuizAttempt.topic_slug, QuizAttempt.module_slug, QuizAttempt.section_slug,
                             QuizAttempt.score, QuizAttempt.total).where(QuizAttempt.user_id == user.id))
    enrolled = progress.enrolled_topics(db, user)            # only courses the learner is enrolled in
    return {(t, m, s) for t, m, s, score, total in rows if t in enrolled and quiz_passed(score, total)}


def local_today(offset_min: int = 0, now: datetime | None = None) -> date:
    return ((now or datetime.now(UTC)) + timedelta(minutes=offset_min)).date()


def _payload(card: Card, row: FlashcardReview | None) -> dict[str, Any]:
    topic = registry.topic(card.topic)
    module = topic.module(card.module)
    section = next(s for s in module.sections if s.slug == card.section)
    return {
        "id": card.id, "front": card.front, "back": card.back,
        "box": row.box if row else 0, "new": row is None,
        "topic": {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient},
        "module": {"slug": module.slug, "title": module.title},
        "section": {"slug": section.slug, "title": section.title},
    }


def session(db: Session, user: User, offset_min: int = 0, now: datetime | None = None) -> dict[str, Any]:
    """Today's cards: reviews that are due, then up to NEW_PER_DAY new cards from passed lessons."""
    today = local_today(offset_min, now)
    cards, by_id = all_cards()
    passed = _passed_sections(db, user)
    eligible = [c for c in cards if (c.topic, c.module, c.section) in passed]
    rows = {r.card_id: r for r in db.scalars(select(FlashcardReview).where(FlashcardReview.user_id == user.id))}

    due_rows = sorted((r for r in rows.values() if r.due <= today and r.card_id in by_id), key=lambda r: (r.due, r.box))
    new_today = sum(1 for r in rows.values() if r.first_seen == today)
    unseen = [c for c in eligible if c.id not in rows]
    new_cards = sorted(unseen, key=lambda c: c.order)[: max(0, NEW_PER_DAY - new_today)]

    queue = [_payload(by_id[r.card_id], r) for r in due_rows] + [_payload(c, None) for c in new_cards]
    future = [r.due for r in rows.values() if r.due > today]
    return {
        "date": today.isoformat(),
        "cards": queue[:SESSION_LIMIT],
        "counts": {
            "due": len(due_rows),
            "new": len(new_cards),
            "unseen": len(unseen),
            "eligible": len(eligible),
            "learning": sum(1 for r in rows.values() if r.box < MATURE_BOX),
            "learned": sum(1 for r in rows.values() if r.box >= MATURE_BOX),
        },
        "next_due": min(future).isoformat() if future else None,
        "intervals": INTERVALS,
    }


def grade(db: Session, user: User, cid: str, result: str, offset_min: int = 0, now: datetime | None = None) -> dict[str, Any] | None:
    """Record a review. Returns None if the card doesn't exist or its lesson hasn't been passed."""
    _, by_id = all_cards()
    card = by_id.get(cid)
    if card is None or result not in GRADES or (card.topic, card.module, card.section) not in _passed_sections(db, user):
        return None
    today = local_today(offset_min, now)
    row = db.scalar(select(FlashcardReview).where(FlashcardReview.user_id == user.id, FlashcardReview.card_id == cid))
    if row is None:
        row = FlashcardReview(user_id=user.id, card_id=cid, topic_slug=card.topic, box=0, due=today, first_seen=today,
                              reviews=0, lapses=0)
        db.add(row)
    if result == "again":
        row.box = 1
        row.lapses = (row.lapses or 0) + (1 if row.reviews else 0)
    else:
        row.box = min(MAX_BOX, (row.box or 0) + (2 if result == "easy" else 1))
    interval = INTERVALS[row.box - 1]
    row.due = today + timedelta(days=interval)
    row.reviews = (row.reviews or 0) + 1
    row.last_reviewed = utcnow()
    db.commit()
    return {"id": cid, "box": row.box, "due": row.due.isoformat(), "interval": interval}
