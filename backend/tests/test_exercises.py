"""Every lesson exercise in the courses is well formed (frontend/src/lib/exercises.js reads them), and every Python
"predict the output" block really prints what it says — run in the sandbox like a learner's code."""
import re

import pytest

from app.config import get_settings
from app.content.loader import registry
from app.grader.service import run_python, trace_python

KINDS = ("predict-output", "fill-blank", "order-lines", "spot-bug", "python-visualize", "algo-animate")
ALGORITHMS = {"bubble-sort", "insertion-sort", "selection-sort", "merge-sort", "quick-sort", "binary-search", "bfs", "dfs",
              "heap-push", "lcs"}           # frontend/src/lib/algorithms.js
FENCE = re.compile(r"^```(" + "|".join(KINDS) + r")[ \t]*\n(.*?)\n```[ \t]*$", re.M | re.S)


def _split(body: str):
    lines = body.replace("\r\n", "\n").rstrip("\n").split("\n")
    lang = "python"
    if lines and re.match(r"^--- lang\s+\S+", lines[0]):
        lang = lines.pop(0).split(None, 2)[2].strip()
    code, sections, args, cur = [], {}, {}, None
    for line in lines:
        m = re.match(r"^--- ([a-z]+)\s*(.*)$", line)
        if m:
            cur = m.group(1)
            sections[cur], args[cur] = [], m.group(2).strip()
            continue
        (sections[cur] if cur else code).append(line)
    return lang, "\n".join(code).rstrip("\n"), {k: "\n".join(v).strip("\n") for k, v in sections.items()}, args


def _normal(s: str) -> str:
    return "\n".join(line.rstrip() for line in s.replace("\r\n", "\n").split("\n")).strip("\n")


def _blocks():
    registry.load(get_settings().content_dir)
    for topic in registry.topics.values():
        for module in topic.modules:
            for section in module.sections:
                for m in FENCE.finditer(section.content):
                    yield f"{topic.slug}/{module.slug}/{section.slug}", m.group(1), m.group(2)


BLOCKS = list(_blocks())


def test_the_courses_use_every_kind():
    assert {kind for _, kind, _ in BLOCKS} == set(KINDS)


@pytest.mark.parametrize(("where", "kind", "body"), BLOCKS, ids=[f"{w}:{k}:{i}" for i, (w, k, _) in enumerate(BLOCKS)])
def test_exercise_is_well_formed(where, kind, body):
    lang, code, sections, args = _split(body)
    assert code.strip(), f"{where}: {kind} is empty"
    if kind == "predict-output":
        assert sections.get("output", "").strip(), f"{where}: no --- output"
        assert sections.get("explain", "").strip(), f"{where}: no --- explain"
        if lang == "python":
            r = run_python(code)
            assert r["exit_code"] == 0, f"{where}: the code fails: {r['stderr'][-500:]}"
            assert _normal(r["stdout"]) == _normal(sections["output"]), f"{where}: prints\n{r['stdout']}"
    elif kind == "fill-blank":
        blanks = code.count("___")
        answers = [line for line in sections.get("answers", "").split("\n") if line.strip()]
        assert blanks >= 1 and blanks == len(answers), f"{where}: {blanks} blanks but {len(answers)} answer lines"
        assert all(a.strip() for line in answers for a in line.split("|")), f"{where}: an empty alternative"
        if lang == "python":                       # the first answer for every blank makes valid Python
            filled = code
            for line in answers:
                filled = filled.replace("___", line.split("|")[0].strip(), 1)
            compile(filled, where, "exec")
    elif kind == "order-lines":
        lines = [line for line in code.split("\n") if line.strip()]
        assert len(lines) >= 3, f"{where}: too few lines to put in order"
        assert len(set(lines)) >= 2, f"{where}: every line is the same"
        if lang == "python":
            compile(code, where, "exec")
    elif kind == "spot-bug":
        n = len(code.split("\n"))
        bug = [int(x) for x in re.split(r"[,\s]+", args.get("bug", "")) if x]
        assert bug and all(1 <= b <= n for b in bug), f"{where}: --- bug must name lines 1..{n}"
        assert sections.get("explain", "").strip(), f"{where}: no --- explain"
    elif kind == "algo-animate":
        spec = dict(line.split(":", 1) for line in body.split("\n") if ":" in line)
        spec = {k.strip(): v.strip() for k, v in spec.items()}
        assert spec.get("algorithm") in ALGORITHMS, f"{where}: unknown algorithm {spec.get('algorithm')!r}"
        assert spec.get("input"), f"{where}: no input"
        if spec["algorithm"] == "binary-search":
            assert spec.get("target"), f"{where}: binary-search needs a target"
    elif kind == "python-visualize":
        t = trace_python(code)
        assert t["error"] is None and t["steps"] and not t["stopped"], f"{where}: {t['error'] or t['stopped']}"
