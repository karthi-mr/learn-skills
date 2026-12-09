"""Is a newer SkillForge out? Every copy asks GitHub (the public repository's tags, no login) twice a day and remembers
the newest version. scripts/publish.sh tags each version it pushes to Docker Hub as v<version>, so a tag means "an
image you can pull", not just a commit.

The only request is GET https://api.github.com/repos/<UPDATE_CHECK_REPO>/tags — no account, email or usage data is
sent (GitHub sees the server's IP address, as with any web request). UPDATE_CHECK=false turns it off.
"""

from __future__ import annotations

import logging
import re
import threading
import time
from datetime import UTC, datetime

import httpx

from .config import get_settings

log = logging.getLogger("skillforge.updates")
EVERY_SECONDS = 12 * 3600
TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")

state: dict = {"latest": None, "checked_at": None, "error": None}
_lock = threading.Lock()
_thread: threading.Thread | None = None


def parse(version: str | None) -> tuple[int, int, int] | None:
    m = TAG.match(f"v{version}" if version and not version.startswith("v") else (version or ""))
    return tuple(int(x) for x in m.groups()) if m else None  # type: ignore[return-value]


def newest(tags: list[str]) -> str | None:
    versions = [v for v in (parse(t) for t in tags) if v]
    return ".".join(map(str, max(versions))) if versions else None


def fetch_tags(repo: str) -> list[str]:
    r = httpx.get(f"https://api.github.com/repos/{repo}/tags", params={"per_page": 100}, timeout=8,
                  headers={"Accept": "application/vnd.github+json", "User-Agent": "SkillForge-update-check"})
    r.raise_for_status()
    return [t["name"] for t in r.json() if isinstance(t, dict) and isinstance(t.get("name"), str)]


def check_now() -> None:
    s = get_settings()
    if not s.update_check or not s.update_check_repo:
        return
    try:
        latest = newest(fetch_tags(s.update_check_repo))
        with _lock:
            state.update(latest=latest or state["latest"], checked_at=datetime.now(UTC), error=None)
    except (httpx.HTTPError, ValueError) as exc:
        with _lock:
            state.update(checked_at=datetime.now(UTC), error=type(exc).__name__)
        log.info("update check failed: %s", exc)


def start() -> None:
    """Check now and every 12 hours, in the background (called at start-up)."""
    global _thread
    s = get_settings()
    if _thread is not None or not s.update_check or not s.update_check_repo:
        return

    def loop() -> None:
        time.sleep(20)                     # let start-up finish first
        while True:
            check_now()
            time.sleep(EVERY_SECONDS)

    _thread = threading.Thread(target=loop, daemon=True, name="update-check")
    _thread.start()


def status(current: str) -> dict:
    s = get_settings()
    with _lock:
        latest, checked, error = state["latest"], state["checked_at"], state["error"]
    newer = bool(latest and parse(latest) and parse(current) and parse(latest) > parse(current))
    return {"current": current, "latest": latest, "update_available": newer, "checked_at": checked, "error": error,
            "enabled": bool(s.update_check and s.update_check_repo), "show_to": s.update_notice_for}
