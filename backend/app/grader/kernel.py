"""Live Python kernels for the notebook playground — variables stay in memory between runs, like Jupyter.

Each open notebook (user + notebook key) gets one sandboxed Python process that reads JSON requests on stdin and
answers on stdout. Running a cell only executes that cell; "Restart" throws the process away. A run that goes past
the time limit is interrupted (KeyboardInterrupt, the variables survive); if the code ignores that, the process is
killed and the notebook gets a fresh kernel on its next run.

Kernels are closed after a few idle minutes, and there is a cap on how many run at once (each one keeps numpy,
pandas and matplotlib in memory): when it's reached, the least recently used idle kernel is closed. When a kernel
has gone away, the browser sends the cells above as `setup` and they're replayed quietly first, so a run never
fails just because the server restarted or the kernel was closed.
"""

from __future__ import annotations

import json
import os
import queue
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

from ..config import get_settings
from .notebook import MAX_OUTPUT, MPL_CACHE, TIMEOUT
from . import service as _service
from .service import SAMPLE_DATA, SANDBOX, SubmissionError, _cleanup, _new_tmp, _sandbox_env, _sandboxed, copy_tree

settings = get_settings()

# Runs inside the sandbox: one long-lived interpreter, one namespace.
KERNEL = r'''
import ast, base64, contextlib, io, json, os, sys, threading, traceback, types, warnings, _thread, queue
warnings.filterwarnings("ignore")
MARK = sys.argv[1]
MAX = %(max)d
# answers go to a private copy of stdout; the real fds 1 and 2 point at /dev/null so that output from
# subprocesses can't get mixed into the protocol
_reply = os.fdopen(os.dup(1), "w", encoding="utf-8")
_null = os.open(os.devnull, os.O_WRONLY)
os.dup2(_null, 1); os.dup2(_null, 2)
sys.stdout = io.StringIO(); sys.stderr = io.StringIO()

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
requests = queue.Queue()
state = {"busy": False}
execution = [0]

def _reader():
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except Exception:
            continue
        if msg.get("op") == "interrupt":
            if state["busy"]:
                _thread.interrupt_main()
        else:
            requests.put(msg)
    requests.put(None)

threading.Thread(target=_reader, daemon=True).start()

def _send(obj):
    _reply.write(MARK + json.dumps(obj) + "\n")
    _reply.flush()

def _figures():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    images = []
    try:
        for num in plt.get_fignums()[:4]:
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
    if isinstance(exc, KeyboardInterrupt):
        return "KeyboardInterrupt: the run was stopped"
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == filename]
    where = f" (line {frames[-1].lineno})" if frames else ""
    return f"{type(exc).__name__}{where}: {exc}"

def _is_plot(v):
    mod = type(v).__module__
    return mod.startswith(("matplotlib", "seaborn")) or (
        isinstance(v, (list, tuple)) and len(v) > 0 and all(type(x).__module__.startswith("matplotlib") for x in v))

def _run_cell(cell):
    execution[0] += 1
    rec = {"id": cell.get("id"), "stdout": "", "display": None, "error": None, "images": [], "count": execution[0]}
    buf = io.StringIO()
    fname = f"<cell {execution[0]}>"
    t0 = __import__("time").perf_counter()
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            tree = ast.parse(cell.get("code") or "", filename=fname)
            last = None
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                last = ast.Expression(tree.body.pop().value)
            state["busy"] = True
            try:
                exec(compile(tree, fname, "exec"), ns)
                value = eval(compile(last, fname, "eval"), ns) if last is not None else None
            finally:
                state["busy"] = False
            if value is not None and _is_plot(value):
                value = None
            if value is not None:
                is_np_scalar = type(value).__module__ == "numpy" and getattr(value, "shape", None) == ()
                rec["display"] = (str(value) if is_np_scalar else repr(value))[:MAX]
                ns["_"] = value
    except BaseException as exc:
        state["busy"] = False
        rec["error"] = _short_tb(exc, fname)[:2000]
        rec["interrupted"] = isinstance(exc, KeyboardInterrupt)
    rec["ms"] = round((__import__("time").perf_counter() - t0) * 1000)
    rec["stdout"] = buf.getvalue()[-MAX:]
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        rec["images"] = _figures()
    return rec

HIDDEN = {"In", "Out", "exit", "quit", "get_ipython"}

def _summary(v):
    t = type(v)
    kind = t.__name__
    mod = t.__module__
    size = ""
    try:
        if mod.startswith("pandas") and kind == "DataFrame":
            size = f"{v.shape[0]:,} × {v.shape[1]}"
        elif mod.startswith("pandas") and kind == "Series":
            size = f"{len(v):,} · {v.dtype}"
        elif mod.startswith("numpy") and hasattr(v, "shape") and getattr(v, "shape", ()) != ():
            size = " × ".join(str(n) for n in v.shape) + f" · {v.dtype}"
        elif isinstance(v, (list, tuple, dict, set, frozenset, str, bytes)):
            size = f"{len(v):,}"
    except Exception:
        pass
    if isinstance(v, types.FunctionType):
        kind = "function"
        value = f"{v.__name__}(…)"
    elif isinstance(v, type):
        kind = "class"
        value = v.__name__
    else:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                value = repr(v) if not (mod.startswith("pandas") and kind == "DataFrame") else ", ".join(map(str, list(v.columns)[:8]))
        except Exception as exc:
            value = f"<repr failed: {type(exc).__name__}>"
    value = " ".join(value.split())
    return {"type": kind, "size": size, "value": value[:120]}

def _vars():
    out = []
    for name, v in list(ns.items()):
        if name.startswith("_") or name in HIDDEN or isinstance(v, types.ModuleType):
            continue
        out.append({"name": name, **_summary(v)})
        if len(out) >= 200:
            break
    return out

def _inspect(name):
    if name not in ns:
        return {"error": f"There's no variable called {name} any more — run the notebook again."}
    v = ns[name]
    s = _summary(v)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            mod, kind = type(v).__module__, type(v).__name__
            if mod.startswith("pandas") and kind == "DataFrame":
                dtypes = "\n".join(f"  {c}: {t}" for c, t in list(v.dtypes.astype(str).items())[:40])
                text = v.head(15).to_string() + f"\n\n{v.shape[0]:,} rows × {v.shape[1]} columns\n\nColumns:\n{dtypes}"
            elif mod.startswith("pandas") and kind == "Series":
                text = v.head(20).to_string() + f"\n\nlength {len(v):,} · dtype {v.dtype}"
            else:
                text = repr(v)
    except Exception as exc:
        text = f"Couldn't show it: {type(exc).__name__}: {exc}"
    return {"name": name, **s, "text": text[:8000]}

_send({"ready": True})
while True:
    msg = requests.get()
    if msg is None:
        break
    try:
        op = msg.get("op")
        if op == "run":
            results = []
            stop = False
            for cell in msg.get("cells", []):
                if stop:
                    results.append({"id": cell.get("id"), "stdout": "", "display": None, "images": [], "skipped": True,
                                    "error": "Not run — a cell above was stopped."})
                    continue
                rec = _run_cell(cell)
                results.append(rec)
                if rec.get("interrupted"):
                    stop = True
            _send({"cells": results, "vars": _vars()})
        elif op == "vars":
            _send({"vars": _vars()})
        elif op == "inspect":
            _send(_inspect(str(msg.get("name", ""))))
        else:
            _send({"error": "unknown request"})
    except KeyboardInterrupt:
        _send({"error": "interrupted"})
'''


class KernelDead(Exception):
    pass


def _kill_group(pid: int) -> None:
    """Kill a kernel and anything it started. The kernel runs as the sandbox user, so in Docker the kill is sent as
    that user too (the server itself can't signal it)."""
    try:
        if SANDBOX:
            subprocess.run(_sandboxed(["kill", "-9", "--", f"-{pid}"], 10), capture_output=True, timeout=20)
        else:
            os.killpg(pid, signal.SIGKILL)
    except (OSError, subprocess.SubprocessError):
        pass


class Kernel:
    def __init__(self, key: tuple[int, str]) -> None:
        if _service.SANDBOX_BROKEN:        # read live: the start-up self-check sets it after this module is imported
            raise SubmissionError("Code execution is disabled on this server: " + _service.SANDBOX_BROKEN)
        self.key = key
        self.id = secrets.token_hex(8)
        self.marker = "\x1e" + secrets.token_hex(12) + "\x1f"
        self.tmp = _new_tmp("kn_")
        copy_tree(SAMPLE_DATA, self.tmp / "data")
        (self.tmp / "kernel.py").write_text(KERNEL % {"max": MAX_OUTPUT}, encoding="utf-8")
        env = _sandbox_env(self.tmp)
        env.update({"MPLBACKEND": "Agg", "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"})
        if MPL_CACHE.is_dir():
            shutil.copytree(MPL_CACHE, self.tmp / ".mplconfig")
            env["MPLCONFIGDIR"] = str(self.tmp / ".mplconfig")
        self.proc = subprocess.Popen(
            _sandboxed([sys.executable, "-I", "kernel.py", self.marker], settings.notebook_kernel_lifetime_seconds),
            cwd=self.tmp, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, encoding="utf-8", bufsize=1, start_new_session=True,
        )
        self.replies: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self.lock = threading.Lock()          # one request at a time
        self.write_lock = threading.Lock()
        self.busy = False
        self.started = self.last_used = time.monotonic()
        threading.Thread(target=self._read, daemon=True, name=f"kernel-{self.id}").start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            i = line.find(self.marker)
            if i < 0:
                continue
            try:
                self.replies.put(json.loads(line[i + len(self.marker):]))
            except ValueError:
                pass
        self.replies.put(None)

    @property
    def alive(self) -> bool:
        return self.proc.poll() is None

    def send(self, msg: dict[str, Any]) -> None:
        with self.write_lock:
            try:
                assert self.proc.stdin is not None
                self.proc.stdin.write(json.dumps(msg) + "\n")
                self.proc.stdin.flush()
            except (OSError, ValueError) as exc:
                raise KernelDead() from exc

    def _wait(self, timeout: float) -> dict[str, Any] | None:
        try:
            reply = self.replies.get(timeout=timeout)
        except queue.Empty:
            return None
        if reply is None:
            raise KernelDead()
        return reply

    def start(self, timeout: float = 30) -> None:
        if not (self._wait(timeout) or {}).get("ready"):
            self.close()
            raise KernelDead()

    def request(self, msg: dict[str, Any], timeout: float) -> tuple[dict[str, Any], bool]:
        """Send one request and wait for its answer → (reply, timed_out). Past the time limit the run is interrupted;
        if even that gets no answer, the kernel is killed (KernelDead)."""
        while not self.replies.empty():         # an answer that arrived after an earlier interrupt
            if self.replies.get_nowait() is None:
                raise KernelDead()
        self.busy = True
        try:
            self.send(msg)
            reply = self._wait(timeout)
            if reply is not None:
                return reply, False
            self.send({"op": "interrupt"})
            reply = self._wait(5)
            if reply is None:
                self.close()
                raise KernelDead()
            return reply, True
        finally:
            self.busy = False
            self.last_used = time.monotonic()

    def interrupt(self) -> None:
        if self.busy:
            try:
                self.send({"op": "interrupt"})
            except KernelDead:
                pass

    def close(self) -> None:
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
        except OSError:
            pass
        try:
            self.proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            pass
        _kill_group(self.proc.pid)
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass
        _cleanup(self.tmp)


class KernelManager:
    def __init__(self) -> None:
        self.kernels: dict[tuple[int, str], Kernel] = {}
        self.lock = threading.Lock()
        self._reaper: threading.Thread | None = None

    def _start_reaper(self) -> None:
        if self._reaper is None:
            self._reaper = threading.Thread(target=self._reap_loop, daemon=True, name="kernel-reaper")
            self._reaper.start()

    def _reap_loop(self) -> None:
        while True:
            time.sleep(30)
            self.reap()

    def reap(self, now: float | None = None) -> int:
        now = time.monotonic() if now is None else now
        with self.lock:
            stale = [k for k, kn in self.kernels.items() if not kn.busy and (
                not kn.alive or now - kn.last_used > settings.notebook_kernel_idle_seconds)]
            gone = [self.kernels.pop(k) for k in stale]
        for kn in gone:
            kn.close()
        return len(gone)

    def get(self, user_id: int, nb: str) -> Kernel | None:
        with self.lock:
            kn = self.kernels.get((user_id, nb))
        return kn if kn and kn.alive else None

    def _make(self, user_id: int, nb: str) -> Kernel:
        key = (user_id, nb)
        evict: list[Kernel] = []
        with self.lock:
            old = self.kernels.pop(key, None)
            if old:
                evict.append(old)
            mine = sorted((kn for k, kn in self.kernels.items() if k[0] == user_id), key=lambda kn: kn.last_used)
            while len(mine) >= 2:                     # two notebooks open at once per learner is plenty
                kn = mine.pop(0)
                evict.append(self.kernels.pop(kn.key))
            while len(self.kernels) >= settings.notebook_kernels_max:
                idle = sorted((kn for kn in self.kernels.values() if not kn.busy), key=lambda kn: kn.last_used)
                if not idle:
                    break
                evict.append(self.kernels.pop(idle[0].key))
            full = len(self.kernels) >= settings.notebook_kernels_max
        for kn in evict:
            kn.close()
        if full:
            raise SubmissionError("Every notebook kernel is busy right now — try again in a few seconds.")
        kn = Kernel(key)
        try:
            kn.start()
        except KernelDead:
            raise SubmissionError("The notebook kernel didn't start — try again.") from None
        with self.lock:
            self.kernels[key] = kn
        self._start_reaper()
        return kn

    def run(self, user_id: int, nb: str, kernel_id: str | None, setup: list[dict[str, Any]], cells: list[dict[str, Any]]) -> dict[str, Any]:
        started = time.perf_counter()
        kn = self.get(user_id, nb)
        fresh = kn is None or (kernel_id is not None and kn.id != kernel_id)
        if fresh:
            kn = self._make(user_id, nb)
        assert kn is not None
        if not kn.lock.acquire(timeout=2):
            raise SubmissionError("This notebook is still running — wait for it to finish, or press Stop.")
        try:
            setup_errors = 0
            if fresh and setup:
                reply, timed_out = kn.request({"op": "run", "cells": setup}, TIMEOUT)
                setup_errors = sum(1 for c in reply.get("cells", []) if c.get("error"))
                if timed_out:
                    return {"kernel_id": kn.id, "fresh": True, "setup_errors": setup_errors, "vars": reply.get("vars", []),
                            "ms": round((time.perf_counter() - started) * 1000),
                            "cells": [_not_run(c, f"⏱️ The cells above took more than {TIMEOUT} s to replay, so this one didn't run.") for c in cells]}
            reply, timed_out = kn.request({"op": "run", "cells": cells}, TIMEOUT)
            out = reply.get("cells", [])
            if timed_out:
                for c in out:
                    if c.get("interrupted"):
                        c["error"] = f"⏱️ Stopped after {TIMEOUT} seconds (an infinite loop, or a very slow cell?) — your variables are kept."
            return {"kernel_id": kn.id, "fresh": fresh, "setup_errors": setup_errors, "cells": out, "vars": reply.get("vars", []),
                    "ms": round((time.perf_counter() - started) * 1000)}
        except KernelDead:
            self.shutdown(user_id, nb)
            return {"kernel_id": None, "fresh": fresh, "setup_errors": 0, "vars": [], "died": True,
                    "ms": round((time.perf_counter() - started) * 1000),
                    "cells": [_not_run(c, "💥 The kernel stopped (it ran out of time or memory, or crashed) — its variables are gone. Run again to start a new one.") for c in cells]}
        finally:
            kn.lock.release()

    def interrupt(self, user_id: int, nb: str) -> bool:
        kn = self.get(user_id, nb)
        if kn is None or not kn.busy:
            return False
        kn.interrupt()
        return True

    def inspect(self, user_id: int, nb: str, name: str) -> dict[str, Any]:
        kn = self.get(user_id, nb)
        if kn is None:
            return {"error": "The kernel has stopped — run a cell to start it again."}
        if not kn.lock.acquire(timeout=1):
            return {"error": "The notebook is busy running — try again when it's done."}
        try:
            reply, _ = kn.request({"op": "inspect", "name": name}, 10)
            return reply
        except KernelDead:
            self.shutdown(user_id, nb)
            return {"error": "The kernel has stopped — run a cell to start it again."}
        finally:
            kn.lock.release()

    def status(self, user_id: int, nb: str) -> dict[str, Any]:
        kn = self.get(user_id, nb)
        return {"kernel_id": kn.id if kn else None, "busy": bool(kn and kn.busy)}

    def shutdown(self, user_id: int, nb: str | None = None) -> int:
        with self.lock:
            keys = [k for k in self.kernels if k[0] == user_id and (nb is None or k[1] == nb)]
            gone = [self.kernels.pop(k) for k in keys]
        for kn in gone:
            if kn.busy:
                kn.interrupt()
            kn.close()
        return len(gone)

    def shutdown_all(self) -> None:
        with self.lock:
            gone = list(self.kernels.values())
            self.kernels.clear()
        for kn in gone:
            kn.close()


def _not_run(cell: dict[str, Any], why: str) -> dict[str, Any]:
    return {"id": cell.get("id"), "stdout": "", "display": None, "images": [], "error": why, "skipped": True}


kernels = KernelManager()
