"""Module-end notebooks: Jupyter-style exercises graded by hidden checks.

A notebook is a list of cells (markdown, runnable setup code, and *task* cells the learner writes). Running a
cell re-executes every code cell above it, plus itself, in one fresh sandboxed Python process with a shared
namespace — so variables flow from cell to cell exactly as in Jupyter, but each run starts from a clean slate.

After a task cell runs, its hidden `check` code runs against that namespace; an AssertionError's message becomes
the feedback. Submitting runs everything and scores the passed tasks' points (stored like a project submission).

The checks run in a process of their own, which the cells' code can't reach (notebook_rpc.py). A notebook marked
`isolation: in-process` runs them in the cells' process instead (HARNESS below), as a fallback for checks that can't
work on copies and proxies of the cells' values.
"""

from __future__ import annotations

import json
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from . import notebook_rpc, strict_eq, unit_rpc
from .service import SAMPLE_DATA, SANDBOX, _cleanup, _new_tmp, _run, _sandbox_env, _separated, copy_tree, python_kit

TIMEOUT = 25            # seconds for the whole notebook run
MAX_OUTPUT = 6000       # characters of stdout / display per cell
MPL_CACHE = Path("/opt/mplconfig")   # matplotlib font cache built into the Docker image

# Runs inside the sandbox. Reads cells from cells.json; writes per-cell results to the results file.
HARNESS = r'''
import ast, base64, contextlib, io, json, sys, traceback, warnings
warnings.filterwarnings("ignore")
RESULTS = sys.argv[1]


def _seal(results, _nonce=sys.stdin.readline().strip()):
    # the one-time secret the server sent on stdin, read before any cell runs: results without it don't count
    with open(RESULTS, "w", encoding="utf-8") as fh:
        json.dump({"nonce": _nonce, "cells": results}, fh)


cells = json.load(open("cells.json", encoding="utf-8"))
try:
    import numpy as _np
    _np.set_printoptions(linewidth=100, threshold=200, edgeitems=4)
except Exception:
    pass
try:
    import pandas as _pd
    _pd.set_option("display.max_rows", 20)
    _pd.set_option("display.max_columns", 12)
    _pd.set_option("display.width", 110)
except Exception:
    pass
#STRICT_HELPER#
_sf_snapshot, _sf_same = _sf_make_same_kind()
_sf_snapshot()                  # numpy, pandas and the rest loaded so far are trusted; the cells' own classes are not
ns = {"__name__": "__main__"}
out = []
MAX = %(max)d

MAX_FIGS = 4

def _figures():
    """Like Jupyter's inline backend: render every open matplotlib figure as PNG, then close them."""
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    images = []
    try:
        for num in plt.get_fignums()[:MAX_FIGS]:
            fig = plt.figure(num)
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=90, bbox_inches="tight", facecolor="white")
            images.append(base64.b64encode(buf.getvalue()).decode("ascii"))
    except Exception:
        pass
    finally:
        try:
            plt.close("all")
        except Exception:
            pass
    return images

def _short_tb(exc, filename):
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == filename]
    where = f" (line {frames[-1].lineno})" if frames else ""
    return f"{type(exc).__name__}{where}: {exc}"

for i, cell in enumerate(cells):
    rec = {"id": cell.get("id"), "stdout": "", "display": None, "error": None, "check": None, "images": []}
    buf = io.StringIO()
    fname = f"<cell {i + 1}>"
    try:
        with contextlib.redirect_stdout(buf):
            tree = ast.parse(cell["code"] or "", filename=fname)
            last = None
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last = ast.Expression(tree.body.pop().value)
            exec(compile(tree, fname, "exec"), ns)
            if last is not None:
                value = eval(compile(last, fname, "eval"), ns)
                def _is_plot(v):
                    mod = type(v).__module__
                    return mod.startswith(("matplotlib", "seaborn")) or (
                        isinstance(v, (list, tuple)) and len(v) > 0 and all(type(x).__module__.startswith("matplotlib") for x in v))
                if value is not None and _is_plot(value):
                    value = None          # e.g. a bare `ax.set_title(...)` — the figure itself is shown below
                if value is not None:
                    is_np_scalar = type(value).__module__ == "numpy" and getattr(value, "shape", None) == ()
                    rec["display"] = (str(value) if is_np_scalar else repr(value))[:MAX]
    except BaseException as exc:
        rec["error"] = _short_tb(exc, fname)[:2000]
    rec["stdout"] = buf.getvalue()[-MAX:]
    if cell.get("check") is not None:
        if rec["error"]:
            rec["check"] = {"passed": False, "message": "Fix the error in this cell first."}
        else:
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    ns["_sf_same_kind"] = _sf_same          # strict == (strict_eq.py), set again before every check
                    exec(compile(cell["check"], "<check>", "exec"), ns)
                rec["check"] = {"passed": True, "message": None}
            except AssertionError as exc:
                rec["check"] = {"passed": False, "message": str(exc) or "Not quite — compare your result with the task."}
            except BaseException as exc:
                if "..." in (cell["code"] or ""):
                    msg = "This task isn't finished yet — replace the `...` placeholders with your code and run the cell."
                else:
                    msg = f"Your result couldn't be checked ({type(exc).__name__}: {exc})"[:500]
                rec["check"] = {"passed": False, "message": msg}
    with contextlib.redirect_stdout(io.StringIO()):
        rec["images"] = _figures()
    out.append(rec)

_seal(out)
'''


def _unseal(path: Path, nonce: str) -> list[dict[str, Any]]:
    """The harness's results, if they carry this run's secret (cell code can't fake them by writing the file)."""
    try:
        sealed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(sealed, dict) or sealed.get("nonce") != nonce or not isinstance(sealed.get("cells"), list):
        return []
    return sealed["cells"]


def _separate(tmp: Path, cells: list[dict[str, Any]], env: dict[str, str]) -> tuple[list[dict[str, Any]], bool, str]:
    """The cells in the sandbox, their checks in a checker process (notebook_rpc.py): (results, timed out, crash)."""
    (tmp / "cells.json").write_text(json.dumps([{"code": c["code"]} for c in cells]), encoding="utf-8")
    private = tmp / f".sf_check_{secrets.token_hex(8)}"
    private.mkdir()
    plan = [{"id": c.get("id"), "code": c["code"], "check": c.get("check")} for c in cells]
    try:
        _, sealed, tail = _separated(
            tmp, private, tmp, [sys.executable, "-I", str(tmp / ".sf_unit_{token}.py"), "serve", "{fd}", str(tmp), str(tmp)],
            [sys.executable, "-I", "{kit}/_sf_nb_check.py", "{out}", "{fd}", str(TIMEOUT), "{kit}/plan.json", str(MAX_OUTPUT)],
            TIMEOUT, env,
            {**python_kit(), "_sf_nb_check.py": Path(notebook_rpc.__file__).read_text(encoding="utf-8"),
             "plan.json": json.dumps(plan)},
            {".sf_unit_{token}.py": Path(unit_rpc.__file__).read_text(encoding="utf-8"),
             "_sf_nb.py": notebook_rpc.LEARNER % {"max": MAX_OUTPUT}})
    except subprocess.TimeoutExpired:
        return [], True, ""
    if sealed is None or not isinstance(sealed.get("cells"), list):
        return [], False, tail
    stopped = sealed.get("stopped")
    results = [r for r in sealed["cells"] if isinstance(r, dict)]
    return results, stopped == unit_rpc.TIMEOUT, tail if stopped == unit_rpc.EXITED else ""


def execute(cells: list[dict[str, Any]], sample_data: bool = False, isolation: str = "separate",
            files: dict[str, str] | None = None) -> dict[str, Any]:
    """Run cells [{id, code, check?}] in order in one sandboxed process (their checks in a process of their own
    unless `isolation` is "in-process"). Returns {cells: [...], timed_out, ms}.
    With sample_data, the Playground's CSVs are available as data/*.csv; `files` are a project's own (name → text)."""
    tmp = _new_tmp("nb_")
    try:
        if sample_data:
            copy_tree(SAMPLE_DATA, tmp / "data")
        for name, text in (files or {}).items():
            (tmp / name).parent.mkdir(parents=True, exist_ok=True)
            (tmp / name).write_text(text, encoding="utf-8")
        env = _sandbox_env(tmp)
        env["MPLBACKEND"] = "Agg"
        if MPL_CACHE.is_dir():            # in Docker: a private copy of the prebuilt cache (no slow font scan)
            shutil.copytree(MPL_CACHE, tmp / ".mplconfig")
            env["MPLCONFIGDIR"] = str(tmp / ".mplconfig")
        elif not SANDBOX:                 # local dev / CI without the image: reuse one cache between runs
            env["MPLCONFIGDIR"] = str(Path(tempfile.gettempdir()) / "skillforge-mplconfig")
        started = time.perf_counter()
        timed_out = False
        stderr = ""
        if isolation != "in-process" and any(c.get("check") is not None for c in cells):
            results, timed_out, stderr = _separate(tmp, cells, env)
        else:
            results_name = f".r_{secrets.token_hex(8)}.json"
            nonce = secrets.token_hex(16)
            (tmp / "cells.json").write_text(json.dumps(cells), encoding="utf-8")
            (tmp / "harness.py").write_text((HARNESS % {"max": MAX_OUTPUT}).replace("#STRICT_HELPER#", strict_eq.HELPER),
                                            encoding="utf-8")
            try:
                proc = _run([sys.executable, "-I", "harness.py", results_name], cwd=tmp, env=env, input=nonce + "\n",
                            timeout=TIMEOUT)
                stderr = proc.stderr
            except subprocess.TimeoutExpired:
                timed_out = True
            results = _unseal(tmp / results_name, nonce)
        ms = round((time.perf_counter() - started) * 1000)
        if len(results) < len(cells):          # crashed or timed out part-way: mark the rest
            reason = (f"⏱️ Stopped after {TIMEOUT} seconds (an infinite loop, or a very slow cell?)" if timed_out
                      else ("The notebook process crashed: " + stderr.strip().splitlines()[-1][:300]) if stderr.strip()
                      else "The notebook stopped before this cell ran.")
            for c in cells[len(results):]:
                results.append({"id": c.get("id"), "stdout": "", "display": None, "error": reason, "images": [],
                                "check": {"passed": False, "message": reason} if c.get("check") is not None else None})
        return {"cells": results, "timed_out": timed_out, "ms": ms}
    finally:
        _cleanup(tmp)


def _program(notebook: dict[str, Any], answers: dict[str, str], upto: str | None, with_checks: bool) -> list[dict[str, Any]]:
    """The code cells to run, in order: setup cells as written, task cells with the learner's code."""
    out = []
    for cell in notebook["cells"]:
        if cell["type"] == "markdown":
            continue
        if cell["type"] == "task":
            code = answers.get(cell["id"], cell.get("starter", ""))
            check = strict_eq.strict_asserts(cell["check"], "<check>") if with_checks and cell.get("check") else None
            out.append({"id": cell["id"], "code": code, "check": check if with_checks else None})
        else:
            out.append({"id": cell["id"], "code": cell["code"], "check": None})
        if upto is not None and cell["id"] == upto:
            break
    return out


def run_upto(notebook: dict[str, Any], answers: dict[str, str], upto: str | None) -> dict[str, Any]:
    """Interactive run (practice): every code cell up to `upto`, with task checks so the learner sees feedback."""
    return execute(_program(notebook, answers, upto, with_checks=True), isolation=notebook.get("isolation", "separate"),
                   files=notebook.get("files"))


def grade_notebook(project, answers: dict[str, str]) -> dict[str, Any]:
    """Run the whole notebook and score it like a project: each task's points if its check passes."""
    run = execute(_program(project.notebook, answers, None, with_checks=True),
                  isolation=project.notebook.get("isolation", "separate"), files=project.notebook.get("files"))
    by_id = {r["id"]: r for r in run["cells"]}
    results, score = [], 0
    for c in project.criteria:
        r = by_id.get(c["id"]) or {}
        ok = bool((r.get("check") or {}).get("passed"))
        msg = None if ok else ((r.get("check") or {}).get("message") or r.get("error") or "Not run")
        points = int(c["points"])
        score += points if ok else 0
        results.append({"id": c["id"], "title": c["title"], "category": "notebook", "points": points,
                        "earned": points if ok else 0, "passed": ok, "message": msg, "hint": None if ok else c.get("hint")})
    return {"score": score, "passed": score >= project.pass_mark, "pass_mark": project.pass_mark, "criteria": results,
            "import_error": None, "files": [], "cells": run["cells"]}
