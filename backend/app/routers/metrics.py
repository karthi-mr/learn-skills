"""GET /api/metrics — Prometheus text format (see app/metrics.py for what's in it).

A scraper sends "Authorization: Bearer <METRICS_TOKEN>"; without that token (or with none set) only a signed-in admin
can read it."""

from __future__ import annotations

import hmac
from typing import Annotated

import anyio.to_thread
from fastapi import APIRouter, Depends, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import metrics
from ..config import get_settings
from ..db import get_db
from ..grader.kernel import kernels as nb_kernels
from ..grader.live_apps import apps as live_apps
from ..models import User
from ..security import get_current_user, request_token, require_admin

router = APIRouter(prefix="/api", tags=["metrics"])
DB = Annotated[Session, Depends(get_db)]


def _token_ok(request: Request) -> bool:
    expected = get_settings().metrics_token
    header = request.headers.get("authorization", "")
    if not expected or not header.lower().startswith("bearer "):
        return False
    return hmac.compare_digest(header[7:].strip().encode(), expected.encode())


def _check_admin(request: Request, db: Session) -> None:
    header = request.headers.get("authorization", "")
    bearer = header[7:].strip() if header.lower().startswith("bearer ") else None
    user = get_current_user(request, request_token(request, bearer), db)
    require_admin(request, user)


def _users(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(User)) or 0


@router.get("/metrics", include_in_schema=False)
async def server_metrics(request: Request, db: DB) -> Response:
    if not _token_ok(request):
        await run_in_threadpool(_check_admin, request, db)
    users = await run_in_threadpool(_users, db)
    limiter = anyio.to_thread.current_default_thread_limiter()
    stats = limiter.statistics()
    body = metrics.render(
        version=request.app.version, users=users,
        threadpool=(stats.tasks_waiting, int(stats.borrowed_tokens), int(limiter.total_tokens)),
        kernels=len(nb_kernels.kernels), live_apps=len(live_apps.apps),
    )
    return Response(body, media_type=metrics.CONTENT_TYPE_LATEST, headers={"Cache-Control": "no-store"})



