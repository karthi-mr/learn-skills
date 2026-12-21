"""Certificate nudges: "You're 2 modules from your Python certificate" — for enrolled courses that are well under
way (half done, or 3 modules or fewer left) and have no certificate yet. Shown on the dashboard and in the weekly
email, closest first."""
from __future__ import annotations

from typing import Any

MAX = 3


def _step(p: dict[str, Any]) -> dict[str, str] | None:
    """Where to go next in this course: the first open lesson not passed, else the module test or project, else the exam."""
    for m in p["modules"]:
        if m["cleared"] or not m["unlocked"]:
            continue
        if m.get("paywalled"):
            return {"label": "Unlock the course", "path": f"/learn/{p['slug']}", "locked": "1"}
        for sec in m["sections"]:
            if sec["unlocked"] and not sec["passed"]:
                return {"label": sec["title"], "path": f"/learn/{p['slug']}/{m['slug']}/{sec['slug']}"}
        final = m["project"] or m["test"] or {}
        if final.get("unlocked"):
            kind = "project" if m["project"] else "test"
            return {"label": f"{m['title']} — module {kind}", "path": f"/learn/{p['slug']}/{m['slug']}/{kind}"}
    if p["exam"]["unlocked"] and not p["exam"]["passed"]:
        return {"label": "Final exam", "path": f"/learn/{p['slug']}/exam"}
    return None


def certificate_nudges(progress: dict[str, dict[str, Any]], enrolled: set[str] | dict) -> list[dict[str, Any]]:
    out = []
    for slug, p in progress.items():
        if slug not in enrolled or p["exam"]["certificate"] or p.get("view_mode") or not p["modules_total"]:
            continue
        left = p["modules_total"] - sum(1 for m in p["modules"] if m["cleared"])
        exam_left = not p["exam"]["passed"]
        if left == 0 and not exam_left:
            continue                                     # finished: the course page offers the certificate
        if p["percent"] < 50 and left > 3:
            continue
        if sum(1 for m in p["modules"] if m["cleared"]) == 0:
            continue
        step = _step(p)
        if left == 0:
            text = f"Only the final exam stands between you and your {p['title']} certificate"
        else:
            text = (f"You're {left} module{'' if left == 1 else 's'}"
                    f"{' and the final exam' if exam_left else ''} from your {p['title']} certificate")
        out.append({"slug": slug, "title": p["title"], "gradient": p.get("gradient"), "icon": p.get("icon"),
                    "modules_left": left, "exam_left": exam_left, "percent": p["percent"],
                    "modules_total": p["modules_total"], "text": text, "next": step,
                    "locked": bool(step and step.get("locked"))})
    out.sort(key=lambda n: (n["modules_left"], -n["percent"]))
    return out[:MAX]
