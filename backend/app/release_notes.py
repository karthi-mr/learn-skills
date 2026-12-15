"""The release notes (backend/RELEASE_NOTES.md), split into one entry per version for the What's new page.

Each entry is a `## <versions> — <date>` heading and the Markdown under it, newest first. <versions> is one version
("1.0.166") or a range built and shipped together ("1.0.160–1.0.165"). tests/test_release_notes.py checks that the
newest entry is the app's own version, so a version bump can't ship without its notes.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from typing import Any

NOTES = Path(__file__).resolve().parent.parent / "RELEASE_NOTES.md"
HEADING = re.compile(r"^## (?P<versions>\S+(?:\s*[–-]\s*\S+)?) — (?P<date>.+?)\s*$", re.M)
VERSION = re.compile(r"\d+\.\d+\.\d+")


def parse(text: str) -> dict[str, Any]:
    """{"intro": Markdown before the first entry, "releases": [{versions, first, last, date, body}]}."""
    marks = list(HEADING.finditer(text))
    intro = text[: marks[0].start()] if marks else text
    intro = re.sub(r"^# .*\n", "", intro).replace("\n---\n", "\n").strip()
    releases = []
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        found = VERSION.findall(m["versions"])
        releases.append({
            "versions": m["versions"],
            "first": found[0] if found else m["versions"],
            "last": found[-1] if found else m["versions"],
            "date": m["date"],
            "body": text[m.end():end].replace("\n---\n", "\n").strip(),
        })
    return {"intro": intro, "releases": releases}


@lru_cache(maxsize=1)
def _load(mtime: float) -> dict[str, Any]:
    return parse(NOTES.read_text(encoding="utf-8"))


def load() -> dict[str, Any]:
    try:
        return _load(NOTES.stat().st_mtime)
    except OSError:
        return {"intro": "", "releases": []}
