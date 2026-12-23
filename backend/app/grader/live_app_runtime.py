"""Runs inside the sandbox: a learner's web app, kept running so it can be opened in a browser tab.

    python -I .live_app.py <marker> <module> <app attr> <url prefix>

It imports the learner's module, finds the ASGI app (FastAPI / Starlette), runs its startup (lifespan) once, then
answers one HTTP request per line on stdin with Starlette's TestClient (a WSGI app — Flask, Django — with an httpx client
over WSGI) — no network socket, so the sandbox firewall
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
    for value in vars(module).values():           # `api = FastAPI()` / `application = Flask(__name__)` work too
        if type(value).__name__ in ("FastAPI", "Starlette", "Flask", "WSGIHandler"):
            return value
    raise AttributeError(f"No web app found — create one in {MODULE.replace('.', '/')}.py, e.g. `app = FastAPI()` "
                         "`app = Flask(__name__)` or `app = get_wsgi_application()` (Django).")


def is_django(app):
    return type(app).__name__ == "WSGIHandler" and type(app).__module__.startswith("django.")


def is_wsgi(app):
    """A WSGI app (Flask, Django): no ASGI TestClient, an httpx client over WSGI instead."""
    return is_django(app) or (hasattr(app, "wsgi_app") and callable(app))


def wsgi_client(app):
    """Serve a WSGI app under PREFIX (SCRIPT_NAME), so url_for() and redirects point at the app's own URL. An
    exception in a route propagates (PROPAGATE_EXCEPTIONS) and is shown as a traceback page, like Flask's debug
    server; the platform's error page replaces it."""
    import httpx

    if hasattr(app, "config") and app.config.get("PROPAGATE_EXCEPTIONS") is None:     # Flask's default is None
        app.config["PROPAGATE_EXCEPTIONS"] = True
    mount = PREFIX.rstrip("/")
    django = is_django(app)
    if django:
        app = with_static_files(app)

    def mounted(environ, start_response):
        # requests arrive with the full URL (/api/preview/app/<token>/…): the prefix is the mount point, like a
        # WSGI server's SCRIPT_NAME, and the app routes on the rest
        path = environ.get("PATH_INFO", "")
        if path == mount or path.startswith(mount + "/"):
            environ["SCRIPT_NAME"], environ["PATH_INFO"] = mount, path[len(mount):] or "/"
        if django:
            # like `runserver` on localhost: the site's own host isn't in the learner's ALLOWED_HOSTS, and the tab's
            # opaque origin ("Origin: null") would fail Django's CSRF origin check. The CSRF token is still checked.
            environ["HTTP_HOST"] = "localhost"
            environ.pop("HTTP_ORIGIN", None)
        return app(environ, start_response)

    transport = httpx.WSGITransport(app=mounted)
    return httpx.Client(transport=transport, base_url="http://testserver", follow_redirects=False)


def with_static_files(app):
    """Serve the apps' static files, as `runserver` does: when DEBUG is on and staticfiles is installed. Their address
    must be under PREFIX in the pages. Django would add it to a relative STATIC_URL by itself, but it reads the
    setting while the site is loading, before there's a request that brings the prefix."""
    from django.conf import settings

    static = settings.STATIC_URL
    if not settings.DEBUG or not static or "://" in static or static.startswith("//") \
            or "django.contrib.staticfiles" not in settings.INSTALLED_APPS:
        return app
    from django.contrib.staticfiles.handlers import StaticFilesHandler
    from django.contrib.staticfiles.storage import staticfiles_storage

    inside = "/" + static.lstrip("/")
    settings.STATIC_URL = PREFIX.rstrip("/") + inside
    staticfiles_storage._base_url = settings.STATIC_URL
    staticfiles_storage.__dict__.pop("base_url", None)            # a cached property

    class Handler(StaticFilesHandler):
        def _should_handle(self, path):
            return path.startswith(inside)                        # the path without the prefix (PATH_INFO)

    return Handler(app)


def django_routes():
    """[{path, methods}] from the URLconf, with include()s joined; the admin's many pages count as one."""
    from django.urls import URLResolver, get_resolver

    out = []

    def walk(patterns, prefix):
        for p in patterns:
            path = prefix + str(p.pattern).removeprefix("^").removesuffix("$").removesuffix("\\Z")
            if isinstance(p, URLResolver):
                if p.app_name == "admin":
                    out.append({"path": path, "methods": ["GET"]})
                else:
                    walk(p.url_patterns, path)
            else:
                out.append({"path": path, "methods": ["GET"]})

    walk(get_resolver().url_patterns, "/")
    return out


def error_page(title, detail):
    body = (f"<!doctype html><meta charset=utf-8><title>{html.escape(title)}</title>"
            "<body style='font:15px system-ui;margin:2rem;max-width:960px'>"
            f"<h2 style='color:#b42318'>{html.escape(title)}</h2>"
            f"<pre style='background:#f6f6f6;padding:1rem;overflow:auto;font-size:13px'>{html.escape(detail)}</pre>"
            "<p style='color:#666'>Fix the code in the editor, then press <b>Restart</b> there and refresh this "
            "tab.</p>")
    return {"status": 500, "headers": [["content-type", "text/html; charset=utf-8"]],
            "body": base64.b64encode(body.encode()).decode()}


sys.path.insert(0, os.getcwd())
try:
    mod = importlib.import_module(MODULE)
    app = find_app(mod)
    if is_wsgi(app):
        client = wsgi_client(app)
    else:
        from fastapi.testclient import TestClient

        client = TestClient(app, root_path=PREFIX, raise_server_exceptions=True, follow_redirects=False)
        client.__enter__()                   # runs the app's startup / lifespan, like `uvicorn main:app` does
except BaseException:                        # noqa: BLE001 — SystemExit etc. too
    lines = traceback.format_exc(limit=8).splitlines(True)
    send({"ready": True, "error": "".join(lines[-16:]), "log": log_tail()})
    sys.exit(0)

# The app's pages are sandboxed with an opaque origin (no allow-same-origin), where reading localStorage throws —
# Scalar reads it as it starts and would stop there. Give it storage that lasts as long as the tab.
MEMORY_STORAGE = """<script>(function () {
  function memory() {
    var d = new Map()
    return { get length() { return d.size }, key: function (i) { var k = Array.from(d.keys())[i]; return k === undefined ? null : k },
      getItem: function (k) { k = String(k); return d.has(k) ? d.get(k) : null },
      setItem: function (k, v) { d.set(String(k), String(v)) }, removeItem: function (k) { d.delete(String(k)) },
      clear: function () { d.clear() } }
  }
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    try { window[name] } catch (e) { try { Object.defineProperty(window, name, { value: memory(), configurable: true }) } catch (e2) {} }
  })
})()</script>
"""


def add_scalar():
    """Serve a Scalar API reference for a FastAPI app — at /scalar, or /_docs/scalar when the app has a /scalar of its
    own. It reads the spec under this app's URL prefix (scalar_fastapi's add_scalar_reference() would ask for
    /openapi.json at the site's root). Telemetry off, no request proxy ("Send" goes straight from the browser to the
    app) and none of scalar.com's services, so the learner's API spec never leaves the platform. → its path, or None (a Starlette app, openapi_url=None, the package missing)."""
    spec = getattr(app, "openapi_url", None)
    if type(app).__name__ != "FastAPI" or not spec:
        return None
    try:
        from scalar_fastapi import AgentScalarConfig, get_scalar_api_reference
    except ImportError:
        return None
    taken = {getattr(r, "path", None) for r in app.router.routes}
    path = "/scalar" if "/scalar" not in taken else "/_docs/scalar"
    if path in taken:
        return None
    page = get_scalar_api_reference(openapi_url=PREFIX.rstrip("/") + spec, title=f"{app.title} — API reference",
                                    telemetry=False, scalar_proxy_url="", hide_client_button=True,
                                    # no scalar.com services (Ask AI, Share, Generate SDK, Deploy): the spec stays here
                                    show_developer_tools="never", agent=AgentScalarConfig(disabled=True), integration=None)
    from fastapi.responses import HTMLResponse
    page = HTMLResponse(page.body.decode().replace("<script", MEMORY_STORAGE + "<script", 1))

    def scalar():
        return page

    app.add_api_route(path, scalar, methods=["GET"], include_in_schema=False)
    return path


def list_routes():
    """[{path, methods}] — from the OpenAPI schema (it sees routes added with include_router at any depth), else
    from app.routes (a Starlette app), from app.url_map (Flask), or from the URLconf (Django)."""
    if is_django(app):
        with contextlib.suppress(Exception):
            return django_routes()
        return []
    if is_wsgi(app):
        out = []
        with contextlib.suppress(Exception):
            for rule in app.url_map.iter_rules():
                if rule.endpoint == "static":
                    continue
                methods = sorted(m for m in (rule.methods or []) if m not in ("HEAD", "OPTIONS"))
                out.append({"path": str(rule.rule), "methods": methods})
        return out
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


scalar_path = None
with contextlib.suppress(Exception):
    scalar_path = add_scalar()
routes = list_routes()
send({"ready": True, "error": None, "log": log_tail(), "routes": routes[:200], "scalar": scalar_path,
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
