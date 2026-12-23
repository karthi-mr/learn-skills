"""The server side of a project's HTTP checks: the learner's app runs in its own sandboxed process
(runner.py `serve`), and this module sends it one request at a time and judges the answers here, in the server.

Learner code never runs in this process, so it can't touch the checks, the expected answers or the report — the
most it can do is answer the requests, which is what is being graded. See runner.py for the learner side.
"""

from __future__ import annotations

import base64
import json
import queue
import secrets
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import httpx

from . import runner
from .runner import AppGone, StepTimeout

GRACE = 3.0          # seconds the server waits past an operation's own time limit before giving up on the app


class RemoteResponse:
    """Just enough of httpx.Response for runner._check / _serialise."""

    overhead = 0.0

    def __init__(self, status: int, headers: list[list[str]], body: bytes) -> None:
        self.status_code = status
        self.headers = httpx.Headers([(str(k), str(v)) for k, v in headers])
        self.content = body
        self.text = body.decode("utf-8", errors="replace")

    def json(self) -> Any:
        return json.loads(self.text)


class RemoteWebSocket:
    def __init__(self, client: RemoteClient, path: str, headers: dict | None) -> None:
        self.client, self.path, self.headers = client, path, headers

    def __enter__(self) -> RemoteWebSocket:
        self.client.call({"op": "ws_open", "path": self.path, "headers": self.headers})
        return self

    def __exit__(self, *exc: object) -> None:
        if not self.client.gone:
            try:
                self.client.call({"op": "ws_close"})
            except (AppGone, StepTimeout, RuntimeError):
                pass

    def send_text(self, value: str) -> None:
        self.client.call({"op": "ws_send_text", "value": value})

    def send_json(self, value: Any) -> None:
        self.client.call({"op": "ws_send_json", "value": value})

    def receive_text(self) -> str:
        return self.client.call({"op": "ws_receive_text"})["value"]

    def receive_json(self) -> Any:
        return self.client.call({"op": "ws_receive_json"})["value"]


class RemoteClient:
    """Drives the learner's app process. Every operation has a time limit the server enforces itself: an app that
    doesn't answer in time is killed, and the checks after it fail."""

    def __init__(self, proc: subprocess.Popen[str], marker: str, deadline: float) -> None:
        self.proc, self.marker, self.deadline = proc, marker, deadline
        self.replies: queue.Queue[dict | None] = queue.Queue()
        self.gone: str | None = None
        self._step_end = deadline
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            at = line.find(self.marker)
            if at < 0:
                continue                          # anything else the app printed straight to the real stdout
            try:
                self.replies.put(json.loads(line[at + len(self.marker):]))
            except ValueError:
                continue
        self.replies.put(None)

    def step_limit(self, seconds: float) -> None:
        self._step_end = min(time.monotonic() + seconds, self.deadline)

    def wait(self, seconds: float) -> dict:
        try:
            reply = self.replies.get(timeout=max(0.1, seconds))
        except queue.Empty:
            self.kill("Your app stopped answering (it was stopped after a request hung), so this check could not run.")
            raise StepTimeout("no reply") from None
        if reply is None:
            self.kill("Your app stopped (it crashed or exited), so this check could not run.")
            raise AppGone("your app stopped before it answered (did it crash or call sys.exit?)")
        return reply

    def call(self, op: dict) -> dict:
        if self.gone:
            raise AppGone(self.gone)
        limit = self._step_end - time.monotonic()
        if limit <= 0:
            raise StepTimeout("step time used up")
        try:
            assert self.proc.stdin is not None
            self.proc.stdin.write(json.dumps({**op, "timeout": limit}) + "\n")
            self.proc.stdin.flush()
        except (OSError, ValueError):
            self.kill("Your app stopped (it crashed or exited), so this check could not run.")
            raise AppGone("your app stopped before it answered (did it crash or call sys.exit?)") from None
        reply = self.wait(limit + GRACE)
        if reply.get("timeout"):
            raise StepTimeout("timed out")
        if "error" in reply:
            raise RuntimeError(reply["error"])
        return reply

    def request(self, method: str, path: str, **kwargs: Any) -> RemoteResponse:
        reply = self.call({"op": "request", "method": method, "path": path, "kwargs": kwargs})
        return RemoteResponse(int(reply["status"]), reply.get("headers") or [], base64.b64decode(reply.get("body") or ""))

    def websocket_connect(self, path: str, headers: dict | None = None) -> RemoteWebSocket:
        return RemoteWebSocket(self, path, headers)

    def kill(self, why: str) -> None:
        if not self.gone:
            self.gone = why
        try:
            self.proc.kill()
        except OSError:
            pass


def run(root: Path, module: str, checks: list[dict], tmp: Path, timeout: float) -> dict[str, Any]:
    """Start the learner's app (sandboxed, as the run's own user) and run `checks` against it from here."""
    from .kernel import _kill_group
    from .service import (
        MONGO_EXTRA_SECONDS,
        SANDBOX_BROKEN,
        SubmissionError,
        _sandbox_env,
        _sandboxed,
        _uid_for,
        project_uses_mongo,
        with_mongo,
    )

    if SANDBOX_BROKEN:
        raise SubmissionError("Code execution is disabled on this server: " + SANDBOX_BROKEN)
    mongo = project_uses_mongo(root)
    if mongo:
        timeout += MONGO_EXTRA_SECONDS
    script = tmp / ".sf_app.py"
    script.write_text(Path(runner.__file__).read_text(encoding="utf-8"), encoding="utf-8")
    marker = "\x1e" + secrets.token_hex(12) + "\x1f"
    uid = _uid_for(tmp)
    cmd = [sys.executable, "-I", str(script), "serve", marker, str(root), module, "app"]
    proc = subprocess.Popen(
        _sandboxed(with_mongo(tmp, cmd) if mongo else cmd, timeout + 5, uid),
        cwd=root, env=_sandbox_env(tmp), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, encoding="utf-8", errors="replace", bufsize=1, start_new_session=True,
    )
    started = time.monotonic()
    deadline = started + timeout
    client = RemoteClient(proc, marker, deadline)
    stderr: list[str] = []
    threading.Thread(target=lambda: stderr.append((proc.stderr.read() if proc.stderr else "")[-2000:]), daemon=True).start()
    try:
        try:
            first = client.wait(timeout)
        except (StepTimeout, AppGone):
            proc.wait(timeout=2) if proc.poll() is None else None
            if time.monotonic() - started >= timeout - 0.5:
                return {"import_error": f"Your app took longer than {timeout:.0f}s — is there an infinite loop or a blocking call?", "checks": {}}
            time.sleep(0.2)
            return {"import_error": "The grader could not run your app — it stopped while starting "
                                    "(does it call sys.exit / os._exit?).\n" + "".join(stderr)[-2000:], "checks": {}}
        if first.get("import_error"):
            return {"import_error": first["import_error"], "checks": {}, "stdout": ""}
        report = runner.run_checks({"checks": checks}, client, deadline)
        if not client.gone:
            try:
                client.step_limit(5)
                report["stdout"] = client.call({"op": "finish"}).get("stdout", "")
            except (AppGone, StepTimeout, RuntimeError):
                pass
        return report
    finally:
        client.kill("finished")
        _kill_group(proc.pid, uid)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass
