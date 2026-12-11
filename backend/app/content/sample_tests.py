"""Downloadable sample tests for a project: a zip learners run on their own machine before submitting.

For every hidden-test criterion it keeps the set-up code (imports, constants, helpers) and the FIRST test only, so
learners can see exactly how their code is called and checked without receiving the whole hidden suite:

* `unit` criteria (pytest — Python projects, and the Bash/Git projects, which are checked from Python) →
  tests/test_<criterion>.py
* `vitest` criteria (JavaScript, TypeScript, React) → tests/<criterion>.test.<ext>, importing ./<your file>
* HTTP checks (APIs) → API_CHECKS.md: the first request of every check and what must come back
* Code checks, type checks, mypy and "your own tests" criteria are listed in README.md (titles say what they need)

Generated from the real criteria, so it can never drift from the grader.
"""

from __future__ import annotations

import ast
import io
import json
import re
import zipfile
from typing import Any

from .loader import Module

_PY_TEST = re.compile(r"^(async\s+)?def\s+test_\w*\s*\(")
_JS_TEST = re.compile(r"^(test|it|describe)(\.\w+)?\s*\(")


def _chunks(source: str) -> list[list[str]]:
    """Split code into top-level chunks: a chunk starts at a column-0 line (closing brackets continue a chunk, and
    decorators join the definition below them)."""
    chunks: list[list[str]] = []
    for line in source.rstrip().splitlines():
        starts = bool(line) and not line[0].isspace() and not line.startswith((")", "]", "}"))
        if starts and chunks and not all(x.startswith("@") or not x.strip() for x in chunks[-1]):
            chunks.append([line])
        elif starts and not chunks:
            chunks.append([line])
        elif chunks:
            chunks[-1].append(line)
        else:
            chunks.append([line])
    return chunks


def _py_first_test_only(source: str) -> tuple[str, int, int]:
    """Python: split with the parser itself (strings may contain unindented lines), keep set-up + the first test."""
    lines = source.rstrip().splitlines()
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return _first_test_only(source, _PY_TEST)
    kept: list[str] = []
    seen = 0
    for node in tree.body:
        start = min([node.lineno] + [d.lineno for d in getattr(node, "decorator_list", [])])
        text = "\n".join(lines[start - 1:node.end_lineno])
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test"):
            seen += 1
            if seen > 1:
                continue
        kept.append(text)
    return "\n\n".join(kept) + "\n", min(seen, 1), seen


def _first_test_only(source: str, is_test: re.Pattern[str]) -> tuple[str, int, int]:
    """(code with set-up + the first test, tests kept, tests in the original)."""
    kept: list[str] = []
    seen = 0
    for chunk in _chunks(source):
        head = next((x for x in chunk if x.strip() and not x.startswith("@")), "")
        if is_test.match(head):
            seen += 1
            if seen > 1:
                continue
        kept.append("\n".join(chunk).rstrip())
    return "\n\n".join(k for k in kept if k.strip()) + "\n", min(seen, 1), seen


def _step_line(step: dict[str, Any]) -> str:
    if "websocket" in step:
        msgs = "; ".join(f"{k} {json.dumps(v)}" for m in step.get("messages", []) for k, v in m.items())
        return f"- WebSocket `{step['websocket']}`: {msgs}"
    method = step.get("method", "GET")
    path = re.sub(r"\{\{(\w+)\}\}", r"<\1>", str(step.get("path", "")))
    body = ""
    for kind in ("json", "data"):
        if kind in step:
            body = f" with {'JSON' if kind == 'json' else 'form'} `{json.dumps(step[kind])}`"
    if "files" in step:
        body = f" uploading `{', '.join(step['files'])}`"
    if "headers" in step:
        body += f" and headers `{json.dumps(step['headers'])}`"
    exp = step.get("expect") or {}
    want = []
    if "status" in exp:
        want.append(f"status **{exp['status']}**")
    if exp.get("keys"):
        want.append(f"keys {', '.join(f'`{k}`' for k in exp['keys'])}")
    if exp.get("json"):
        want.append(f"JSON containing `{json.dumps(exp['json'])}`")
    if exp.get("paths"):
        want.append(f"values `{json.dumps(exp['paths'])}`")
    for k in ("len", "min_len", "type", "contains", "headers", "header_equals", "not_keys", "max_seconds"):
        if k in exp:
            want.append(f"{k.replace('_', ' ')} `{json.dumps(exp[k])}`")
    return f"- `{method} {path}`{body} → " + (", ".join(want) if want else "any success")


def build(module: Module) -> tuple[str, bytes] | None:
    """(file name, zip bytes) of the module's sample tests, or None for notebook / HTML & CSS projects (their checks
    already run in the browser while you work)."""
    p = module.project
    if p is None or p.notebook or p.web:
        return None
    entry = p.entrypoint.split("/")[-1]
    stem = entry.rsplit(".", 1)[0]
    files: dict[str, str] = {}
    api_lines: list[str] = []
    other: list[str] = []
    summary: list[str] = []
    js_lang = None
    for c in p.criteria:
        kind, cid = c["type"], re.sub(r"[^a-z0-9_]+", "_", c["id"].lower())
        if kind == "unit":
            code, kept, total = _py_first_test_only(c["tests"])
            files[f"tests/test_{cid}.py"] = f'"""Sample of the "{c["title"]}" check — {kept} of its {total} test(s)."""\n' + code
            summary.append(f"- `tests/test_{cid}.py` — **{c['title']}** ({kept} of {total} tests, {c['points']} pts)")
        elif kind == "vitest":
            lang = c.get("lang", "jsx")
            js_lang = js_lang or lang
            code, kept, total = _first_test_only(c["tests"], _JS_TEST)
            code = re.sub(r"([\"'])@submission/", r"\1../", code)
            files[f"tests/{cid}.test.{lang}"] = f"// Sample of the \"{c['title']}\" check — {kept} of its {total} test(s).\n" + code
            summary.append(f"- `tests/{cid}.test.{lang}` — **{c['title']}** ({kept} of {total} tests, {c['points']} pts)")
        elif kind == "http":
            steps = c.get("steps", [])
            api_lines += [f"### {c['title']} ({c['points']} pts)", ""] + [_step_line(s) for s in steps] + [""]
        else:
            what = {"static": "code check (reads your source)", "tsc": "type check with tsc --strict",
                    "mypy": "type check with mypy --strict", "pytest": "runs YOUR test suite"}.get(kind, kind)
            other.append(f"- **{c['title']}** — {what}, {c['points']} pts")
    if not files and not api_lines:
        return None

    readme = [f"# Sample tests — {p.title}", "",
              "A sample of the hidden checks for this project: for every check, the set-up code and its first test.",
              "Passing these is a good sign, not a guarantee — the grader runs more cases (edge cases, bigger inputs).", ""]
    if summary:
        readme += ["## Files", "", *summary, ""]
    if any(k.endswith(".py") for k in files):
        readme += ["## Run them (Python)", "",
                   f"1. Put this `tests/` folder next to your `{entry}`.",
                   "2. `pip install pytest`",
                   "3. From that folder: `PYTHONPATH=. pytest tests -q`  (Windows PowerShell: `$env:PYTHONPATH='.'; pytest tests -q`)", ""]
        if any("git" in t for t in files.values()) and p.entrypoint.endswith(".sh"):
            readme += ["These tests create throwaway Git repositories, so Git needs your name and email once:",
                       "`git config --global user.name \"Your Name\"` and `git config --global user.email you@example.com`.", ""]
    if js_lang:
        react = js_lang in ("jsx", "tsx")
        files["vitest.config.js"] = (
            "// Vitest settings matching the grader: global test/expect/vi and a browser-like DOM.\n"
            "export default {\n  test: { globals: true, environment: 'jsdom', setupFiles: ['./tests/setup.js'] },\n"
            "  esbuild: { jsx: 'automatic' },\n};\n")
        files["tests/setup.js"] = (
            "import { afterEach, vi } from 'vitest';\n"
            + ("import '@testing-library/jest-dom/vitest';\nimport { cleanup } from '@testing-library/react';\n"
               "afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });\n" if react else
               "afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });\n"))
        deps = "vitest jsdom" + (" @testing-library/react @testing-library/jest-dom @testing-library/user-event react react-dom"
                                 if react else "") + (" typescript" if js_lang in ("ts", "tsx") else "")
        readme += ["## Run them (Vitest)", "",
                   f"1. Put `tests/` and `vitest.config.js` next to your `{entry}`.",
                   f"2. `npm init -y && npm install -D {deps}`",
                   "3. `npx vitest run`", ""]
    if api_lines:
        files["API_CHECKS.md"] = "\n".join([f"# HTTP checks — {p.title}", "",
                                            "Each check sends these requests to your app in order (`<name>` = a value saved from an earlier "
                                            "response). Try them in `/docs` or with curl while `uvicorn` runs (a Flask app: "
                                            "curl or the browser while `flask run` runs).", "", *api_lines])
        readme += ["## API checks", "", "`API_CHECKS.md` lists the requests every HTTP check sends and what must come back.", ""]
    if other:
        readme += ["## Also graded (not runnable here)", "", *other, ""]
    files["README.md"] = "\n".join(readme)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, text in files.items():
            zf.writestr(f"sample-tests-{stem}/{path}", text)
    return f"sample-tests-{module.slug}.zip", buf.getvalue()
