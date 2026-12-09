"""Every request gets an id: it's in the X-Request-ID response header and in every log line written while the request
runs. A request that crashes is logged with its traceback under that id, the person sees "error id …" instead of a
bare 500, and the server's admins get an email alert (app/alerts.py)."""

from __future__ import annotations

import contextvars
import json
import logging
import re
import secrets
import traceback
from collections import deque
from datetime import UTC, datetime

request_id: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="")
recent_errors: deque[dict] = deque(maxlen=50)     # requests that crashed, newest last (Admin → Status)
log = logging.getLogger("skillforge.errors")
_VALID = re.compile(r"^[A-Za-z0-9-]{8,64}$")


class RequestIdFilter(logging.Filter):
    """Adds `rid` (" [req abc123]" while a request runs, else "") to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        rid = request_id.get()
        record.rid = f" [req {rid}]" if rid else ""
        return True


def setup_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s:%(name)s:%(message)s%(rid)s")
    for handler in logging.getLogger().handlers:
        if not any(isinstance(f, RequestIdFilter) for f in handler.filters):
            handler.addFilter(RequestIdFilter())


class RequestIdMiddleware:
    """Plain ASGI (works for streamed answers and WebSockets too)."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        incoming = dict(scope.get("headers") or []).get(b"x-request-id", b"").decode("latin-1")
        rid = incoming if _VALID.match(incoming) else secrets.token_hex(6)
        token = request_id.set(rid)
        started = False

        async def send_with_id(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                message = {**message, "headers": [*message.get("headers", []), (b"x-request-id", rid.encode())]}
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception as exc:
            from .metrics import HTTP_CRASHES
            HTTP_CRASHES.inc()
            log.error("unhandled error in %s %s\n%s", scope.get("method", "WS"), scope.get("path"), traceback.format_exc())
            recent_errors.append({"at": datetime.now(UTC).isoformat(), "error_id": rid, "method": scope.get("method", "WS"),
                                  "path": str(scope.get("path", ""))[:200], "error": type(exc).__name__})
            from .alerts import notify
            notify(f"error:{type(exc).__name__}:{scope.get('path', '')[:80]}",
                   f"{type(exc).__name__} in {scope.get('method', 'WS')} {scope.get('path')}",
                   f"A request crashed on the server.\n\nError id: {rid}\nRequest: {scope.get('method', 'WS')} {scope.get('path')}\n"
                   f"Error: {type(exc).__name__}: {str(exc)[:300]}\n\nThe full traceback is in the backend log — search for "
                   f"[req {rid}]:\n  docker compose logs backend | grep {rid}")
            if scope["type"] != "http" or started:
                raise
            body = json.dumps({"detail": f"Something went wrong on our side. If it keeps happening, mention error id {rid}.",
                               "error_id": rid}).encode()
            await send({"type": "http.response.start", "status": 500,
                        "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
                                    (b"x-request-id", rid.encode())]})
            await send({"type": "http.response.body", "body": body})
        finally:
            request_id.reset(token)
