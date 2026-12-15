"""Placement tests: when a learner enrolls, a short test can skip the modules they already know.

A few questions from each module's lesson quizzes (PER_MODULE, spread over its lessons). Modules are placed in
order from module 1: a module is skipped when the learner gets at least PASS of its questions right AND every module
before it was skipped too — so the course always continues from the first module they didn't know. A placed module
counts as cleared (the next one opens, app/progress.py) but not as completed: its lessons stay open, and the course
certificate still needs it done. Paid modules stay paid. One attempt per course, while no module past the first is
finished yet.
"""

import random
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from . import attempts
from .attempts import Ref
from .content.loader import Module, Topic
from .models import ModulePlacement, PlacementTest, User

PER_MODULE = 3          # questions per module
PASS = 2                # right answers (of PER_MODULE) to skip a module
MAX_MODULES = 12        # a long course: only the first 12 modules are tested (30+ questions is too long)
KIND = "placement"
SCOPE = "placement"


def tested_modules(topic: Topic) -> list[Module]:
    return [m for m in topic.modules[:MAX_MODULES] if any(s.quiz for s in m.sections)]


def draw(topic: Topic) -> list[Ref]:
    """PER_MODULE questions per tested module, spread over its lessons, in module order (easiest first)."""
    rng = random.SystemRandom()
    picked: list[Ref] = []
    for m in tested_modules(topic):
        buckets = [attempts._refs(m, s.slug, s.quiz, rng) for s in m.sections if s.quiz]
        picked += attempts._spread(rng, buckets, PER_MODULE)
    return picked


def needed(asked: int) -> int:
    return min(PASS, asked)


def grade(db: Session, user: User, topic: Topic, refs: list[Ref], answers: list[int | None]) -> dict[str, Any]:
    score, review, original = attempts.grade(topic, refs, answers, with_source=True)
    per: dict[str, list[int]] = {}
    for item in original:
        q = attempts._question(topic, Ref(item["m"], item["s"], item["i"], []))
        right, asked = per.setdefault(item["m"], [0, 0])
        per[item["m"]] = [right + int(item["a"] is not None and item["a"] == q.answer), asked + 1]
    placed: list[str] = []
    for m in tested_modules(topic):
        right, asked = per.get(m.slug, [0, 0])
        if not asked or right < needed(asked):
            break
        placed.append(m.slug)
    db.add(PlacementTest(user_id=user.id, topic_slug=topic.slug, score=score, total=len(refs), placed=placed,
                         details={slug: v for slug, v in per.items()}))
    for slug in placed:
        db.add(ModulePlacement(user_id=user.id, topic_slug=topic.slug, module_slug=slug))
    db.commit()
    titles = {m.slug: m.title for m in topic.modules}
    return {
        "score": score, "total": len(refs), "review": review,
        "placed": [{"slug": s, "title": titles[s]} for s in placed],
        "modules": [{"slug": m.slug, "title": m.title, "right": per.get(m.slug, [0, 0])[0],
                     "asked": per.get(m.slug, [0, 0])[1], "placed": m.slug in placed} for m in tested_modules(topic)],
        "start": next((m.slug for m in topic.modules if m.slug not in placed), None),
    }


def require_available(progress: dict) -> None:
    p = progress["placement"]
    if p["taken"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already taken this course's placement test.")
    if not p["available"]:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "The placement test is for the start of a course: enroll first, and take it before you "
                            "finish any module past the first.")
