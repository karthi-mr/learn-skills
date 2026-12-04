"""Admin → Insights: where learners drop off in a course (the funnel) and how each quiz question does.

Funnel: everyone enrolled → passed a lesson quiz → finished module 1 … N → passed the final exam → certificate,
worked out with the same rules learners see (progress.topic_progress), so the numbers match their own pages.
Questions: every answered question in lesson quizzes, module tests and the final exam, from the stored attempts."""

from collections import defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .attempts import EXAM_SLUG, TEST_SLUG
from .content.loader import Topic
from .models import Certificate, Enrollment, QuizAttempt, User
from .progress import topic_progress

MAX_LEARNERS = 2000          # the funnel reads every enrolled learner's progress; beyond this it uses the newest


def funnel(db: Session, topic: Topic) -> dict[str, Any]:
    users = db.scalars(select(User).join(Enrollment, Enrollment.user_id == User.id)
                       .where(Enrollment.topic_slug == topic.slug).order_by(Enrollment.id.desc()).limit(MAX_LEARNERS)).all()
    started = exam = 0
    finished = [0] * len(topic.modules)
    for u in users:
        p = topic_progress(db, u, topic)
        if any(m["quizzes_passed"] for m in p["modules"]):
            started += 1
        for i, m in enumerate(p["modules"]):
            if m["completed"]:
                finished[i] += 1
        exam += bool(p["exam"]["passed"])
    certs = db.query(Certificate).filter(Certificate.topic_slug == topic.slug).count()
    steps = [{"label": "Enrolled", "count": len(users)}, {"label": "Passed a lesson quiz", "count": started}]
    steps += [{"label": f"Finished module {i + 1}", "detail": m.title, "count": finished[i]} for i, m in enumerate(topic.modules)]
    steps += [{"label": "Passed the final exam", "count": exam}, {"label": "Certificate", "count": certs}]
    return {"learners": len(users), "capped": len(users) == MAX_LEARNERS, "steps": steps}


def question_stats(db: Session, topic: Topic) -> list[dict[str, Any]]:
    """[{module, where, q, answered, correct, percent}] for every question answered at least once, hardest first."""
    tally: dict[tuple[str, str, int], list[int]] = defaultdict(lambda: [0, 0])      # → [answered, correct]

    def count(m: str, s: str, i: int, a: int | None) -> None:
        q = _question(topic, m, s, i)
        if q is None or a is None:
            return
        t = tally[(m, s, i)]
        t[0] += 1
        t[1] += int(a == q.answer)

    rows = db.execute(select(QuizAttempt.module_slug, QuizAttempt.section_slug, QuizAttempt.answers)
                      .where(QuizAttempt.topic_slug == topic.slug)).all()
    for module_slug, section_slug, answers in rows:
        answers = answers or {}
        if isinstance(answers.get("served"), list):                 # module tests and the final exam
            for item in answers["served"]:
                if isinstance(item, dict):
                    count(str(item.get("m")), str(item.get("s")), int(item.get("i", -1)), item.get("a"))
        elif isinstance(answers.get("answers"), list) and section_slug not in (TEST_SLUG, EXAM_SLUG):
            for i, a in enumerate(answers["answers"]):               # a lesson quiz: answers in authored order
                count(module_slug, section_slug, i, a)

    out = []
    for (m, s, i), (answered, correct) in tally.items():
        module = topic.module(m)
        q = _question(topic, m, s, i)
        where = "Module test" if s == TEST_SLUG else next((x.title for x in module.sections if x.slug == s), s)
        out.append({"module": module.title, "module_index": topic.modules.index(module) + 1, "where": where,
                    "number": i + 1, "q": q.q[:240], "answer": q.options[q.answer][:120],
                    "answered": answered, "correct": correct, "percent": round(100 * correct / answered)})
    out.sort(key=lambda r: (r["percent"], -r["answered"]))
    return out


def _question(topic: Topic, m: str, s: str, i: int):
    module = topic.module(m)
    if module is None or i < 0:
        return None
    if s == TEST_SLUG:
        pool = module.test.questions if module.test else []
    else:
        section = next((x for x in module.sections if x.slug == s), None)
        pool = section.quiz if section else []
    return pool[i] if i < len(pool) else None
