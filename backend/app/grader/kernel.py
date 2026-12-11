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

import contextlib
import json
import logging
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
from . import service as _service
from .notebook import MAX_OUTPUT, MPL_CACHE, TIMEOUT
from .service import SAMPLE_DATA, SANDBOX, SubmissionError, _cleanup, _new_tmp, _sandbox_env, _sandboxed, _uid_for, copy_tree

log = logging.getLogger("skillforge.kernel")
settings = get_settings()

# Runs inside the sandbox: one long-lived interpreter, one namespace (kernel_runtime.py — copied in as .kernel.py).
KERNEL = (Path(__file__).parent / "kernel_runtime.py").read_text(encoding="utf-8")
MAX_SYNC_BYTES = 1_500_000          # the notebook's files sent with a run


class KernelDead(Exception):
    pass


class KernelWaiting(Exception):
    """The kernel is paused in input(), waiting for the learner's answer."""


def _kill_group(pid: int, uid: int | None = None) -> None:
    """Kill a kernel and anything it started. The kernel runs as the sandbox user, so in Docker the kill is sent as
    that user too (the server itself can't signal it)."""
    try:
        if SANDBOX:
            subprocess.run(_sandboxed(["kill", "-9", "--", f"-{pid}"], 10, uid), capture_output=True, timeout=20)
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
        (self.tmp / ".kernel.py").write_text(KERNEL, encoding="utf-8")
        env = _sandbox_env(self.tmp)
        env.update({"MPLBACKEND": "Agg", "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"})
        if MPL_CACHE.is_dir():
            shutil.copytree(MPL_CACHE, self.tmp / ".mplconfig")
            env["MPLCONFIGDIR"] = str(self.tmp / ".mplconfig")
        # The kernel's own stderr (not the learner's: the kernel captures that) goes to a file, so a kernel that
        # dies before it is ready can say why in the server log.
        self.err_path = self.tmp / ".kernel.err"
        with open(self.err_path, "w", encoding="utf-8") as err:
            self.proc = subprocess.Popen(
                _sandboxed([sys.executable, "-I", ".kernel.py", self.marker, str(MAX_OUTPUT)], settings.notebook_kernel_lifetime_seconds,
                           _uid_for(self.tmp)),
                cwd=self.tmp, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=err,
                text=True, encoding="utf-8", bufsize=1, start_new_session=True,
            )
        self.replies: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self.lock = threading.Lock()          # one request at a time
        self.write_lock = threading.Lock()
        self.busy = False
        self.waiting: dict[str, Any] | None = None      # a run paused in input(): what's needed to finish it
        self.left = 0.0                                 # the run's time left when it paused (waiting doesn't count)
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
        try:
            ready = (self._wait(timeout) or {}).get("ready")
        except KernelDead:                    # it exited before saying it was ready
            ready = False
            with contextlib.suppress(subprocess.TimeoutExpired):
                self.proc.wait(timeout=2)
        if not ready:
            code = self.proc.poll()
            try:
                tail = self.err_path.read_text(encoding="utf-8", errors="replace")[-2000:].strip()
            except OSError:
                tail = ""
            log.warning("notebook kernel didn't start (%s): %s",
                        f"exit code {code}" if code is not None else f"no reply in {timeout:g}s", tail or "no error output")
            self.close()
            raise KernelDead()

    def request(self, msg: dict[str, Any], timeout: float) -> tuple[dict[str, Any], bool]:
        """Send one request and wait for its answer → (reply, timed_out). Past the time limit the run is interrupted;
        if even that gets no answer, the kernel is killed (KernelDead)."""
        if self.waiting is not None:
            raise KernelWaiting()
        while not self.replies.empty():         # an answer that arrived after an earlier interrupt
            if self.replies.get_nowait() is None:
                raise KernelDead()
        self.busy = True
        try:
            self.send(msg)
            return self._await(timeout)
        finally:
            self.busy = False
            self.last_used = time.monotonic()

    def answer(self, value: str, cancel: bool = False) -> tuple[dict[str, Any], bool]:
        """The learner's answer to input() → the run goes on: (its next reply, timed_out), like request()."""
        self.busy = True
        try:
            self.send({"op": "input", "value": value, "cancel": cancel})
            return self._await(self.left)
        finally:
            self.busy = False
            self.last_used = time.monotonic()

    def _await(self, timeout: float) -> tuple[dict[str, Any], bool]:
        t0 = time.monotonic()
        reply = self._wait(timeout)
        if reply is not None:
            if "input_request" in reply:
                self.left = max(1.0, timeout - (time.monotonic() - t0))
            return reply, False
        self.send({"op": "interrupt"})
        reply = self._wait(5)
        if reply is not None and "input_request" in reply:      # it asked for input just as time ran out
            self.send({"op": "input", "cancel": True})
            reply = self._wait(5)
        if reply is None:
            self.close()
            raise KernelDead()
        return reply, True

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
        _kill_group(self.proc.pid, _uid_for(self.tmp))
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

    def run(self, user_id: int, nb: str, kernel_id: str | None, setup: list[dict[str, Any]], cells: list[dict[str, Any]],
            files: list[dict[str, Any]] | None = None, dirs: list[str] | None = None, replay: bool = False) -> dict[str, Any]:
        """Run `cells` (after replaying `setup` on a new kernel, or when `replay`: one started empty for Tab help).
        No cells just starts the kernel. `files` / `dirs` — the notebook's files, when the
        browser sends them — are written into the kernel's folder first; the reply lists the folder back."""
        started = time.perf_counter()
        sync = {"files": files or [], "dirs": dirs or []} if files is not None else {}
        kn = self.get(user_id, nb)
        fresh = kn is None or (kernel_id is not None and kn.id != kernel_id)
        if fresh:
            kn = self._make(user_id, nb)
        assert kn is not None
        if not kn.lock.acquire(timeout=2):
            raise SubmissionError("This notebook is still running — wait for it to finish, or press Stop.")
        try:
            for _ in range(3):                  # a cell left waiting for input (the page was reloaded): cancel it
                if kn.waiting is None:
                    break
                kn.waiting = None
                reply, _timed_out = kn.answer("", cancel=True)
                if "input_request" in reply:
                    kn.waiting = {}
            if kn.waiting is not None:
                raise SubmissionError("A cell is still waiting for input — press Restart.")
            setup_errors = 0
            if (fresh or replay) and setup:
                reply, timed_out = kn.request({"op": "run", "cells": setup, "list": False, "stdin": False, **sync}, TIMEOUT)
                setup_errors = sum(1 for c in reply.get("cells", []) if c.get("error"))
                if timed_out:
                    return {"kernel_id": kn.id, "fresh": True, "setup_errors": setup_errors, "vars": reply.get("vars", []),
                            "ms": round((time.perf_counter() - started) * 1000),
                            "cells": [_not_run(c, f"⏱️ The cells above took more than {TIMEOUT} s to replay, so this one didn't run.") for c in cells]}
            reply, timed_out = kn.request({"op": "run", "cells": cells, **sync}, TIMEOUT)
            return self._finish(kn, reply, timed_out, {"cells": cells, "fresh": fresh, "setup_errors": setup_errors, "started": started})
        except KernelDead:
            self.shutdown(user_id, nb)
            return {"kernel_id": None, "fresh": fresh, "setup_errors": 0, "vars": [], "died": True,
                    "ms": round((time.perf_counter() - started) * 1000),
                    "cells": [_not_run(c, "💥 The kernel stopped (it ran out of time or memory, or crashed) — its variables are gone. Run again to start a new one.") for c in cells]}
        finally:
            kn.lock.release()


    def _finish(self, kn: Kernel, reply: dict[str, Any], timed_out: bool, ctx: dict[str, Any]) -> dict[str, Any]:
        """A run's reply → the answer for the browser. A cell paused in input() → the outputs so far and `waiting`
        (the prompt); the run then goes on with answer()."""
        fresh, setup_errors, started = ctx["fresh"], ctx["setup_errors"], ctx["started"]
        if "input_request" in reply:
            kn.waiting = ctx
            cur = reply.get("current") or {}
            req = reply["input_request"]
            return {"kernel_id": kn.id, "fresh": fresh, "setup_errors": setup_errors, "vars": [],
                    "ms": round((time.perf_counter() - started) * 1000),
                    "waiting": {"id": cur.get("id"), "prompt": req.get("prompt", ""), "password": bool(req.get("password"))},
                    "cells": [*reply.get("done", []), {"id": cur.get("id"), "count": cur.get("count"), "outputs": cur.get("outputs", []),
                                                       "stdout": "", "display": None, "images": [], "error": None, "pending": True}]}
        kn.waiting = None
        out = reply.get("cells", [])
        if timed_out:
            for c in out:
                if c.get("interrupted"):
                    c["error"] = f"⏱️ Stopped after {TIMEOUT} seconds (an infinite loop, or a very slow cell?) — your variables are kept."
                    for o in c.get("outputs", []):
                        if o.get("type") == "error":
                            o["traceback"] = c["error"]
        result = {"kernel_id": kn.id, "fresh": fresh, "setup_errors": setup_errors, "cells": out, "vars": reply.get("vars", []),
                  "ms": round((time.perf_counter() - started) * 1000)}
        for key in ("files", "dirs", "truncated", "file_problems"):
            if key in reply:
                result[key] = reply[key]
        return result

    def answer(self, user_id: int, nb: str, value: str, cancel: bool = False) -> dict[str, Any]:
        """The learner typed an answer to input() (or pressed Stop: cancel) → the run goes on, as run() answers."""
        kn = self.get(user_id, nb)
        if kn is None or kn.waiting is None:
            raise SubmissionError("Nothing is waiting for input — run the cell again.")
        if not kn.lock.acquire(timeout=2):
            raise SubmissionError("This notebook is busy — try again in a moment.")
        ctx = kn.waiting
        try:
            kn.waiting = None
            reply, timed_out = kn.answer(value, cancel)
            return self._finish(kn, reply, timed_out, ctx)
        except KernelDead:
            self.shutdown(user_id, nb)
            return {"kernel_id": None, "fresh": ctx["fresh"], "setup_errors": 0, "vars": [], "died": True,
                    "ms": round((time.perf_counter() - ctx["started"]) * 1000),
                    "cells": [_not_run(c, "💥 The kernel stopped while running — its variables are gone. Run again to start a new one.") for c in ctx["cells"]]}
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
        except KernelWaiting:
            return {"error": "A cell is waiting for input — answer it first."}
        except KernelDead:
            self.shutdown(user_id, nb)
            return {"error": "The kernel has stopped — run a cell to start it again."}
        finally:
            kn.lock.release()

    def ask(self, user_id: int, nb: str, msg: dict[str, Any], timeout: float = 5) -> dict[str, Any] | None:
        """A quick question for an idle kernel (Tab completion, Shift+Tab help) → its answer, or None when there's no
        kernel or it's busy running (the editor then just shows nothing)."""
        kn = self.get(user_id, nb)
        if kn is None or kn.busy or not kn.lock.acquire(timeout=0.3):
            return None
        try:
            reply, timed_out = kn.request(msg, timeout)
            return None if timed_out else reply
        except KernelWaiting:
            return None
        except KernelDead:
            self.shutdown(user_id, nb)
            return None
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
