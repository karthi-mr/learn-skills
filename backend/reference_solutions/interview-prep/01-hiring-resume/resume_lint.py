"""Résumé bullet linter — see the brief for the exact rules."""

from collections import Counter

ACTION_VERBS = {
    "architected", "automated", "built", "created", "cut", "debugged", "delivered", "deployed", "designed",
    "developed", "drove", "enabled", "engineered", "established", "implemented", "improved", "increased",
    "integrated", "launched", "led", "mentored", "migrated", "optimized", "optimised", "owned", "raised",
    "redesigned", "reduced", "refactored", "replaced", "scaled", "shipped", "simplified", "streamlined",
    "tested", "trained", "wrote",
}
WEAK_STARTS = ("responsible for", "worked on", "helped", "assisted", "participated in", "involved in")
FIRST_PERSON = {"i", "me", "my", "we", "our"}
ISSUE_ORDER = ["too-short", "too-long", "weak-start", "no-action-verb", "no-metric", "first-person"]
PUNCTUATION = ".,;:!?()\"'"


def normalise(bullet: str) -> str:
    text = bullet.strip()
    while text and text[0] in "-*•":
        text = text[1:].lstrip()
    return text.strip()


def _bare(word: str) -> str:
    return word.lower().strip(PUNCTUATION)


def check_bullet(bullet: str) -> list[str]:
    text = normalise(bullet)
    if not text:
        return ["empty"]
    words = text.split()
    found = set()
    if len(words) < 6:
        found.add("too-short")
    if len(words) > 30:
        found.add("too-long")
    if text.lower().startswith(WEAK_STARTS):
        found.add("weak-start")
    if _bare(words[0]) not in ACTION_VERBS:
        found.add("no-action-verb")
    if not any(ch.isdigit() for ch in text):
        found.add("no-metric")
    if any(_bare(w) in FIRST_PERSON for w in words):
        found.add("first-person")
    return [code for code in ISSUE_ORDER if code in found]


def score_bullet(bullet: str) -> int:
    issues = check_bullet(bullet)
    if issues == ["empty"]:
        return 0
    return max(0, 100 - 20 * len(issues))


def _key(text: str) -> str:
    return " ".join(text.lower().split())


def lint_resume(bullets: list[str]) -> dict:
    report, seen, duplicates, counts = [], set(), [], Counter()
    for index, bullet in enumerate(bullets):
        text = normalise(bullet)
        issues = check_bullet(bullet)
        report.append({"text": text, "score": score_bullet(bullet), "issues": issues})
        counts.update(issues)
        key = _key(text)
        if key in seen:
            duplicates.append(index)
        seen.add(key)
    score = round(sum(b["score"] for b in report) / len(report)) if report else 0
    top = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
    return {"score": score, "bullets": report, "duplicates": duplicates, "top_issues": top}
