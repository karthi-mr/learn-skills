"""Fresh question sets for every attempt: section quizzes, module tests and topic final exams.

Every GET of a quiz draws a new attempt — question order is shuffled, every question's options are shuffled,
and module tests / final exams draw from a question *bank* (so a retake is not the same paper again).
What was served is signed into an `attempt` token (HMAC via the JWT secret) that the browser sends back with its
answers; the server grades against that token, so nothing needs storing between GET and POST and the answer key
never reaches the browser.

Stored attempts keep the answers mapped back to the ORIGINAL question/option positions, so Insights'
"most-missed questions" keep working across shuffled retakes.
"""

from __future__ import annotations

import random
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import HTTPException, status

from .config import get_settings
from .content.loader import Module, Question, Topic

settings = get_settings()

TEST_SLUG = "__test__"          # QuizAttempt.section_slug for module tests
EXAM_SLUG = "__exam__"          # QuizAttempt.module_slug AND section_slug for a topic's final exam
ATTEMPT_HOURS = 12              # an attempt token expires after this long

TEST_OWN = 10                   # a module test = 10 of its own scenario questions …
TEST_FROM_LESSONS = 5           # … + 5 drawn from the module's section quizzes
EXAM_QUESTIONS = 30
EXAM_PASS_MARK = 70             # percent
EXAM_SECONDS_PER_QUESTION = 90  # timed mode: 30 questions → 45 minutes
TIMED_GRACE_SECONDS = 30        # network / auto-submit slack


@dataclass
class Ref:
    """One served question: where it lives (`src` = section slug, or TEST_SLUG) and the option order shown."""
    module: str
    src: str
    index: int
    perm: list[int]             # perm[shown position] = original option index


def _question(topic: Topic, ref: Ref) -> Question | None:
    module = topic.module(ref.module)
    if module is None:
        return None
    if ref.src == TEST_SLUG:
        pool = module.test.questions if module.test else []
    else:
        section = next((s for s in module.sections if s.slug == ref.src), None)
        pool = section.quiz if section else []
    return pool[ref.index] if 0 <= ref.index < len(pool) else None


def _source_label(topic: Topic, ref: Ref) -> str:
    module = topic.module(ref.module)
    if ref.src == TEST_SLUG:
        return f"{module.title} · module test"
    section = next(s for s in module.sections if s.slug == ref.src)
    return f"{module.title} · {section.title}"


def _refs(module: Module, src: str, questions: list[Question], rng: random.Random) -> list[Ref]:
    out = []
    for i, q in enumerate(questions):
        perm = list(range(len(q.options)))
        rng.shuffle(perm)
        out.append(Ref(module.slug, src, i, perm))
    return out


def _lesson_refs(module: Module, rng: random.Random) -> list[Ref]:
    return [r for s in module.sections for r in _refs(module, s.slug, s.quiz, rng)]


def _spread(rng: random.Random, buckets: list[list[Ref]], n: int) -> list[Ref]:
    """Pick n refs spread as evenly as possible across buckets (round-robin over shuffled buckets)."""
    buckets = [rng.sample(b, len(b)) for b in buckets if b]
    picked: list[Ref] = []
    while len(picked) < n and any(buckets):
        for b in buckets:
            if b and len(picked) < n:
                picked.append(b.pop())
    return picked


# ---------------------------------------------------------------- drawing
def module_test_size(module: Module) -> int:
    own = len(module.test.questions)
    lessons = sum(len(s.quiz) for s in module.sections)
    return TEST_OWN + min(TEST_FROM_LESSONS, lessons) if own > TEST_OWN and lessons else own


def draw_section_quiz(module: Module, section_slug: str) -> list[Ref]:
    rng = random.SystemRandom()
    section = next(s for s in module.sections if s.slug == section_slug)
    refs = _refs(module, section.slug, section.quiz, rng)
    rng.shuffle(refs)
    return refs


def draw_module_test(module: Module) -> list[Ref]:
    rng = random.SystemRandom()
    own = _refs(module, TEST_SLUG, module.test.questions, rng)
    lessons = _lesson_refs(module, rng)
    if len(own) > TEST_OWN and lessons:         # a bank: a different mix on every retake
        picked = rng.sample(own, TEST_OWN)
        picked += _spread(rng, [[r for r in lessons if r.src == s.slug] for s in module.sections], TEST_FROM_LESSONS)
    else:
        picked = own
    rng.shuffle(picked)
    return picked


def draw_exam(topic: Topic) -> list[Ref]:
    """30 questions spread evenly over every module (lesson quizzes + module-test questions)."""
    rng = random.SystemRandom()
    buckets = []
    for m in topic.modules:
        refs = _lesson_refs(m, rng)
        if m.test is not None:
            refs += _refs(m, TEST_SLUG, m.test.questions, rng)
        buckets.append(refs)
    picked = _spread(rng, buckets, EXAM_QUESTIONS)
    rng.shuffle(picked)
    return picked


# ---------------------------------------------------------------- serving + token
def _needs_context(topic: Topic, ref: Ref, with_context: bool) -> bool:
    if not with_context or ref.src != TEST_SLUG:
        return False
    module = topic.module(ref.module)
    return bool(module.test and module.test.intro.strip())


def serve(topic: Topic, refs: list[Ref], user_id: int, kind: str, scope: str, with_source: bool = False,
          with_context: bool = False, time_limit: int | None = None) -> dict[str, Any]:
    """Questions to send to the browser (answers stripped) plus the signed attempt token.
    with_context: module-test questions outside their own test (the final exam) carry a `context` key pointing at
    that module's scenario/dataset in `contexts`, since their questions refer to it."""
    questions, contexts = [], {}
    for ref in refs:
        q = _question(topic, ref)
        item = {"q": q.q, "code": q.code, "code_lang": q.code_lang, "options": [q.options[j] for j in ref.perm]}
        if with_source:
            item["source"] = _source_label(topic, ref)
        if _needs_context(topic, ref, with_context):
            item["context"] = ref.module
            contexts[ref.module] = topic.module(ref.module).test.intro
        questions.append(item)
    now = datetime.now(timezone.utc)
    token = jwt.encode({
        "purpose": "attempt", "u": user_id, "k": kind, "t": topic.slug, "s": scope,
        "q": [[r.module, r.src, r.index, r.perm] for r in refs],
        "n": secrets.token_hex(4),
        "iat": now,
        "tl": time_limit,
        "exp": now + timedelta(hours=ATTEMPT_HOURS),
    }, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    out = {"questions": questions, "attempt": token}
    if time_limit:
        out["time_limit"] = time_limit
    if with_context:
        out["contexts"] = contexts
    return out


def _stale() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "This attempt has expired or the questions changed — reload to get a fresh set.")


def timing(token: str) -> tuple[bool, int, int | None]:
    """For an already-validated token: (submitted within the time limit?, seconds taken, time limit or None)."""
    data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    seconds = max(0, int(datetime.now(timezone.utc).timestamp() - data.get("iat", 0)))
    limit = data.get("tl")
    return bool(limit) and seconds <= limit + TIMED_GRACE_SECONDS, seconds, limit


def read_token(token: str | None, user_id: int, kind: str, topic: Topic, scope: str) -> list[Ref]:
    if not token:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Missing `attempt` — load the quiz again.")
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise _stale()
    if data.get("purpose") != "attempt" or data.get("u") != user_id or data.get("k") != kind \
            or data.get("t") != topic.slug or data.get("s") != scope:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This attempt belongs to a different quiz.")
    refs = [Ref(m, src, int(i), [int(j) for j in perm]) for m, src, i, perm in data["q"]]
    for ref in refs:
        q = _question(topic, ref)
        if q is None or sorted(ref.perm) != list(range(len(q.options))):
            raise _stale()
    return refs


def grade(topic: Topic, refs: list[Ref], answers: list[int | None], with_source: bool = False,
          with_context: bool = False) -> tuple[int, list[dict], list[dict]]:
    """Score answers given in SHOWN positions. Returns (score, review in shown order, answers in original positions)."""
    if len(answers) != len(refs):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Expected {len(refs)} answers")
    score, review, original = 0, [], []
    for ref, chosen in zip(refs, answers):
        q = _question(topic, ref)
        if chosen is not None and not 0 <= chosen < len(ref.perm):
            chosen = None
        shown_answer = ref.perm.index(q.answer)
        correct = chosen == shown_answer
        score += int(correct)
        item = {"q": q.q, "code": q.code, "code_lang": q.code_lang, "options": [q.options[j] for j in ref.perm],
                "chosen": chosen, "answer": shown_answer, "correct": correct, "explain": q.explain,
                "working": q.working}
        if with_source:
            item["source"] = _source_label(topic, ref)
        if _needs_context(topic, ref, with_context):
            item["context"] = ref.module
        review.append(item)
        original.append({"m": ref.module, "s": ref.src, "i": ref.index, "a": None if chosen is None else ref.perm[chosen]})
    return score, review, original


def original_order(original: list[dict], length: int) -> list[int | None]:
    """For a section quiz (every question served once): answers re-ordered to the authored question order."""
    out: list[int | None] = [None] * length
    for item in original:
        out[item["i"]] = item["a"]
    return out
