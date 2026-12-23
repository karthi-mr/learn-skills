"""Reminders for a library in Chennai."""

from datetime import date, timedelta
from zoneinfo import ZoneInfo

from celery import Celery
from celery.schedules import crontab

import loans

app = Celery("library", broker="memory://", backend="cache+memory://")

TEXTS = {"soon": "Due soon: loan {}", "late": "Late: loan {}"}


def configure(app):
    """The time zone and the four scheduled jobs."""
    app.conf.timezone = "Asia/Kolkata"
    app.conf.beat_schedule = {
        "reminders": {"task": "library.send_reminders", "schedule": crontab(minute=0, hour=8)},
        "statistics": {"task": "library.statistics", "schedule": crontab(minute=30, hour=6, day_of_week="mon")},
        "backup": {"task": "library.backup", "schedule": crontab(minute="*/20", hour="22-23")},
        "heartbeat": {"task": "library.heartbeat", "schedule": 30, "options": {"expires": 25}},
    }


def due(loans, day):
    """[(loan id, "soon" or "late"), …] for this day."""
    found = []
    for loan in sorted(loans, key=lambda loan: loan["id"]):
        days_left = (loan["due"] - day).days
        if loan["returned"]:
            continue
        if days_left == 2:
            found.append((loan["id"], "soon"))
        elif days_left < 0 and days_left % 7 == 0:
            found.append((loan["id"], "late"))
    return found


@app.task(name="library.send_reminder")
def send_reminder(loan_id, kind, day):
    if loans.claim(f"{loan_id}-{kind}-{day}"):
        loans.send_mail(loans.get(loan_id)["member"], TEXTS[kind].format(loan_id))


@app.task(name="library.send_reminders")
def send_reminders(day=None):
    day = date.fromisoformat(day) if day else loans.now().astimezone(ZoneInfo("Asia/Kolkata")).date()
    found = due(loans.all_loans(), day)
    for loan_id, kind in found:
        send_reminder.delay(loan_id, kind, day.isoformat())
    return len(found)


def days_to_catch_up(last_day, today):
    """The days that still need reminders, as text."""
    first = today if last_day is None else max(last_day + timedelta(days=1), today - timedelta(days=6))
    return [(first + timedelta(days=i)).isoformat() for i in range((today - first).days + 1)]


if __name__ == "__main__":
    loans.add(1, "asha", date(2026, 1, 7))
    loans.add(2, "ben", date(2025, 12, 29))
    print(due(loans.all_loans(), date(2026, 1, 5)))
    print(days_to_catch_up(date(2026, 1, 2), date(2026, 1, 4)))
