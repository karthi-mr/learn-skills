"""Study planner: "finish <topic> by <date>, studying on these weekdays".

Only the goal is stored (StudyPlan). Everything else is worked out on each request from real progress:

* the work left, in curriculum order: every lesson whose quiz isn't passed (reading time + ~8 min for the quiz),
  each module's test or project, then the final exam;
* a day-by-day schedule that spreads the work left evenly over the study days left (today's share is fixed at the
  start of the day, so finishing today's lessons ticks them off instead of moving the goalposts);
* the pace: work done since the plan was set, against what an even pace would have done by now
  (on track / ahead / behind / overdue / completed).
Days are the learner's local days (tz offset in minutes, like the focus timer).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .attempts import EXAM_PASS_MARK, EXAM_SLUG, TEST_SLUG
from .content.loader import Topic, registry
from .models import ProjectSubmission, QuizAttempt, StudyPlan, User
from .progress import load_activity, quiz_passed, test_passed, topic_progress

QUIZ_MINUTES = 8          # added to each lesson's reading time
TEST_MINUTES = 25
NOTEBOOK_MINUTES = 45
PROJECT_MINUTES = 90
EXAM_MINUTES = 45
SCHEDULE_DAYS = 14        # study days returned in the schedule
MAX_PLANS = 10
MAX_HORIZON_DAYS = 730
HEAVY_MINUTES = 180       # more than this per study day is flagged as unrealistic


@dataclass
class Item:
    key: str
    kind: str              # lesson | test | project | exam
    title: str
    module: str | None
    minutes: int
    path: str
    unlocked: bool
    done_on: date | None = None

    def out(self, today: date) -> dict[str, Any]:
        return {"key": self.key, "kind": self.kind, "title": self.title, "module": self.module, "minutes": self.minutes,
                "path": self.path, "unlocked": self.unlocked, "done": self.done_on is not None,
                "done_today": self.done_on == today}


def local_today(offset_min: int = 0, now: datetime | None = None) -> date:
    now = now or datetime.now(UTC)
    return (now + timedelta(minutes=offset_min)).date()


def _local_day(dt: datetime, offset_min: int) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return (dt.astimezone(UTC) + timedelta(minutes=offset_min)).date()


def parse_days(days: str | list[int]) -> list[int]:
    raw = [int(c) for c in days] if isinstance(days, str) else [int(d) for d in days]
    return sorted({d for d in raw if 0 <= d <= 6})


def study_dates(start: date, end: date, days: list[int]) -> list[date]:
    if end < start:
        return []
    return [start + timedelta(n) for n in range((end - start).days + 1) if (start + timedelta(n)).weekday() in days]


def _completion_dates(db: Session, user: User, topic: Topic, offset_min: int) -> dict[str, date]:
    """Local day each step was first passed, keyed like Item.key."""
    pass_marks = {m.slug: m.test.pass_mark for m in topic.modules if m.test is not None}
    done: dict[str, date] = {}
    rows = db.execute(
        select(QuizAttempt.module_slug, QuizAttempt.section_slug, QuizAttempt.score, QuizAttempt.total, QuizAttempt.created_at)
        .where(QuizAttempt.user_id == user.id, QuizAttempt.topic_slug == topic.slug)
        .order_by(QuizAttempt.created_at, QuizAttempt.id)
    ).all()
    for module, section, score, total, at in rows:
        if module == EXAM_SLUG:
            key, ok = "exam", test_passed(score, total, EXAM_PASS_MARK)
        elif section == TEST_SLUG:
            key, ok = f"{module}/test", test_passed(score, total, pass_marks.get(module, 100))
        else:
            key, ok = f"{module}/{section}", quiz_passed(score, total)
        if ok and key not in done:
            done[key] = _local_day(at, offset_min)
    project_marks = {m.slug: m.project.pass_mark for m in topic.modules if m.project is not None}
    rows = db.execute(
        select(ProjectSubmission.module_slug, ProjectSubmission.score, ProjectSubmission.created_at)
        .where(ProjectSubmission.user_id == user.id, ProjectSubmission.topic_slug == topic.slug)
        .order_by(ProjectSubmission.created_at, ProjectSubmission.id)
    ).all()
    for module, score, at in rows:
        key = f"{module}/project"
        if module in project_marks and score >= project_marks[module] and key not in done:
            done[key] = _local_day(at, offset_min)
    return done


def project_minutes(module) -> int:
    return NOTEBOOK_MINUTES if (module.project.notebook or module.project.web) else PROJECT_MINUTES


def module_minutes(module) -> int:
    """Estimated time for a whole module: every lesson with its quiz, then the project or the module test."""
    return sum(s.minutes + QUIZ_MINUTES for s in module.sections) + (TEST_MINUTES if module.test is not None else project_minutes(module))


def course_minutes(topic: Topic) -> int:
    """Estimated time for the whole course, final exam included (the same numbers the study planner uses)."""
    return sum(module_minutes(m) for m in topic.modules) + EXAM_MINUTES


def time_estimate(topic: Topic, progress: dict[str, Any]) -> dict[str, Any]:
    """How long the course takes and how much of it is left for this learner: a step counts as done once its quiz,
    project, test or the final exam is passed (a project saved for later is still to do)."""
    modules = []
    for m, mp in zip(topic.modules, progress["modules"]):
        steps = [(s.minutes + QUIZ_MINUTES, sp["passed"]) for s, sp in zip(m.sections, mp["sections"])]
        last = mp["test"] if m.test is not None else mp["project"]
        steps.append((TEST_MINUTES if m.test is not None else project_minutes(m), bool(last and last["passed"])))
        modules.append({"slug": m.slug, "total_minutes": sum(n for n, _ in steps),
                        "remaining_minutes": sum(n for n, done in steps if not done)})
    exam_left = 0 if progress["exam"]["passed"] else EXAM_MINUTES
    total = sum(m["total_minutes"] for m in modules) + EXAM_MINUTES
    remaining = sum(m["remaining_minutes"] for m in modules) + exam_left
    return {"total_minutes": total, "remaining_minutes": remaining, "done_minutes": total - remaining,
            "percent": round(100 * (total - remaining) / total) if total else 100, "modules": modules}


def work_items(db: Session, user: User, topic: Topic, offset_min: int = 0, progress: dict[str, Any] | None = None) -> list[Item]:
    """Every step of the topic in curriculum order, with the day it was finished (None if it's still to do)."""
    progress = progress or topic_progress(db, user, topic, load_activity(db, user))
    dates = _completion_dates(db, user, topic, offset_min)
    fallback = date.min                       # passed, but no dated attempt found: treat as done long ago
    items: list[Item] = []
    for m, mp in zip(topic.modules, progress["modules"]):
        for s, sp in zip(m.sections, mp["sections"]):
            key = f"{m.slug}/{s.slug}"
            items.append(Item(key, "lesson", s.title, m.title, s.minutes + QUIZ_MINUTES, f"/learn/{topic.slug}/{m.slug}/{s.slug}",
                              sp["unlocked"], (dates.get(key) or fallback) if sp["passed"] else None))
        if m.test is not None:
            key = f"{m.slug}/test"
            items.append(Item(key, "test", m.test.title, m.title, TEST_MINUTES, f"/learn/{topic.slug}/{m.slug}/test",
                              mp["test"]["unlocked"], (dates.get(key) or fallback) if mp["test"]["passed"] else None))
        else:
            key = f"{m.slug}/project"
            minutes = project_minutes(m)
            items.append(Item(key, "project", m.project.title, m.title, minutes, f"/learn/{topic.slug}/{m.slug}/project",
                              mp["project"]["unlocked"], (dates.get(key) or fallback) if mp["project"]["passed"] else None))
    exam = progress["exam"]
    items.append(Item("exam", "exam", "Final exam", None, EXAM_MINUTES, f"/learn/{topic.slug}/exam", exam["unlocked"],
                      (dates.get("exam") or fallback) if exam["passed"] else None))
    return items


def _take(queue: list[Item], budget: float, last_day: bool) -> list[Item]:
    """Pop items for one day: at least one, then more while they fit the day's share (rounding to the nearest item)."""
    if last_day:
        taken, queue[:] = list(queue), []
        return taken
    taken: list[Item] = []
    total = 0
    while queue and (not taken or total + queue[0].minutes / 2 <= budget):
        item = queue.pop(0)
        taken.append(item)
        total += item.minutes
    return taken


def build(topic: Topic, items: list[Item], start: date, target: date, days: list[int], today: date,
          baseline_minutes: int | None = None, baseline_items: int | None = None) -> dict[str, Any]:
    remaining = [i for i in items if i.done_on is None]
    done_today = [i for i in items if i.done_on == today]
    remaining_min = sum(i.minutes for i in remaining)
    upcoming = study_dates(today, target, days)
    today_is_study = bool(upcoming) and upcoming[0] == today
    # today's share is planned from the start of the day: what was finished today still counts toward it
    queue = (done_today if today_is_study else []) + remaining
    sod_min = sum(i.minutes for i in queue)
    baseline_minutes = baseline_minutes if baseline_minutes else sod_min
    baseline_items = baseline_items if baseline_items is not None else len(queue)

    schedule: list[dict[str, Any]] = []
    if remaining and upcoming:
        left = list(queue)
        minutes_left = sod_min
        for n, d in enumerate(upcoming):
            if not left or len(schedule) >= SCHEDULE_DAYS:
                break
            budget = minutes_left / (len(upcoming) - n)
            if d == today and done_today:
                taken = [left.pop(0) for _ in done_today]            # always show what's already done today
                extra_budget = budget - sum(i.minutes for i in taken)
                if extra_budget > 0 and left:
                    taken += _take(left, extra_budget, n == len(upcoming) - 1)
            else:
                taken = _take(left, budget, n == len(upcoming) - 1)
            minutes_left -= sum(i.minutes for i in taken)
            schedule.append({"date": d.isoformat(), "today": d == today, "items": [i.out(today) for i in taken],
                             "minutes": sum(i.minutes for i in taken),
                             "done_minutes": sum(i.minutes for i in taken if i.done_on is not None)})

    # pace against an even split of the baseline over every study day of the plan
    all_days = study_dates(start, target, days)
    per_day = baseline_minutes / max(1, len(all_days))
    elapsed = sum(1 for d in all_days if d < today)
    expected_sod = per_day * elapsed
    expected_eod = per_day * (elapsed + (1 if today_is_study else 0))
    actual = max(0, baseline_minutes - remaining_min)
    diff_days = round((actual - expected_eod) / per_day, 1) if per_day else 0.0
    if not remaining:
        status = "completed"
    elif not upcoming:
        status = "overdue"
    elif actual < expected_sod - per_day / 2:
        status = "behind"
        diff_days = round((actual - expected_sod) / per_day, 1)
    elif actual >= expected_eod + per_day / 2:
        status = "ahead"
    else:
        status = "on_track"
    needed = sod_min / len(upcoming) if upcoming else remaining_min
    today_block = schedule[0] if schedule and schedule[0]["today"] else None
    return {
        "topic": {"slug": topic.slug, "title": topic.title, "icon": topic.icon, "gradient": topic.gradient},
        "start_date": start.isoformat(),
        "target_date": target.isoformat(),
        "study_days": days,
        "status": status,
        "days_diff": diff_days,
        "percent": round(100 * actual / baseline_minutes) if baseline_minutes else 100,
        "baseline": {"items": baseline_items, "minutes": baseline_minutes},
        "remaining": {"items": len(remaining), "minutes": remaining_min},
        "study_days_left": len(upcoming),
        "calendar_days_left": max(0, (target - today).days),
        "minutes_per_day": math.ceil(needed),
        "heavy": needed > HEAVY_MINUTES,
        "today": today_block,
        "today_is_study_day": today_is_study,
        "schedule": schedule,
        "up_next": [i.out(today) for i in remaining[:3]],
    }


def plan_out(db: Session, user: User, plan: StudyPlan, offset_min: int = 0, today: date | None = None,
             activity=None) -> dict[str, Any] | None:
    topic = registry.topic(plan.topic_slug)
    if not topic:
        return None
    today = today or local_today(offset_min)
    progress = topic_progress(db, user, topic, activity or load_activity(db, user))
    items = work_items(db, user, topic, offset_min, progress)
    return build(topic, items, plan.start_date, plan.target_date, parse_days(plan.study_days), today,
                 plan.initial_minutes, plan.initial_items)


def list_plans(db: Session, user: User, offset_min: int = 0, today: date | None = None) -> list[dict[str, Any]]:
    plans = db.scalars(select(StudyPlan).where(StudyPlan.user_id == user.id).order_by(StudyPlan.target_date, StudyPlan.id)).all()
    if not plans:
        return []
    activity = load_activity(db, user)
    out = [plan_out(db, user, p, offset_min, today, activity) for p in plans]
    return [p for p in out if p]


class PlanError(ValueError):
    pass


def validate(target: date, days: list[int], today: date) -> None:
    if not days:
        raise PlanError("Pick at least one study day.")
    if target < today:
        raise PlanError("The target date is in the past.")
    if (target - today).days > MAX_HORIZON_DAYS:
        raise PlanError("Pick a target within two years.")


def preview(db: Session, user: User, topic: Topic, target: date, days: list[int], offset_min: int = 0,
            today: date | None = None) -> dict[str, Any]:
    today = today or local_today(offset_min)
    validate(target, days, today)
    items = work_items(db, user, topic, offset_min)
    return build(topic, items, today, target, days, today)


def save(db: Session, user: User, topic: Topic, target: date, days: list[int], offset_min: int = 0,
         today: date | None = None) -> dict[str, Any]:
    """Create or replace the plan for a topic. The baseline restarts from today's work left."""
    today = today or local_today(offset_min)
    validate(target, days, today)
    remaining = [i for i in work_items(db, user, topic, offset_min) if i.done_on is None]
    plan = db.scalar(select(StudyPlan).where(StudyPlan.user_id == user.id, StudyPlan.topic_slug == topic.slug))
    if plan is None:
        count = len(db.scalars(select(StudyPlan.id).where(StudyPlan.user_id == user.id)).all())
        if count >= MAX_PLANS:
            raise PlanError(f"You can have up to {MAX_PLANS} plans. Remove one first.")
        plan = StudyPlan(user_id=user.id, topic_slug=topic.slug)
        db.add(plan)
    plan.start_date = today
    plan.target_date = target
    plan.study_days = "".join(str(d) for d in days)
    plan.initial_items = len(remaining)
    plan.initial_minutes = sum(i.minutes for i in remaining)
    db.commit()
    db.refresh(plan)
    return plan_out(db, user, plan, offset_min, today)


def delete(db: Session, user: User, topic_slug: str) -> bool:
    plan = db.scalar(select(StudyPlan).where(StudyPlan.user_id == user.id, StudyPlan.topic_slug == topic_slug))
    if plan is None:
        return False
    db.delete(plan)
    db.commit()
    return True
