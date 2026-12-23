"""Live web apps — a learner's FastAPI project kept running so it can be opened in a browser tab, /docs included.

"Open app" on a project page starts the project's files in one sandboxed Python process (live_app_runtime.py) and
gives back a URL: /api/preview/app/<token>/. Every request to that URL is passed to the process over stdin/stdout
(no network socket in the sandbox), answered by the learner's app, and sent back to the browser. Variables, an
in-memory "database" or a SQLite file survive between requests, like a real server, until the app is restarted.

- The token is unguessable and always the same for a learner's project — an HMAC of (learner, project) with the
  server's secret, so it survives a server restart or redeploy too: a tab left open works again after "Run" /
  "Restart" (refresh it to see the new code), with no need to press "Open app" for a new one.
- One app per learner (opening another project's app stops the previous one) and a cap across all learners; apps
  close after some idle minutes and always within an hour.
- A request that takes too long kills the process; the next "Open app" starts it again.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import queue
import secrets
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

from ..config import get_settings
from . import service as _service
from .kernel import _kill_group
from .service import SubmissionError, _cleanup, _new_tmp, _sandbox_env, _sandboxed, _uid_for, uses_mongo, with_mongo

settings = get_settings()

RUNTIME = (Path(__file__).parent / "live_app_runtime.py").read_text(encoding="utf-8")
PREFIX = "/api/preview/app/"


class AppDead(Exception):
    pass


def module_name(entrypoint: str) -> str:
    """app/main.py → app.main"""
    return entrypoint[:-3].replace("/", ".") if entrypoint.endswith(".py") else entrypoint.replace("/", ".")


class LiveApp:
    def __init__(self, key: tuple[int, str], token: str, entrypoint: str, files: dict[str, str]) -> None:
        if _service.SANDBOX_BROKEN:
            raise SubmissionError("Code execution is disabled on this server: " + _service.SANDBOX_BROKEN)
        self.key, self.token = key, token
        self.prefix = PREFIX + token
        self.marker = "\x1e" + secrets.token_hex(12) + "\x1f"
        self.tmp = _new_tmp("app_")
        for rel, content in files.items():
            path = self.tmp / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        for d in [p for p in self.tmp.rglob("*") if p.is_dir()]:
            os.chmod(d, 0o777)                 # the app may write next to its code (a SQLite file, uploads…)
        (self.tmp / ".live_app.py").write_text(RUNTIME, encoding="utf-8")
        cmd = [sys.executable, "-I", ".live_app.py", self.marker, module_name(entrypoint), "app", self.prefix]
        self.proc = subprocess.Popen(
            _sandboxed(with_mongo(self.tmp, cmd) if uses_mongo(*files.values()) else cmd,
                       settings.live_app_lifetime_seconds, _uid_for(self.tmp)),
            cwd=self.tmp, env=_sandbox_env(self.tmp), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1, start_new_session=True,
        )
        self.replies: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self.lock = threading.Lock()           # one request at a time, like a single-worker server
        self.busy = False
        self.started = self.last_used = time.monotonic()
        self.info: dict[str, Any] = {}
        threading.Thread(target=self._read, daemon=True, name=f"live-app-{token[:6]}").start()

    def _read(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            i = line.find(self.marker)
            if i >= 0:
                try:
                    self.replies.put(json.loads(line[i + len(self.marker):]))
                except ValueError:
                    pass
        self.replies.put(None)

    @property
    def alive(self) -> bool:
        return self.proc.poll() is None

    def _wait(self, timeout: float) -> dict[str, Any]:
        try:
            reply = self.replies.get(timeout=timeout)
        except queue.Empty:
            self.close()
            raise AppDead("timeout") from None
        if reply is None:
            raise AppDead("exited")
        return reply

    def start(self, timeout: float = 40) -> dict[str, Any]:
        self.info = self._wait(timeout)
        return self.info

    def request(self, msg: dict[str, Any], timeout: float) -> dict[str, Any]:
        with self.lock:
            self.busy = True
            try:
                assert self.proc.stdin is not None
                try:
                    self.proc.stdin.write(json.dumps(msg) + "\n")
                    self.proc.stdin.flush()
                except (OSError, ValueError) as exc:
                    raise AppDead("exited") from exc
                return self._wait(timeout)
            finally:
                self.busy = False
                self.last_used = time.monotonic()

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


class LiveAppManager:
    def __init__(self) -> None:
        self.apps: dict[str, LiveApp] = {}              # token → app
        self.lock = threading.Lock()
        self._reaper: threading.Thread | None = None

    def _start_reaper(self) -> None:
        if self._reaper is None:
            self._reaper = threading.Thread(target=self._reap_loop, daemon=True, name="live-app-reaper")
            self._reaper.start()

    def _reap_loop(self) -> None:
        while True:
            time.sleep(30)
            self.reap()

    def reap(self, now: float | None = None) -> int:
        now = time.monotonic() if now is None else now
        with self.lock:
            stale = [t for t, a in self.apps.items() if not a.busy and (
                not a.alive or now - a.last_used > settings.live_app_idle_seconds)]
            gone = [self.apps.pop(t) for t in stale]
        for a in gone:
            a.close()
        return len(gone)

    @staticmethod
    def token_for(user_id: int, project: str) -> str:
        """(learner, "topic/module") → the app's URL token: the same every time, even after a server restart."""
        digest = hmac.new(f"live-app:{settings.jwt_secret}".encode(), f"{user_id}:{project}".encode(), hashlib.sha256).digest()
        return base64.urlsafe_b64encode(digest[:18]).decode()

    def start(self, user_id: int, project: str, entrypoint: str, files: dict[str, str]) -> dict[str, Any]:
        """(Re)start a learner's app with these files → {url, error, log, routes, docs}."""
        token = self.token_for(user_id, project)
        evict: list[LiveApp] = []
        with self.lock:
            evict += [self.apps.pop(t) for t, a in list(self.apps.items()) if a.key[0] == user_id]   # one per learner
            while len(self.apps) >= settings.live_apps_max:
                idle = sorted((a for a in self.apps.values() if not a.busy), key=lambda a: a.last_used)
                if not idle:
                    break
                evict.append(self.apps.pop(idle[0].token))
            full = len(self.apps) >= settings.live_apps_max
        for a in evict:
            a.close()
        if full:
            raise SubmissionError("Every app slot is busy right now — try again in a minute.")
        app = LiveApp((user_id, project), token, entrypoint, files)
        try:
            info = app.start()
        except AppDead:
            app.close()
            raise SubmissionError("Your app didn't start within 40 seconds — is there an infinite loop or a blocking call at import time?") from None
        if info.get("error"):
            app.close()
            return {"running": False, "url": None, "error": info["error"], "log": info.get("log", "")}
        with self.lock:
            self.apps[token] = app
        self._start_reaper()
        return {"running": True, "url": app.prefix + "/", "error": None, "log": info.get("log", ""),
                "routes": info.get("routes", []), "docs": info.get("docs"), "redoc": info.get("redoc"), "scalar": info.get("scalar")}

    def status(self, user_id: int, project: str) -> dict[str, Any]:
        token = self.token_for(user_id, project)
        with self.lock:
            app = self.apps.get(token)
        if not app or not app.alive:
            return {"running": False}
        log = ""
        try:
            log = app.request({"op": "log"}, 5).get("log", "")
        except AppDead:
            return {"running": False}
        return {"running": True, "url": app.prefix + "/", "log": log, "routes": app.info.get("routes", []),
                "docs": app.info.get("docs"), "redoc": app.info.get("redoc"), "scalar": app.info.get("scalar")}

    def stop(self, user_id: int, project: str) -> bool:
        token = self.token_for(user_id, project)
        with self.lock:
            app = self.apps.pop(token, None)
        if app:
            app.close()
        return app is not None

    def get(self, token: str) -> LiveApp | None:
        with self.lock:
            app = self.apps.get(token)
        return app if app and app.alive else None

    def forward(self, token: str, msg: dict[str, Any]) -> dict[str, Any] | None:
        """One HTTP request → the app's reply, or None when the app isn't running (any more)."""
        app = self.get(token)
        if app is None:
            return None
        try:
            return app.request(msg, settings.live_app_request_seconds)
        except AppDead as exc:
            with self.lock:
                self.apps.pop(token, None)
            app.close()
            if str(exc) == "timeout":
                return {"timeout": True}
            return None

    def shutdown_all(self) -> None:
        with self.lock:
            apps = list(self.apps.values())
            self.apps.clear()
        for a in apps:
            a.close()


apps = LiveAppManager()
