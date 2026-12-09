"""Email alerts for the people who run this server: the code sandbox failing at start-up, and server errors
(a request that crashed). Sent to ALERT_EMAILS (comma-separated; default: ADMIN_EMAILS) through the normal mailer,
at most once an hour per kind of problem, so a crash loop doesn't flood the inbox. Without SMTP they're only logged."""

from __future__ import annotations

import logging
import threading
import time
from collections import deque
from datetime import UTC, datetime

from . import mailer
from .config import get_settings

log = logging.getLogger("skillforge.alerts")
EVERY = 3600                 # seconds between two alerts of the same kind
_last: dict[str, float] = {}
_skipped: dict[str, int] = {}
_lock = threading.Lock()
history: deque[dict] = deque(maxlen=50)    # recent alerts, newest last (Admin → Status)


def recipients() -> list[str]:
    settings = get_settings()
    explicit = [e.strip() for e in settings.alert_emails.split(",") if e.strip()]
    return explicit or sorted(settings.admin_email_set)


def notify(kind: str, subject: str, body: str) -> bool:
    """Email an alert unless one of this `kind` went out in the last hour. Returns whether it was sent (queued)."""
    log.error("ALERT %s: %s", kind, subject)
    entry = {"at": datetime.now(UTC).isoformat(), "kind": kind.split(":")[0], "subject": subject, "emailed": False}
    with _lock:
        history.append(entry)
    to = recipients()
    if not to:
        return False
    now = time.monotonic()
    with _lock:
        if now - _last.get(kind, -EVERY) < EVERY:
            _skipped[kind] = _skipped.get(kind, 0) + 1
            return False
        entry["emailed"] = True
        _last[kind] = now
        repeats = _skipped.pop(kind, 0)
    settings = get_settings()
    text = body + (f"\n\n(The same problem happened {repeats} more time(s) since the last alert.)" if repeats else "")
    text += f"\n\n— your SkillForge server at {settings.public_url}\n"

    def send() -> None:
        for address in to:
            mailer.send(address, f"[SkillForge alert] {subject}", text)

    threading.Thread(target=send, daemon=True).start()     # never hold up the request (or start-up) on SMTP
    return True
