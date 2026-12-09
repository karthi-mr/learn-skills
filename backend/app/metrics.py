"""Server metrics in Prometheus text format at GET /api/metrics, for Grafana, Prometheus or an uptime checker.

Readable by a signed-in admin, or by a scraper sending "Authorization: Bearer <METRICS_TOKEN>". The numbers are this
server process's own (the backend runs one process), counted since it started.

  skillforge_http_requests_total{method,route,status}   requests answered (route = the API path template)
  skillforge_http_request_duration_seconds{method,route} how long they took (histogram)
  skillforge_http_requests_in_progress                   requests being answered right now
  skillforge_http_unhandled_errors_total                 requests that crashed (the "error id" 500s)
  skillforge_threadpool_waiting / _busy / _size          sync handlers queued for / using the worker threads
  skillforge_sandbox_runs_total{kind,outcome}            learner-code runs (outcome: ok, nonzero exit, timeout, error)
  skillforge_sandbox_run_duration_seconds{kind}          how long they took (histogram)
  skillforge_sandbox_runs_in_progress                    runs going on right now
  skillforge_notebook_kernels / skillforge_live_apps     open notebook kernels / running learner web apps
  skillforge_explain_requests_total{outcome}             "Explain this error" calls to the Claude API
  skillforge_users                                       accounts
  skillforge_info{version}                               always 1
"""

from __future__ import annotations

import time
from contextlib import contextmanager

from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram, generate_latest
from prometheus_client.exposition import CONTENT_TYPE_LATEST

registry = CollectorRegistry(auto_describe=True)

HTTP_REQUESTS = Counter("skillforge_http_requests_total", "HTTP requests answered", ["method", "route", "status"],
                        registry=registry)
HTTP_DURATION = Histogram("skillforge_http_request_duration_seconds", "Time to answer an HTTP request", ["method", "route"],
                          buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60), registry=registry)
HTTP_IN_PROGRESS = Gauge("skillforge_http_requests_in_progress", "HTTP requests being answered", registry=registry)
HTTP_CRASHES = Counter("skillforge_http_unhandled_errors_total", "Requests that crashed with an unhandled error",
                       registry=registry)
THREADPOOL_WAITING = Gauge("skillforge_threadpool_waiting", "Sync handlers waiting for a worker thread", registry=registry)
THREADPOOL_BUSY = Gauge("skillforge_threadpool_busy", "Worker threads in use", registry=registry)
THREADPOOL_SIZE = Gauge("skillforge_threadpool_size", "Worker threads available", registry=registry)

SANDBOX_RUNS = Counter("skillforge_sandbox_runs_total", "Learner-code runs in the sandbox", ["kind", "outcome"],
                       registry=registry)
SANDBOX_DURATION = Histogram("skillforge_sandbox_run_duration_seconds", "Time a sandboxed run took", ["kind"],
                             buckets=(0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, 120), registry=registry)
SANDBOX_IN_PROGRESS = Gauge("skillforge_sandbox_runs_in_progress", "Sandboxed runs going on", registry=registry)
NOTEBOOK_KERNELS = Gauge("skillforge_notebook_kernels", "Open notebook kernels", registry=registry)
LIVE_APPS = Gauge("skillforge_live_apps", "Running learner web apps", registry=registry)

EXPLAIN = Counter("skillforge_explain_requests_total", '"Explain this error" calls to the Claude API', ["outcome"],
                  registry=registry)
USERS = Gauge("skillforge_users", "Accounts", registry=registry)
INFO = Gauge("skillforge_info", "Server version", ["version"], registry=registry)

KNOWN_KINDS = {"python", "python3", "node", "bash", "sh", "git", "npx", "tsc", "esbuild", "vitest", "pytest", "mypy", "psql"}


def sandbox_kind(cmd: list[str]) -> str:
    """A short, low-cardinality label for a sandboxed command: the program's name."""
    if not cmd:
        return "other"
    name = str(cmd[0]).rsplit("/", 1)[-1]
    if name.startswith("python"):
        return "python"
    return name if name in KNOWN_KINDS else "other"


@contextmanager
def sandbox_run(kind: str):
    """Times one sandboxed run; the caller sets ["outcome"] on the yielded dict (an exception = "timeout" or "error")."""
    result = {"outcome": "ok"}
    started = time.monotonic()
    SANDBOX_IN_PROGRESS.inc()
    try:
        yield result
    except Exception as e:
        result["outcome"] = "timeout" if type(e).__name__ == "TimeoutExpired" else "error"
        raise
    finally:
        SANDBOX_IN_PROGRESS.dec()
        SANDBOX_RUNS.labels(kind, result["outcome"]).inc()
        SANDBOX_DURATION.labels(kind).observe(time.monotonic() - started)


class MetricsMiddleware:
    """Counts and times every HTTP request under its route template (/api/topics/{slug}, not the real slug)."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        status_code = 500
        started = time.monotonic()
        HTTP_IN_PROGRESS.inc()

        async def send_and_note(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_and_note)
        finally:
            HTTP_IN_PROGRESS.dec()
            route = scope.get("route")
            path = getattr(route, "path", None) or ("/assets" if scope.get("path", "").startswith("/assets") else "unmatched")
            method = scope.get("method", "GET")
            HTTP_REQUESTS.labels(method, path, str(status_code)).inc()
            HTTP_DURATION.labels(method, path).observe(time.monotonic() - started)


def render(*, version: str, users: int, threadpool: tuple[int, int, int], kernels: int, live_apps: int) -> bytes:
    INFO.clear()
    INFO.labels(version).set(1)
    USERS.set(users)
    waiting, busy, size = threadpool
    THREADPOOL_WAITING.set(waiting)
    THREADPOOL_BUSY.set(busy)
    THREADPOOL_SIZE.set(size)
    NOTEBOOK_KERNELS.set(kernels)
    LIVE_APPS.set(live_apps)
    return generate_latest(registry)


__all__ = ["CONTENT_TYPE_LATEST", "EXPLAIN", "HTTP_CRASHES", "MetricsMiddleware", "render", "sandbox_kind", "sandbox_run"]
