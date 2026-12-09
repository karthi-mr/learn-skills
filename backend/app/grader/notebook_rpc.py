"""Notebook checks in a process of their own: the cells run in the learner's process, the hidden checks where the
learner's code can't reach them (the same two processes as hidden unit tests, see unit_rpc.py).

* The **learner side** is `unit_rpc.py serve` with LEARNER (below) in the run folder as `_sf_nb.py`: it runs one cell
  at a time in one namespace, as Jupyter would, and renders the figures a cell leaves open.
* The **checker** (`python -I notebook_rpc.py …`, copied as `_sf_nb_check.py`) runs as a second sandbox user. It
  holds the checks (they never reach the learner's folder), asks for each cell to run, then runs that cell's check
  with the names it uses taken from the learner's namespace: numbers, strings, lists, dicts, numpy arrays and pandas
  objects as copies, everything else (a matplotlib Axes, the learner's functions) through a proxy. The checker counts
  the results and writes them, with the run's one-time secret, to its own folder.

A check works as it did in the learner's process, except that:
* it sees copies: assigning to a learner variable or changing a copied DataFrame doesn't reach the learner's
  namespace (nor the next cells), and the names a check assigns stay with the check;
* names the learner's code gave to built-ins (`sum = …`, `type = …`) keep their built-in meaning in the check;
* `type(x)` and `isinstance(x, cls)` in a check answer for a proxy with its class in the learner's process (an
  installed library's class is the checker's own copy, so `isinstance(t, matplotlib.text.Annotation)` works).

A notebook marked `isolation: in-process` runs its checks in the learner's process as before (notebook.HARNESS).

This file imports nothing from the platform package: it is copied into the run folder.
"""

from __future__ import annotations

# Runs in the learner's process as `_sf_nb.py` (imported by the checker through unit_rpc).
LEARNER = r'''
import ast, base64, contextlib, io, json, os, sys, traceback, warnings
warnings.filterwarnings("ignore")
_CELLS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cells.json"), encoding="utf-8"))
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
ns = {"__name__": "__main__"}
MAX = %(max)d
MAX_FIGS = 4


def _short_tb(exc, filename):
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == filename]
    where = f" (line {frames[-1].lineno})" if frames else ""
    return f"{type(exc).__name__}{where}: {exc}"


def _is_plot(v):
    mod = type(v).__module__
    return mod.startswith(("matplotlib", "seaborn")) or (
        isinstance(v, (list, tuple)) and len(v) > 0 and all(type(x).__module__.startswith("matplotlib") for x in v))


def run(i):
    """Run cell i in the notebook's namespace: its output, the value of its last line, its error."""
    cell = _CELLS[i]
    rec = {"stdout": "", "display": None, "error": None}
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
                if value is not None and _is_plot(value):
                    value = None          # e.g. a bare `ax.set_title(...)` — the figure itself is shown below
                if value is not None:
                    is_np_scalar = type(value).__module__ == "numpy" and getattr(value, "shape", None) == ()
                    rec["display"] = (str(value) if is_np_scalar else repr(value))[:MAX]
    except BaseException as exc:
        rec["error"] = _short_tb(exc, fname)[:2000]
    rec["stdout"] = buf.getvalue()[-MAX:]
    return rec


def values(names):
    """The notebook's variables with these names (those it has)."""
    return {n: ns[n] for n in names if type(n) is str and n in ns}


def figures():
    """Like Jupyter's inline backend: render every open matplotlib figure as PNG, then close them."""
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    images = []
    with contextlib.redirect_stdout(io.StringIO()):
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
'''

MAX_IMAGE = 4 << 20


def _names(code) -> set[str]:
    """Every name the check's code (and the functions and comprehensions in it) may look up."""
    import types

    out = set(code.co_names)
    for const in code.co_consts:
        if isinstance(const, types.CodeType):
            out |= _names(const)
    return out


def _text(value, limit: int) -> str | None:
    return value[:limit] if isinstance(value, str) else None


def check(argv: list[str]) -> None:
    import builtins
    import contextlib
    import io
    import json
    import os
    import socket
    import sys
    import threading
    import time

    nonce = sys.stdin.readline().strip()
    out_path, fd, limit, plan_path, max_output = argv
    here = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, here)
    import _sf_strict_eq  # noqa: E402 - copied next to this file
    import _sf_unit_rpc as rpc  # noqa: E402

    for name in ("numpy", "pandas"):                     # what checks use: loaded (and trusted) before anything else
        try:
            __import__(name)
        except ImportError:
            pass
    namespace: dict = {}
    exec(_sf_strict_eq.HELPER, namespace)
    snapshot, same_kind = namespace["_sf_make_same_kind"](untrusted=(rpc.Proxy, rpc.BoundMethod))
    snapshot()
    with open(plan_path, encoding="utf-8") as fh:
        plan = json.load(fh)
    os.unlink(plan_path)                                  # the checks are in memory now: off the disk
    cap = int(max_output)

    def class_of(obj):
        """The class of the learner's object: an installed library's class is this process's own copy."""
        cls = peer.request("getattr", (obj, "__class__"))
        return cls if issubclass(builtins.type(cls), builtins.type) else None

    def type_of(*args):
        if len(args) == 1 and builtins.isinstance(args[0], rpc.Proxy):
            cls = class_of(args[0])
            return builtins.type(args[0]) if cls is None else cls
        return builtins.type(*args)

    def isinstance_of(obj, classes):
        if builtins.isinstance(obj, rpc.Proxy) and not builtins.isinstance(classes, rpc.Proxy) and not (
                builtins.isinstance(classes, tuple) and any(builtins.isinstance(c, rpc.Proxy) for c in classes)):
            if builtins.isinstance(obj, classes):
                return True
            cls = class_of(obj)
            return cls is not None and builtins.issubclass(cls, classes)
        return builtins.isinstance(obj, classes)

    peer = rpc.Peer(socket.socket(fileno=int(fd)), "t", guard=True, deadline=time.monotonic() + float(limit))
    peer.library_classes = True
    threading.Thread(target=peer.run_reader, daemon=True, name="sf-reader").start()
    results: list[dict] = []
    stopped = None

    def run_check(cell: dict) -> dict:
        code = compile(cell["check"], "<check>", "exec")
        wanted = sorted(n for n in _names(code) if not n.startswith("__") and not n.startswith("_sf_")
                        and not hasattr(builtins, n))
        try:
            found = nb.values(wanted) if wanted else {}
            scope = {"__builtins__": builtins, "__name__": "__main__"}
            if isinstance(found, dict):
                scope.update({k: v for k, v in found.items() if isinstance(k, str)})
            scope["_sf_same_kind"] = same_kind            # strict == (strict_eq.py)
            scope["type"] = type_of
            scope["isinstance"] = isinstance_of
            with contextlib.redirect_stdout(io.StringIO()):
                exec(code, scope)
            return {"passed": True, "message": None}
        except rpc.LearnerStopped:
            raise
        except AssertionError as exc:
            return {"passed": False, "message": str(exc) or "Not quite — compare your result with the task."}
        except BaseException as exc:  # noqa: BLE001 - the check couldn't run on this result
            if "..." in (cell.get("code") or ""):
                return {"passed": False, "message": "This task isn't finished yet — replace the `...` placeholders "
                                                    "with your code and run the cell."}
            return {"passed": False, "message": f"Your result couldn't be checked ({type(exc).__name__}: {exc})"[:500]}

    try:
        nb, _ = peer.request("import", ("_sf_nb",))
        for i, cell in enumerate(plan):
            try:
                got = nb.run(i)
            except rpc.LearnerStopped:
                raise
            except Exception as exc:  # noqa: BLE001 - the notebook's own machinery broken by the cells above
                got = {"error": f"{type(exc).__name__}: {exc}"}
            got = got if isinstance(got, dict) else {}
            rec = {"id": cell.get("id"), "stdout": _text(got.get("stdout"), cap) or "", "display": _text(got.get("display"), cap),
                   "error": _text(got.get("error"), 2000), "check": None, "images": []}
            if cell.get("check") is not None:
                rec["check"] = ({"passed": False, "message": "Fix the error in this cell first."} if rec["error"]
                                else run_check(cell))
            try:
                images = nb.figures()
            except rpc.LearnerStopped:
                raise
            except Exception:  # noqa: BLE001
                images = []
            if isinstance(images, list):
                rec["images"] = [im for im in images[:4] if isinstance(im, str) and len(im) < MAX_IMAGE]
            results.append(rec)
    except rpc.LearnerStopped as exc:
        stopped = exc.reason
    peer.stop("finished")
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump({"nonce": nonce, "cells": results, "stopped": stopped}, fh)
    sys.stdout.flush()
    os._exit(0)


if __name__ == "__main__":
    import sys

    check(sys.argv[1:])
