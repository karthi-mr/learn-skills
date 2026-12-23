"""The weekly progress email: what the learner finished in the last 7 days, time studied, the streak, and the next
lesson to open — sent on Mondays (WEEKLY_EMAIL_WEEKDAY / WEEKLY_EMAIL_HOUR_UTC) by a background thread.

Who gets it: verified email, `weekly_email` on (Account → Emails, or the one-click link at the bottom of every email),
and some study in the last 30 days — people who stopped using the app aren't emailed every week. Each learner gets
at most one every 6 days (users.weekly_email_at), so a restart or a second check in the same hour sends nothing twice.
Without SMTP (or with WEEKLY_EMAIL=false) the thread doesn't start.
"""

import logging
import threading
import time
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from . import mailer, nudges
from .attempts import EXAM_SLUG, TEST_SLUG
from .config import get_settings
from .content.loader import registry
from .course_reset import kept_activity
from .db import SessionLocal
from .insights import _streaks
from .models import FocusSession, ProblemProgress, ProjectSubmission, QuizAttempt, User
from .progress import all_progress, load_activity, quiz_passed

log = logging.getLogger("skillforge.weekly_email")
CHECK_EVERY = 3600              # seconds
ACTIVE_WITHIN = timedelta(days=30)
MIN_GAP = timedelta(days=6)
_thread: threading.Thread | None = None


def unsubscribe_token(user: User) -> str:
    s = get_settings()
    return jwt.encode({"purpose": "weekly-off", "u": user.id}, s.jwt_secret, algorithm=s.jwt_algorithm)


def read_unsubscribe(token: str) -> int | None:
    s = get_settings()
    try:
        data = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm])
    except jwt.PyJWTError:
        return None
    return data.get("u") if data.get("purpose") == "weekly-off" and isinstance(data.get("u"), int) else None


def _next_lesson(progress: dict[str, dict], enrolled: set[str]) -> dict[str, str] | None:
    """The lesson to open next: in the enrolled course furthest along (not finished), its first open lesson not passed."""
    courses = sorted((p for slug, p in progress.items() if slug in enrolled and not p.get("completed")),
                     key=lambda p: -p.get("percent", 0))
    for p in courses:
        for m in p["modules"]:
            if not m["unlocked"] or m["completed"] or m.get("paywalled"):
                continue
            for sec in m["sections"]:
                if sec["unlocked"] and not sec["passed"]:
                    return {"course": p["title"], "module": m["title"], "lesson": sec["title"],
                            "path": f"/learn/{p['slug']}/{m['slug']}/{sec['slug']}"}
            if (m["project"] or m["test"] or {}).get("unlocked"):
                kind = "project" if m["project"] else "test"
                return {"course": p["title"], "module": m["title"], "lesson": f"the module {kind}",
                        "path": f"/learn/{p['slug']}/{m['slug']}/{kind}"}
    return None


def report(db: Session, user: User, now: datetime | None = None) -> dict[str, Any]:
    """The numbers for the last 7 days (UTC days for the streak)."""
    now = now or datetime.now(UTC)
    since = now - timedelta(days=7)
    quizzes = db.scalars(select(QuizAttempt).where(QuizAttempt.user_id == user.id).order_by(QuizAttempt.created_at)).all()
    projects = db.scalars(select(ProjectSubmission).where(ProjectSubmission.user_id == user.id)).all()
    problems = db.scalars(select(ProblemProgress).where(ProblemProgress.user_id == user.id)).all()
    minutes = db.scalar(select(func.coalesce(func.sum(FocusSession.minutes), 0))
                        .where(FocusSession.user_id == user.id, FocusSession.started_at >= since)) or 0

    def recent(dt: datetime) -> bool:
        dt = dt if dt.tzinfo else dt.replace(tzinfo=UTC)
        return since <= dt <= now

    lessons, seen, per_topic = 0, set(), Counter()
    for q in quizzes:                                   # oldest first: a lesson counts the week it was FIRST passed
        if q.section_slug in (TEST_SLUG, EXAM_SLUG):
            continue
        key = (q.topic_slug, q.module_slug, q.section_slug)
        if key in seen or not quiz_passed(q.score, q.total):
            continue
        seen.add(key)
        if recent(q.created_at):
            lessons += 1
            per_topic[q.topic_slug] += 1
    week_quizzes = [q for q in quizzes if recent(q.created_at)]
    tests_passed = sum(1 for q in week_quizzes if q.section_slug == TEST_SLUG and q.total and 100 * q.score >= 70 * q.total)
    project_runs = [p for p in projects if recent(p.created_at)]
    days = {(q.created_at if q.created_at.tzinfo else q.created_at.replace(tzinfo=UTC)).date() for q in quizzes}
    days |= {(p.created_at if p.created_at.tzinfo else p.created_at.replace(tzinfo=UTC)).date() for p in projects}
    days |= {at.date() for at in kept_activity(user)}          # courses started over since
    streak, _longest = _streaks(days, now.date())
    activity = load_activity(db, user)
    progress = all_progress(db, user, activity)
    courses = [{"title": registry.topics[t].title, "lessons": n} for t, n in per_topic.most_common() if t in registry.topics]
    return {
        "lessons": lessons, "quizzes": len(week_quizzes), "tests_passed": tests_passed,
        "projects": len(project_runs), "problems": sum(1 for p in problems if recent(p.created_at)),
        "minutes": int(minutes), "streak": streak, "courses": courses,
        "active_days": len({d for d in days if since.date() <= d <= now.date()}),
        "next": _next_lesson(progress, set(activity.enrolled)),
        "nudges": nudges.certificate_nudges(progress, activity.enrolled)[:2],
    }


def compose(user: User, r: dict[str, Any]) -> tuple[str, str]:
    """(subject, plain-text body)."""
    url = get_settings().public_url.rstrip("/")
    first = (user.name or "there").split()[0]
    did = r["lessons"] or r["quizzes"] or r["projects"] or r["problems"]
    subject = (f"Your SkillForge week: {r['lessons']} lesson{'' if r['lessons'] == 1 else 's'} done"
               if did else "Your SkillForge week — pick up where you left off")
    lines = [f"Hi {first},", ""]
    if did:
        lines += ["Here's your last 7 days on SkillForge:", ""]
        lines.append(f"  • Lessons finished: {r['lessons']}")
        lines.append(f"  • Quizzes taken: {r['quizzes']}")
        if r["tests_passed"]:
            lines.append(f"  • Module tests passed: {r['tests_passed']}")
        if r["projects"]:
            lines.append(f"  • Project submissions: {r['projects']}")
        if r["problems"]:
            lines.append(f"  • Practice problems solved: {r['problems']}")
        if r["minutes"]:
            lines.append(f"  • Focus time: {r['minutes'] // 60} h {r['minutes'] % 60} min" if r["minutes"] >= 60
                         else f"  • Focus time: {r['minutes']} min")
        lines.append(f"  • Days you studied: {r['active_days']} of 7")
        if r["streak"]:
            lines.append(f"  • Current streak: {r['streak']} day{'' if r['streak'] == 1 else 's'}")
        if r["courses"]:
            lines += ["", "By course:"] + [f"  • {c['title']}: {c['lessons']} lesson{'' if c['lessons'] == 1 else 's'}" for c in r["courses"][:5]]
    else:
        lines += ["You didn't study on SkillForge in the last 7 days — a short session this week keeps it fresh."]
    for n in r.get("nudges") or []:
        lines += ["", f"🎓 {n['text']}."]
        if n.get("next"):
            lines.append(f"  Next: {n['next']['label']} — {url}{n['next']['path']}")
    if r["next"]:
        n = r["next"]
        lines += ["", f"Up next: {n['course']} › {n['module']} › {n['lesson']}", f"  {url}{n['path']}"]
    else:
        lines += ["", f"Pick your next course: {url}/topics"]
    lines += ["", "Keep going!", "— SkillForge", "",
              "You get this email every week while you study on SkillForge.",
              f"Stop these emails: {url}/api/email/weekly-off?token={unsubscribe_token(user)}",
              f"Or change it in Account → Emails: {url}/account#emails"]
    return subject, "\n".join(lines)


def due(db: Session, now: datetime) -> list[User]:
    """Learners to email now: verified, opted in, studied in the last 30 days, not emailed in the last 6."""
    active_since = now - ACTIVE_WITHIN
    active = (select(QuizAttempt.user_id).where(QuizAttempt.created_at >= active_since)
              .union(select(ProjectSubmission.user_id).where(ProjectSubmission.created_at >= active_since)))
    return list(db.scalars(select(User).where(
        User.weekly_email.is_(True), User.email_verified_at.is_not(None),
        or_(User.weekly_email_at.is_(None), User.weekly_email_at < now - MIN_GAP),
        User.id.in_(active),
    ).order_by(User.id)).all())


def send_due(now: datetime | None = None) -> int:
    """Send this week's emails if it's the day and hour (returns how many went)."""
    s = get_settings()
    now = now or datetime.now(UTC)
    if now.weekday() != s.weekly_email_weekday or now.hour < s.weekly_email_hour_utc:
        return 0
    sent = 0
    with SessionLocal() as db:
        for user in due(db, now):
            try:
                subject, body = compose(user, report(db, user, now))
                mailer.send(user.email, subject, body, user.id)
            except Exception:  # noqa: BLE001
                log.exception("weekly email for user %s failed", user.id)
                continue
            user.weekly_email_at = now
            db.commit()
            sent += 1
    if sent:
        log.info("weekly progress emails sent: %d", sent)
    return sent


def start() -> None:
    """Check every hour in the background (called at start-up)."""
    global _thread
    s = get_settings()
    if _thread is not None or not s.weekly_email or not s.smtp_host:
        return

    def loop() -> None:
        time.sleep(60)                     # let start-up finish first
        while True:
            try:
                send_due()
            except Exception:  # noqa: BLE001
                log.exception("weekly email check failed")
            time.sleep(CHECK_EVERY)

    _thread = threading.Thread(target=loop, daemon=True, name="weekly-email")
    _thread.start()
