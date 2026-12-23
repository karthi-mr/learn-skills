"""Learner analytics for the Insights and Summary pages.

Everything is computed from the learner's own quiz attempts, project submissions and solved problems; dates are
bucketed in the learner's local time using a UTC offset (minutes) sent by the browser.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .attempts import EXAM_PASS_MARK, EXAM_SLUG
from .config import get_settings
from .content.loader import registry
from .course_reset import kept_activity
from .models import FocusSession, ProblemProgress, ProjectSubmission, QuizAttempt, User
from .progress import TEST_SLUG, all_progress, quiz_passed, test_passed

settings = get_settings()
HEATMAP_DAYS = 84          # 12 weeks
TREND_WEEKS = 12
GOAL_HISTORY_WEEKS = 8


def _local(dt: datetime, offset_min: int) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(timezone(timedelta(minutes=offset_min)))


def _streaks(days: set[date], today: date) -> tuple[int, int]:
    """(current streak, longest streak) in days. The current streak may end yesterday (today not studied yet)."""
    longest = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        longest = max(longest, run)
        prev = d
    current = 0
    cursor = today if today in days else today - timedelta(days=1)
    while cursor in days:
        current += 1
        cursor -= timedelta(days=1)
    return current, longest


def _lesson_pass_dates(quizzes, offset_min: int) -> list[date]:
    """Local date each lesson section was first passed (module tests and exams don't count as lessons)."""
    seen, out = set(), []
    for q in quizzes:                                  # oldest first
        if q.section_slug in (TEST_SLUG, EXAM_SLUG):
            continue
        key = (q.topic_slug, q.module_slug, q.section_slug)
        if key not in seen and quiz_passed(q.score, q.total):
            seen.add(key)
            out.append(_local(q.created_at, offset_min).date())
    return out


def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _goal_weeks(pass_dates: list[date], weekly_goal: int, today: date) -> tuple[int, int, Counter]:
    """(current goal streak, longest goal streak) in weeks, plus lessons per week. The current streak may end
    last week while this week is still in progress."""
    per_week = Counter(_monday(d) for d in pass_dates)
    met = sorted(w for w, n in per_week.items() if n >= weekly_goal)
    longest = run = 0
    prev = None
    for w in met:
        run = run + 1 if prev is not None and w - prev == timedelta(weeks=1) else 1
        longest = max(longest, run)
        prev = w
    this = _monday(today)
    cursor = this if per_week[this] >= weekly_goal else this - timedelta(weeks=1)
    current = 0
    while per_week[cursor] >= weekly_goal:
        current += 1
        cursor -= timedelta(weeks=1)
    return current, longest, per_week


def goals(user: User, quizzes, per_day: dict, current_streak: int, today: date, offset_min: int) -> dict[str, Any]:
    pass_dates = _lesson_pass_dates(quizzes, offset_min)
    goal_streak, best_goal_streak, per_week = _goal_weeks(pass_dates, user.weekly_goal, today)
    this = _monday(today)
    history = []
    for i in range(GOAL_HISTORY_WEEKS - 1, -1, -1):
        w = this - timedelta(weeks=i)
        history.append({"week": w.isoformat(), "lessons": per_week[w], "met": per_week[w] >= user.weekly_goal})
    active_today = sum(per_day.get(today, Counter()).values())
    return {
        "daily_goal": user.daily_goal,
        "weekly_goal": user.weekly_goal,
        "today": active_today,
        "week": {"start": this.isoformat(), "lessons": per_week[this],
                 "active_days": sum(1 for d in per_day if _monday(d) == this),
                 "days_left": 6 - today.weekday(), "met": per_week[this] >= user.weekly_goal},
        "history": history,
        "goal_streak": goal_streak,
        "best_goal_streak": best_goal_streak,
        "streak_at_risk": current_streak > 0 and active_today == 0,
    }


def _load(db: Session, user: User):
    quizzes = db.scalars(select(QuizAttempt).where(QuizAttempt.user_id == user.id).order_by(QuizAttempt.created_at)).all()
    projects = db.scalars(select(ProjectSubmission).where(ProjectSubmission.user_id == user.id).order_by(ProjectSubmission.created_at)).all()
    problems = db.scalars(select(ProblemProgress).where(ProblemProgress.user_id == user.id)).all()
    return quizzes, projects, problems


def _section_index():
    """(topic, module, section) → (topic, module, section objects, module index)."""
    out = {}
    for topic in registry.topics.values():
        for mi, module in enumerate(topic.modules, start=1):
            for section in module.sections:
                out[(topic.slug, module.slug, section.slug)] = (topic, module, section, mi)
    return out


def insights(db: Session, user: User, offset_min: int = 0, now: datetime | None = None,
             progress: dict[str, dict] | None = None, loaded: tuple | None = None) -> dict[str, Any]:
    now = now or datetime.now(UTC)
    today = _local(now, offset_min).date()
    quizzes, projects, problems = loaded or _load(db, user)
    progress = progress or all_progress(db, user)
    sections = _section_index()

    # ---- activity per local day / hour
    per_day: dict[date, Counter] = defaultdict(Counter)
    hours = [{"hour": h, "activities": 0, "quiz_points": 0, "quiz_total": 0} for h in range(24)]
    for q in quizzes:
        t = _local(q.created_at, offset_min)
        per_day[t.date()]["quizzes"] += 1
        hours[t.hour]["activities"] += 1
        hours[t.hour]["quiz_points"] += q.score
        hours[t.hour]["quiz_total"] += q.total
    for p in projects:
        t = _local(p.created_at, offset_min)
        per_day[t.date()]["projects"] += 1
        hours[t.hour]["activities"] += 1
    for pr in problems:
        per_day[_local(pr.created_at, offset_min).date()]["problems"] += 1
    for at in kept_activity(user):                       # studied in a course that was started over since
        per_day[_local(at, offset_min).date()]["earlier"] += 1

    start = today - timedelta(days=HEATMAP_DAYS - 1)
    heatmap = []
    for i in range(HEATMAP_DAYS):
        d = start + timedelta(days=i)
        c = per_day.get(d, Counter())
        heatmap.append({"date": d.isoformat(), "quizzes": c["quizzes"], "projects": c["projects"],
                        "problems": c["problems"], "earlier": c["earlier"], "total": sum(c.values())})
    current_streak, longest_streak = _streaks(set(per_day), today)

    # ---- weekly trend (weeks start on Monday, local time)
    this_monday = today - timedelta(days=today.weekday())
    weeks = [this_monday - timedelta(weeks=TREND_WEEKS - 1 - i) for i in range(TREND_WEEKS)]
    week_stats = {w: {"attempts": 0, "points": 0, "total": 0, "projects": 0} for w in weeks}
    for q in quizzes:
        d = _local(q.created_at, offset_min).date()
        w = d - timedelta(days=d.weekday())
        if w in week_stats:
            week_stats[w]["attempts"] += 1
            week_stats[w]["points"] += q.score
            week_stats[w]["total"] += q.total
    for p in projects:
        d = _local(p.created_at, offset_min).date()
        w = d - timedelta(days=d.weekday())
        if w in week_stats:
            week_stats[w]["projects"] += 1
    weekly = [{"week": w.isoformat(), "quiz_attempts": s["attempts"], "projects": s["projects"],
               "avg_score": round(100 * s["points"] / s["total"]) if s["total"] else None}
              for w, s in week_stats.items()]

    hour_rows = [{"hour": h["hour"], "activities": h["activities"],
                  "avg_score": round(100 * h["quiz_points"] / h["quiz_total"]) if h["quiz_total"] else None} for h in hours]
    scored_hours = [h for h in hour_rows if h["avg_score"] is not None and h["activities"] >= 2]
    best_hour = max(scored_hours, key=lambda h: (h["avg_score"], h["activities"]))["hour"] if scored_hours else None

    # ---- per topic accuracy, first-try pass rate, weak spots, most-missed questions
    by_section: dict[tuple, list[QuizAttempt]] = defaultdict(list)
    for q in quizzes:
        by_section[(q.topic_slug, q.module_slug, q.section_slug)].append(q)

    topic_rows: dict[str, dict] = {}
    for topic in registry.topics.values():
        topic_rows[topic.slug] = {"slug": topic.slug, "title": topic.title, "gradient": topic.gradient,
                                  "attempts": 0, "points": 0, "total": 0, "sections_attempted": 0, "first_try_passes": 0}
    weak, missed = [], Counter()
    answered = Counter()
    for key, attempts in by_section.items():
        if key not in sections:
            continue                                   # content removed since
        topic, module, section, mi = sections[key]
        row = topic_rows[topic.slug]
        row["attempts"] += len(attempts)
        row["points"] += sum(a.score for a in attempts)
        row["total"] += sum(a.total for a in attempts)
        row["sections_attempted"] += 1
        row["first_try_passes"] += int(quiz_passed(attempts[0].score, attempts[0].total))
        best = max(a.score for a in attempts)
        passed = quiz_passed(best, attempts[0].total)
        if not passed or len(attempts) >= 3:
            weak.append({"topic": {"slug": topic.slug, "title": topic.title},
                         "module": {"slug": module.slug, "title": module.title, "index": mi},
                         "section": {"slug": section.slug, "title": section.title},
                         "best_score": best, "total": attempts[0].total, "attempts": len(attempts), "passed": passed})
        for a in attempts:
            chosen = (a.answers or {}).get("answers") or []
            for i, question in enumerate(section.quiz):
                if i < len(chosen):
                    answered[(key, i)] += 1
                    if chosen[i] != question.answer:
                        missed[(key, i)] += 1

    per_topic = []
    for row in topic_rows.values():
        if not row["attempts"]:
            continue
        per_topic.append({"slug": row["slug"], "title": row["title"], "gradient": row["gradient"],
                          "quiz_attempts": row["attempts"],
                          "accuracy": round(100 * row["points"] / row["total"]) if row["total"] else 0,
                          "first_try_pass_rate": round(100 * row["first_try_passes"] / row["sections_attempted"]),
                          "sections_attempted": row["sections_attempted"]})
    per_topic.sort(key=lambda r: -r["quiz_attempts"])

    weak.sort(key=lambda w: (w["passed"], w["best_score"] / max(w["total"], 1), -w["attempts"]))
    most_missed = []
    for (key, i), wrong in missed.most_common():
        if len(most_missed) == 6:
            break
        topic, module, section, mi = sections[key]
        most_missed.append({"question": section.quiz[i].q, "wrong": wrong, "answered": answered[(key, i)],
                            "topic": {"slug": topic.slug, "title": topic.title},
                            "module": {"slug": module.slug, "index": mi},
                            "section": {"slug": section.slug, "title": section.title}})

    # ---- projects
    proj_by_module: dict[tuple, list[ProjectSubmission]] = defaultdict(list)
    for p in projects:
        proj_by_module[(p.topic_slug, p.module_slug)].append(p)
    project_rows = []
    for (t_slug, m_slug), subs in proj_by_module.items():
        topic = registry.topic(t_slug)
        module = topic.module(m_slug) if topic else None
        if not module or not module.project:
            continue
        pass_mark = module.project.pass_mark
        first_pass = next((i + 1 for i, s in enumerate(subs) if s.score >= pass_mark), None)
        project_rows.append({"topic": {"slug": t_slug, "title": topic.title},
                             "module": {"slug": m_slug, "title": module.title, "index": topic.modules.index(module) + 1},
                             "title": module.project.title, "submissions": len(subs),
                             "best_score": max(s.score for s in subs), "passed": first_pass is not None,
                             "attempts_to_pass": first_pass, "last_at": subs[-1].created_at.isoformat()})
    project_rows.sort(key=lambda r: r["last_at"], reverse=True)
    passed_projects = [r for r in project_rows if r["passed"]]

    # ---- next steps: where to continue in each started topic
    next_steps = []
    for topic in registry.topics.values():
        prog = progress[topic.slug]
        tried = any(s.get("attempts") for m in prog["modules"] for s in m["sections"])
        if prog["completed"] or (prog["percent"] == 0 and not tried):     # a first quiz attempt counts as started
            continue
        for m in prog["modules"]:
            if not m["unlocked"] or m["completed"] or (m["project"] and m["project"]["skipped"]):
                continue
            target = next((s for s in m["sections"] if s["unlocked"] and not s["passed"]), None)
            if target:
                mod = topic.module(m["slug"])
                sec = next((x for x in mod.sections if x.slug == target["slug"]), None) if mod else None
                next_steps.append({"topic": {"slug": topic.slug, "title": topic.title},
                                   "module": {"slug": m["slug"], "title": m["title"], "index": m["index"]},
                                   "kind": "quiz" if target["attempts"] else "lesson",
                                   "section": {"slug": target["slug"], "title": target["title"], "minutes": sec.minutes if sec else None},
                                   "percent": prog["percent"]})
            elif (m["project"] or m["test"])["unlocked"]:
                next_steps.append({"topic": {"slug": topic.slug, "title": topic.title},
                                   "module": {"slug": m["slug"], "title": m["title"], "index": m["index"]},
                                   "kind": m["final"], "section": None, "percent": prog["percent"]})
            break
    next_steps.sort(key=lambda s: -s["percent"])
    # Projects the learner chose to do later stay on the list as reminders.
    deferred = []
    for topic in registry.topics.values():
        prog = progress[topic.slug]
        for m in prog["modules"]:
            if m["project"] and m["project"]["skipped"]:
                deferred.append({"topic": {"slug": topic.slug, "title": topic.title},
                                   "module": {"slug": m["slug"], "title": m["title"], "index": m["index"]},
                                   "kind": "deferred_project", "section": None, "percent": prog["percent"]})

    total_points = sum(q.score for q in quizzes)
    total_questions = sum(q.total for q in quizzes)
    attempted = sum(r["sections_attempted"] for r in per_topic)
    first_try = sum(row["first_try_passes"] for row in topic_rows.values())
    active_days_30 = sum(1 for d in per_day if (today - d).days < 30)
    return {
        "generated_at": now.isoformat(),
        "totals": {
            "quiz_attempts": len(quizzes),
            "quiz_accuracy": round(100 * total_points / total_questions) if total_questions else None,
            "first_try_pass_rate": round(100 * first_try / attempted) if attempted else None,
            "project_submissions": len(projects),
            "projects_passed": len(passed_projects),
            "avg_attempts_to_pass_project": round(sum(r["attempts_to_pass"] for r in passed_projects) / len(passed_projects), 1) if passed_projects else None,
            "problems_solved": len(problems),
            "active_days_30": active_days_30,
            "current_streak": current_streak,
            "longest_streak": longest_streak,
            "best_hour": best_hour,
        },
        "heatmap": heatmap,
        "weekly": weekly,
        "hours": hour_rows,
        "per_topic": per_topic,
        "weak_spots": weak[:6],
        "most_missed": most_missed,
        "projects": project_rows[:10],
        "next_steps": next_steps[:5] + deferred[:5],
        "goals": goals(user, quizzes, per_day, current_streak, today, offset_min),
    }


ACHIEVEMENTS = [
    ("first-quiz", "First steps", "Pass your first quiz", "rocket"),
    ("perfect-quiz", "Flawless", "Score 10/10 on a quiz", "zap"),
    ("sections-10", "Getting serious", "Master 10 sections", "book"),
    ("sections-50", "Half-century", "Master 50 sections", "layers"),
    ("sections-100", "Centurion", "Master 100 sections", "trophy"),
    ("first-project", "Builder", "Pass your first project", "flask"),
    ("perfect-project", "Perfectionist", "Score 100/100 on a project", "shield-check"),
    ("first-module", "Module complete", "Complete a whole module", "gauge"),
    ("topic-master", "Topic master", "Complete every module of a topic", "trophy"),
    ("explorer", "Explorer", "Start three different topics", "compass"),
    ("streak-7", "On a roll", "Study 7 days in a row", "zap"),
    ("problems-25", "Problem solver", "Solve 25 practice problems", "brain"),
    ("streak-30", "Unstoppable", "Study 30 days in a row", "flame"),
    ("goal-4", "Consistent", "Hit your weekly goal 4 weeks in a row", "target"),
    ("exam-passed", "Exam ready", "Pass a topic's final exam", "graduation"),
    ("timed-exam", "Against the clock", "Pass a final exam in timed mode", "timer"),
    ("certified", "Certified", "Earn a topic certificate", "award"),
    ("focus-1", "In the zone", "Complete your first Pomodoro focus session", "timer"),
    ("focus-25", "Deep worker", "Complete 25 Pomodoro focus sessions", "flame"),
]


def summary(db: Session, user: User, offset_min: int = 0, now: datetime | None = None,
            progress: dict[str, dict] | None = None, loaded: tuple | None = None) -> dict[str, Any]:
    now = now or datetime.now(UTC)
    today = _local(now, offset_min).date()
    quizzes, projects, problems = loaded or _load(db, user)
    progress = progress or all_progress(db, user)

    topics_out = []
    completed_modules = []
    totals = Counter()
    passed_section_minutes = 0
    for topic in registry.topics.values():
        prog = progress[topic.slug]
        modules_total = len(prog["modules"])
        sections_total = sum(len(m["sections"]) for m in prog["modules"])
        sections_passed = sum(m["quizzes_passed"] for m in prog["modules"])
        projects_passed = sum(1 for m in prog["modules"] if m["project"] and m["project"]["passed"])
        tests_passed = sum(1 for m in prog["modules"] if m["test"] and m["test"]["passed"])
        last = [q.created_at for q in quizzes if q.topic_slug == topic.slug] + [p.created_at for p in projects if p.topic_slug == topic.slug]
        current = next((m for m in prog["modules"] if m["unlocked"] and not m["completed"] and not (m["project"] and m["project"]["skipped"])), None)
        status = "completed" if prog["completed"] else "in_progress" if last else "not_started"
        for m, mod in zip(prog["modules"], topic.modules):
            passed_section_minutes += sum(s["minutes"] for s in m["sections"] if s["passed"])
            if m["completed"]:
                if mod.test is not None:
                    when = next((q.created_at for q in quizzes
                                 if q.topic_slug == topic.slug and q.module_slug == m["slug"] and q.section_slug == TEST_SLUG
                                 and test_passed(q.score, q.total, mod.test.pass_mark)), None)
                else:
                    when = next((p.created_at for p in projects
                                 if p.topic_slug == topic.slug and p.module_slug == m["slug"] and p.score >= mod.project.pass_mark), None)
                completed_modules.append({"topic": {"slug": topic.slug, "title": topic.title}, "module": {"slug": m["slug"], "title": m["title"], "index": m["index"]},
                                          "project_score": m["project"]["best_score"] if m["project"] else None,
                                          "test_score": f'{m["test"]["best_score"]}/{m["test"]["questions"]}' if m["test"] else None, "completed_at": when.isoformat() if when else None})
        topics_out.append({
            "slug": topic.slug, "title": topic.title, "icon": topic.icon, "gradient": topic.gradient, "status": status,
            "percent": prog["percent"], "xp": prog["xp"],
            "modules_completed": prog["modules_completed"], "modules_total": modules_total,
            "sections_passed": sections_passed, "sections_total": sections_total,
            "projects_passed": projects_passed,
            "tests_passed": tests_passed,
            "projects_deferred": prog["projects_deferred"],
            "problems_solved": prog["problems_solved"], "problems_total": prog["problems_total"],
            "current_module": {"slug": current["slug"], "title": current["title"], "index": current["index"]} if current else None,
            "last_activity": max(last).isoformat() if last else None,
        })
        totals["xp"] += prog["xp"]
        totals["modules_completed"] += prog["modules_completed"]
        totals["modules_total"] += modules_total
        totals["sections_passed"] += sections_passed
        totals["sections_total"] += sections_total
        totals["projects_passed"] += projects_passed
        totals["topics_completed"] += int(prog["completed"])
        totals["topics_started"] += int(status != "not_started")
    completed_modules.sort(key=lambda m: m["completed_at"] or "", reverse=True)

    # ---- achievements (with the date each was earned where it can be derived)
    first_pass_by_section: dict[tuple, datetime] = {}
    for q in quizzes:
        key = (q.topic_slug, q.module_slug, q.section_slug)
        if quiz_passed(q.score, q.total) and key not in first_pass_by_section:
            first_pass_by_section[key] = q.created_at
    section_dates = sorted(first_pass_by_section.values())
    project_pass_dates = []
    for p in projects:
        topic = registry.topic(p.topic_slug)
        module = topic.module(p.module_slug) if topic else None
        if module and module.project and p.score >= module.project.pass_mark:
            project_pass_dates.append(p.created_at)
    activity_days = {_local(q.created_at, offset_min).date() for q in quizzes} | {_local(p.created_at, offset_min).date() for p in projects} \
        | {_local(pr.created_at, offset_min).date() for pr in problems} | {_local(at, offset_min).date() for at in kept_activity(user)}
    _, longest = _streaks(activity_days, today)
    started_topics = []
    for q in quizzes:
        if q.topic_slug not in started_topics:
            started_topics.append(q.topic_slug)

    _, best_goal_streak, _ = _goal_weeks(_lesson_pass_dates(quizzes, offset_min), user.weekly_goal, today)
    exam_passes = [q for q in quizzes if q.module_slug == EXAM_SLUG and test_passed(q.score, q.total, EXAM_PASS_MARK)]
    certificates = sorted(p["exam"]["certificate"]["issued_at"] for p in progress.values() if p["exam"]["certificate"])
    focus_dates = db.scalars(select(FocusSession.started_at).where(FocusSession.user_id == user.id)
                             .order_by(FocusSession.started_at).limit(25)).all()

    def nth(dates, n):
        return dates[n - 1].isoformat() if len(dates) >= n else None

    earned = {
        "first-quiz": nth(section_dates, 1),
        "perfect-quiz": next((q.created_at.isoformat() for q in quizzes if q.total and q.score == q.total), None),
        "sections-10": nth(section_dates, 10),
        "sections-50": nth(section_dates, 50),
        "sections-100": nth(section_dates, 100),
        "first-project": nth(sorted(project_pass_dates), 1),
        "perfect-project": next((p.created_at.isoformat() for p in projects if p.score == 100), None),
        "first-module": min((m["completed_at"] for m in completed_modules if m["completed_at"]), default=None)
                        or (True if completed_modules else None),
        "topic-master": True if totals["topics_completed"] else None,
        "explorer": True if len(started_topics) >= 3 else None,
        "streak-7": True if longest >= 7 else None,
        "problems-25": nth(sorted(pr.created_at for pr in problems), 25),
        "streak-30": True if longest >= 30 else None,
        "goal-4": True if best_goal_streak >= 4 else None,
        "exam-passed": exam_passes[0].created_at.isoformat() if exam_passes else None,
        "timed-exam": next((q.created_at.isoformat() for q in exam_passes if (q.answers or {}).get("timed")), None),
        "certified": certificates[0] if certificates else None,
        "focus-1": nth(list(focus_dates), 1),
        "focus-25": nth(list(focus_dates), 25),
    }
    achievements = [{"id": aid, "title": title, "description": desc, "icon": icon,
                     "achieved": bool(earned[aid]), "achieved_at": earned[aid] if isinstance(earned[aid], str) else None}
                    for aid, title, desc, icon in ACHIEVEMENTS]

    return {
        "generated_at": now.isoformat(),
        "learner": {"name": user.name, "member_since": user.created_at.isoformat() if user.created_at else None},
        "overall": {
            "xp": totals["xp"], "level": 1 + totals["xp"] // 500,
            "topics_started": totals["topics_started"], "topics_completed": totals["topics_completed"], "topics_total": len(topics_out),
            "modules_completed": totals["modules_completed"], "modules_total": totals["modules_total"],
            "sections_passed": totals["sections_passed"], "sections_total": totals["sections_total"],
            "projects_passed": totals["projects_passed"],
            "questions_answered": sum(q.total for q in quizzes),
            "problems_solved": len(problems),
            "learning_minutes": passed_section_minutes,
            "longest_streak": longest,
        },
        "topics": topics_out,
        "completed_modules": completed_modules,
        "achievements": achievements,
    }
