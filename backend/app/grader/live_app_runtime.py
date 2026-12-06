"""Runs inside the sandbox: a learner's web app, kept running so it can be opened in a browser tab.

    python -I .live_app.py <marker> <module> <app attr> <url prefix>

It imports the learner's module, finds the ASGI app (FastAPI / Starlette), runs its startup (lifespan) once, then
answers one HTTP request per line on stdin with Starlette's TestClient — no network socket, so the sandbox firewall
stays as it is. Replies go to stdout after <marker>, as JSON. Variables (an in-memory "database") live as long as the
process does, like a real server.

This file intentionally imports nothing from the platform package.
"""

from __future__ import annotations

import base64
import contextlib
import html
import importlib
import io
import json
import os
import sys
import traceback

MARK, MODULE, ATTR, PREFIX = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
MAX_BODY = 10_000_000
LOG_MAX = 20_000

_reply = sys.stdout
_requests_in = sys.stdin
sys.stdin = io.StringIO("")
log = io.StringIO()                 # the app's print() and logging output
sys.stdout = sys.stderr = log


def send(obj):
    _reply.write(MARK + json.dumps(obj) + "\n")
    _reply.flush()


def log_tail():
    text = log.getvalue()
    if len(text) > LOG_MAX * 2:              # keep memory flat for chatty apps
        log.seek(0)
        log.truncate()
        log.write(text[-LOG_MAX:])
        text = log.getvalue()
    return text[-LOG_MAX:]


def find_app(module):
    app = getattr(module, ATTR, None)
    if app is not None:
        return app
    for value in vars(module).values():           # `api = FastAPI()` works too
        if type(value).__name__ in ("FastAPI", "Starlette"):
            return value
    raise AttributeError(f"No FastAPI app found — create one in {MODULE.replace('.', '/')}.py, e.g. `app = FastAPI()`.")


def error_page(title, detail):
    body = (f"<!doctype html><meta charset=utf-8><title>{html.escape(title)}</title>"
            "<body style='font:15px system-ui;margin:2rem;max-width:960px'>"
            f"<h2 style='color:#b42318'>{html.escape(title)}</h2>"
            f"<pre style='background:#f6f6f6;padding:1rem;overflow:auto;font-size:13px'>{html.escape(detail)}</pre>"
            "<p style='color:#666'>Fix the code in the project editor, then press <b>Open app</b> again "
            "(or <b>Restart app</b>) and refresh this tab.</p>")
    return {"status": 500, "headers": [["content-type", "text/html; charset=utf-8"]],
            "body": base64.b64encode(body.encode()).decode()}


sys.path.insert(0, os.getcwd())
try:
    mod = importlib.import_module(MODULE)
    app = find_app(mod)
    from fastapi.testclient import TestClient

    client = TestClient(app, root_path=PREFIX, raise_server_exceptions=True, follow_redirects=False)
    client.__enter__()                       # runs the app's startup / lifespan, like `uvicorn main:app` does
except BaseException:                        # noqa: BLE001 — SystemExit etc. too
    lines = traceback.format_exc(limit=8).splitlines(True)
    send({"ready": True, "error": "".join(lines[-16:]), "log": log_tail()})
    sys.exit(0)

def list_routes():
    """[{path, methods}] — from the OpenAPI schema (it sees routes added with include_router at any depth), else
    from app.routes (a Starlette app)."""
    with contextlib.suppress(Exception):
        paths = app.openapi()["paths"]
        return [{"path": p, "methods": sorted(m.upper() for m in ops if m.upper() not in ("HEAD", "OPTIONS"))}
                for p, ops in paths.items()]
    out = []
    for r in getattr(app, "routes", []):
        path = getattr(r, "path", None)
        methods = sorted(m for m in (getattr(r, "methods", None) or []) if m not in ("HEAD", "OPTIONS"))
        if path and getattr(r, "include_in_schema", True):
            out.append({"path": path, "methods": methods})
    return out


routes = list_routes()
send({"ready": True, "error": None, "log": log_tail(), "routes": routes[:200],
      "docs": getattr(app, "docs_url", None), "redoc": getattr(app, "redoc_url", None)})

for line in _requests_in:
    try:
        req = json.loads(line)
    except ValueError:
        continue
    if req.get("op") == "log":
        send({"log": log_tail()})
        continue
    try:
        client.cookies.clear()               # the browser keeps the cookies, not this client
        resp = client.request(req["method"], req["url"], headers=req.get("headers") or [],
                              content=base64.b64decode(req.get("body") or ""))
        body = resp.content
        if len(body) > MAX_BODY:
            out = error_page("Response too large", f"Your app answered with {len(body):,} bytes; the limit here is {MAX_BODY:,}.")
        else:
            out = {"status": resp.status_code, "headers": [[k, v] for k, v in resp.headers.multi_items()],
                   "body": base64.b64encode(body).decode()}
    except BaseException as exc:             # noqa: BLE001 — an exception in a route: show it like a debug server
        if isinstance(exc, KeyboardInterrupt):
            raise
        traceback.print_exc()
        lines = traceback.format_exc(limit=10).splitlines(True)
        out = error_page("500 — your app raised an exception", "".join(lines[-24:]))
    out["log"] = log_tail()[-4000:]
    send(out)

with contextlib.suppress(BaseException):
    client.__exit__(None, None, None)
