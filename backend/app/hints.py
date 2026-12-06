"""Progressive help for project criteria a learner keeps failing.

* 1st failure  → the normal grader message (and the author's ``hint`` if the criterion has one).
* 2nd failure  → a smaller next step: which functions / endpoints the check exercises and the lesson
                 section that covers them.
* 3rd failure+ → the exact check can be revealed: the hidden test code, the required patterns, or the
                 HTTP requests the grader sends.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable
from pathlib import PurePosixPath
from typing import Any

import yaml

from .content.loader import Module
from .search import best_section

FOCUS_AFTER = 2
REVEAL_AFTER = 3

_STOP = {"the", "and", "with", "your", "for", "from", "that", "this", "uses", "use", "are", "has", "all", "via", "into"}


def failure_counts(submission_results: Iterable[dict[str, Any]]) -> Counter:
    """How many submissions failed each criterion id."""
    counts: Counter = Counter()
    for results in submission_results:
        for c in (results or {}).get("criteria", []):
            if not c.get("passed"):
                counts[c["id"]] += 1
    return counts


def _imported_names(tests: str, entry_stem: str) -> list[str]:
    names: list[str] = []
    # JS/TS: import { a, b as c } from '@submission/…'   /  import X from '@submission/…'
    for braces, default in re.findall(r"import\s+(?:\{([^}]*)\}|(\w+))[^;\n]*?from\s+['\"]@submission/", tests):
        if default:
            names.append(default)
        for part in braces.split(","):
            name = part.strip().split(" as ")[0].strip()
            if name and name != "type":
                names.append(name.removeprefix("type ").strip())
    # Python: from solution import a, b   /   from app.main import app
    for module, imported in re.findall(r"^\s*from\s+([\w.]+)\s+import\s+\(?([^)\n]+)\)?", tests, re.M):
        if module.split(".")[0] in {entry_stem, "app", "solution", "main"} or module == entry_stem:
            names += [n.strip().split(" as ")[0] for n in imported.split(",") if n.strip() and n.strip() != "*"]
    seen: list[str] = []
    for n in names:
        if n and n not in seen:
            seen.append(n)
    return seen[:8]


def _shell_examples(tests: str, script: str) -> list[str]:
    """Literal `run("sub", "arg")` calls in shell-project tests → `./script.sh sub arg`."""
    out: list[str] = []
    for args in re.findall(r"\brun\(((?:\s*(?:\"[^\"\n]*\"|'[^'\n]*')\s*,?)+)\)", tests):
        parts = [a[1:-1] for a in re.findall(r"\"[^\"\n]*\"|'[^'\n]*'", args)]
        shown = " ".join(p if re.fullmatch(r"[\w./=:@%+-]+", p) else "'" + p.replace("'", "'\\''") + "'" for p in parts)
        cmd = f"./{script} {shown}".strip()
        if cmd not in out:
            out.append(cmd)
    return out[:4]


def _http_requests(steps: list[dict[str, Any]]) -> list[str]:
    out = []
    for s in steps:
        if "websocket" in s:
            out.append(f"WebSocket {s['websocket']}")
        elif "path" in s:
            expect = s.get("expect", {})
            status = f" → expects {expect['status']}" if "status" in expect else ""
            out.append(f"{s.get('method', 'GET').upper()} {s['path']}{status}")
    seen: list[str] = []
    for r in out:
        if r not in seen:
            seen.append(r)
    return seen[:8]


def _focus(c: dict[str, Any], entry_stem: str, entry_name: str = "") -> tuple[str, list[str], list[str]]:
    """(sentence, names to show, words to find a lesson with)."""
    kind = c["type"]
    title_words = [w for w in re.findall(r"[A-Za-z][\w-]{2,}", c["title"]) if w.lower() not in _STOP]
    if kind == "unit" and entry_name.endswith(".sh") and c.get("tests"):
        examples = _shell_examples(c["tests"], entry_name)
        if examples:
            words = [w for e in examples for w in re.findall(r"[A-Za-z][\w-]{2,}", e)]
            return ("The tests run your script like this: " + "; ".join(f"`{e}`" for e in examples)
                    + ". Run the same commands yourself and compare the output and exit code.", examples, words + title_words)
    if kind in ("unit", "vitest", "tsc") and c.get("tests"):
        names = _imported_names(c["tests"], entry_stem)
        if names:
            return ("This check calls " + ", ".join(f"`{n}`" for n in names)
                    + ". Re-read their spec in the starter comments and try the edge cases yourself.", names, names + title_words)
    if kind == "tsc":
        return ("Run `tsc --noEmit --strict` on your file: every type error must be fixed.", [], title_words)
    if kind == "http":
        reqs = _http_requests(c.get("steps", []))
        if reqs:
            paths = [w for r in reqs for w in re.findall(r"[A-Za-z]\w{2,}", r.split(" ", 1)[1])]
            return ("The grader sends: " + "; ".join(f"`{r}`" for r in reqs)
                    + ". Call these yourself (e.g. in /docs or with curl) and compare the responses.", reqs, paths + title_words)
    if kind == "static":
        f = c.get("file") or ""
        where = (f" in every `{f.rsplit('/', 1)[-1].lstrip('*')}` file of your project" if "*" in f
                 else f" in `{f}`" if f else "")
        return (f"This is a code check{where}: the grader looks for specific constructs named in the title — "
                f"“{c['title']}”.", [], title_words)
    if kind == "pytest" and c.get("mutation"):
        mfile = c["mutation"].get("file", "the app")
        return (f"Your own tests must catch a bug the grader plants in `{mfile}`. Add a test that checks the exact "
                "behaviour named in the title.", [], title_words)
    if kind == "pytest":
        n = c.get("min_tests")
        return ((f"At least {n} of your own tests must exist and pass. " if n else "Your own test suite must pass. ")
                + "Run `pytest -q` locally before uploading.", [], title_words)
    if kind == "mypy":
        return ("Run `mypy " + " ".join(c.get("args", [])) + "` locally and fix every error it reports.", [], title_words)
    return (f"Focus on: “{c['title']}”.", [], title_words)


def _exact_check(c: dict[str, Any]) -> tuple[str, str] | None:
    """(code, language) revealing what the criterion checks."""
    kind = c["type"]
    if kind in ("unit", "vitest", "tsc") and c.get("tests"):
        lang = "python" if kind == "unit" else ("tsx" if c.get("lang") == "tsx" or kind == "tsc" else "jsx")
        return c["tests"].rstrip() + "\n", lang
    if kind == "static":
        lines = []
        if c.get("file"):
            lines.append(f"# checked file: {c['file']}")
        for key, label in (("patterns", "must ALL match"), ("any", "at least ONE must match"), ("not_patterns", "must NOT match")):
            if c.get(key):
                lines.append(f"# {label} (Python regular expressions):")
                lines += [f"  {p}" for p in c[key]]
        if c.get("files"):
            lines.append("# files that must exist: " + ", ".join(c["files"]))
        return "\n".join(lines) + "\n", "text"
    if kind == "http":
        return yaml.safe_dump(c.get("steps", []), sort_keys=False, allow_unicode=True, width=100), "yaml"
    if kind == "pytest" and c.get("mutation"):
        m = c["mutation"]
        return (f"# The grader changes {m.get('file')}:\n#   {m.get('replace')!r}\n# into\n#   {m.get('with')!r}\n"
                "# and runs YOUR tests — at least one of them must now FAIL.\n"), "text"
    if kind == "mypy":
        return "mypy " + " ".join(c.get("args", [])) + "\n", "bash"
    return None


def build_hints(module: Module, topic_slug: str, counts: Counter) -> dict[str, dict[str, Any]]:
    """Hints for every criterion that has failed at least once, keyed by criterion id."""
    entry_stem = PurePosixPath(module.project.entrypoint).stem
    hints: dict[str, dict[str, Any]] = {}
    for c in module.project.criteria:
        failures = counts.get(c["id"], 0)
        if failures == 0:
            continue
        hint: dict[str, Any] = {"failures": failures, "level": 0, "focus_after": FOCUS_AFTER, "reveal_after": REVEAL_AFTER}
        if failures >= FOCUS_AFTER:
            sentence, names, words = _focus(c, entry_stem, PurePosixPath(module.project.entrypoint).name)
            hint.update(level=1, focus=sentence, names=names, lesson=best_section(module.slug, topic_slug, words, c.get("category")))
        if failures >= REVEAL_AFTER:
            exact = _exact_check(c)
            if exact:
                hint.update(level=2, check=exact[0], check_lang=exact[1])
        hints[c["id"]] = hint
    return hints
