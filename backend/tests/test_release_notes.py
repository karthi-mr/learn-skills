"""The release notes behind the What's new page (app/release_notes.py, backend/RELEASE_NOTES.md)."""
import re

from tests.test_account import client  # noqa: F401  (the fixture)


def _key(v):
    return tuple(int(p) for p in v.split("."))


def test_newest_release_notes_entry_is_this_version():
    """Every version bump comes with its notes: the newest entry must name the version the app reports."""
    from app import release_notes
    from app.main import app

    releases = release_notes.load()["releases"]
    assert releases, "backend/RELEASE_NOTES.md is missing or has no '## <version> — <date>' entries"
    assert releases[0]["last"] == app.version, (
        f"backend/RELEASE_NOTES.md starts at {releases[0]['versions']}, but the app is {app.version}: "
        "add a '## {app.version} — <date>' entry at the top describing what changed"
    )


def test_release_notes_are_newest_first_and_well_formed():
    from app import release_notes

    releases = release_notes.load()["releases"]
    seen = set()
    for r in releases:
        assert re.fullmatch(r"\d+\.\d+\.\d+", r["first"]) and re.fullmatch(r"\d+\.\d+\.\d+", r["last"]), r["versions"]
        assert _key(r["first"]) <= _key(r["last"]), r["versions"]
        assert r["body"].strip(), f"{r['versions']} has no notes"
        assert r["last"] not in seen, f"{r['last']} appears twice"
        seen.add(r["last"])
    lasts = [_key(r["last"]) for r in releases]
    assert lasts == sorted(lasts, reverse=True), "entries must be newest first"
    for newer, older in zip(releases, releases[1:]):
        assert _key(older["last"]) < _key(newer["first"]), f"{older['versions']} overlaps {newer['versions']}"


def test_parse_handles_ranges_and_intro():
    from app.release_notes import parse

    d = parse("# Notes\n\nIntro text.\n\n---\n\n## 1.2.3 — 1 Jan 2027\n- A\n\n## 1.2.0–1.2.2 — 31 Dec 2026\n- B\n")
    assert d["intro"] == "Intro text."
    assert [(r["first"], r["last"], r["date"], r["body"]) for r in d["releases"]] == [
        ("1.2.3", "1.2.3", "1 Jan 2027", "- A"),
        ("1.2.0", "1.2.2", "31 Dec 2026", "- B"),
    ]


def test_release_notes_api_is_public(client):  # noqa: F811
    client.cookies.clear()
    r = client.get("/api/release-notes")
    assert r.status_code == 200
    body = r.json()
    assert body["releases"][0]["last"] == client.app.version
    assert body["releases"][0]["body"].lstrip().startswith("- ")              # the newest entry has its notes
    assert any("What's new" in r["body"] for r in body["releases"])          # and older ones are there too
