import logging
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import alerts, custom_courses, lesson_edits, models, system_status, updates, weekly_email  # noqa: F401  (register tables)
from .backup_restore import MaintenanceMiddleware
from .config import get_settings
from .content.loader import registry
from .db import SessionLocal, engine, wait_for_db
from .grader.kernel import kernels as nb_kernels
from .grader.live_apps import PREFIX as LIVE_APP_PREFIX
from .grader.live_apps import apps as live_apps
from .grader.service import sandbox_self_check
from .metrics import MetricsMiddleware
from .migrate import run_migrations
from .ratelimit import limiter
from .request_ids import RequestIdMiddleware, setup_logging
from .routers import (
    admin,
    announcements,
    auth,
    catalog,
    learn,
    legal,
    media,
    metrics,
    passkeys,
    playground,
    profiles,
    projects,
    shop,
    study,
)
from .security import prune_sessions

setup_logging()
log = logging.getLogger("skillforge")
settings = get_settings()

# Secrets that appear in this project's own files — anyone can read them, so never sign logins with them.
PUBLIC_DEFAULT_SECRETS = {
    "change-me-in-production-please-use-a-long-random-string",
    "please-change-this-secret-in-your-env-file-0123456789",
    "change-me-to-a-long-random-secret",
    "generate-one-with-openssl-rand-hex-32",
}


def _ensure_safe_jwt_secret() -> None:
    if settings.jwt_secret in PUBLIC_DEFAULT_SECRETS or len(settings.jwt_secret) < 32:
        settings.jwt_secret = secrets.token_hex(32)
        log.warning(
            "JWT_SECRET is missing, too short or a public default — using a random secret for this run. "
            "Everyone will have to log in again after each restart. Set JWT_SECRET (e.g. `openssl rand -hex 32`)."
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    _ensure_safe_jwt_secret()
    try:
        check = sandbox_self_check()
        log.info("code sandbox: %s", check)
        system_status.sandbox.update(ok=True, detail=str(check))
    except Exception as exc:  # noqa: BLE001
        log.error("code sandbox FAILED — running learner code is disabled: %s", exc)
        system_status.sandbox.update(ok=False, detail=str(exc)[:500])
        alerts.notify("sandbox", "The code sandbox failed — running learner code is disabled",
                      f"At start-up the code sandbox didn't pass its self-check, so the server refuses to run learner code "
                      f"(playground, notebooks, project grading).\n\nReason: {exc}\n\nSee the backend log: docker compose logs backend")
    wait_for_db()
    log.info("database schema at revision %s", run_migrations(engine))
    registry.load(settings.content_dir, settings.project_pass_mark)
    with SessionLocal() as db:
        log.info("courses built in the app: %d published", custom_courses.refresh(db))
        log.info("built-in lessons edited in the app: %d", lesson_edits.apply(db))
        log.info("expired logins forgotten: %d", prune_sessions(db))
    if settings.rate_limits_in_database:
        limiter.use_database(engine)
        log.info("rate limits: kept in the database (%d old entries removed)", limiter.prune())
    updates.start()                    # is a newer version out? (GitHub tags, twice a day; UPDATE_CHECK=false: off)
    weekly_email.start()               # Monday progress emails (needs SMTP; WEEKLY_EMAIL=false: off)
    yield
    nb_kernels.shutdown_all()
    live_apps.shutdown_all()


app = FastAPI(
    title=f"{settings.app_name} API",
    version="1.0.191",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.api_docs else None,
    redoc_url="/api/redoc" if settings.api_docs else None,
    openapi_url="/api/openapi.json" if settings.api_docs else None,
)


class PlatformCORS(CORSMiddleware):
    """The site's CORS rules — except on learners' running apps (/api/preview/app/…), which answer their own
    preflights: their pages are sandboxed (origin "null"), so the API reference's (Scalar, Swagger UI) requests are cross-origin."""

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith(LIVE_APP_PREFIX):
            return await self.app(scope, receive, send)
        return await super().__call__(scope, receive, send)


app.add_middleware(MaintenanceMiddleware, engine=engine)   # 503 while a backup is being restored (Admin → Status)
app.add_middleware(RequestIdMiddleware)
app.add_middleware(MetricsMiddleware)       # outside RequestIdMiddleware, so crashed requests count as 500s
app.add_middleware(
    PlatformCORS,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    """FastAPI's usual 422 reply, minus the `input` it echoes back — which could be a password."""
    errors = [{k: v for k, v in e.items() if k not in ("input", "ctx", "url")} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})


app.include_router(auth.router)
app.include_router(passkeys.router)
app.include_router(media.router)
app.include_router(catalog.router)
app.include_router(legal.router)
app.include_router(learn.router)
app.include_router(profiles.router)
app.include_router(projects.router)
app.include_router(playground.router)
app.include_router(study.router)
app.include_router(admin.router)
app.include_router(announcements.router)
app.include_router(shop.router)
app.include_router(metrics.router)


@app.get("/api/restore-status", tags=["meta"])
def restore_status():
    """Is the site being restored from a backup right now? (open to everyone: the site is closed while it runs)"""
    from .backup_restore import cached_status
    st = cached_status()
    return {"state": st["state"]}


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok", "topics": len(registry.topics)}




@app.get("/api/email/weekly-off", tags=["meta"], include_in_schema=False)
def weekly_email_off(token: str = ""):
    """The one-click "stop these emails" link at the bottom of the weekly progress email (no sign-in needed)."""
    from fastapi.responses import HTMLResponse

    from .db import SessionLocal
    from .models import User
    from .weekly_email import read_unsubscribe
    user_id = read_unsubscribe(token)
    done = False
    if user_id is not None:
        with SessionLocal() as db:
            user = db.get(User, user_id)
            if user is not None:
                user.weekly_email = False
                db.commit()
                done = True
    msg = ("You won't get the weekly progress email any more. Turn it back on any time in Account → Emails."
           if done else "This link doesn't work any more. You can turn the weekly email off in Account → Emails.")
    url = settings.public_url.rstrip("/")
    return HTMLResponse(
        "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
        "<title>SkillForge emails</title><body style=\"font-family:system-ui,sans-serif;max-width:520px;margin:12vh auto;"
        "padding:0 20px;line-height:1.5;color:#1d2140\"><h1 style=\"font-size:22px\">⚡ SkillForge</h1>"
        f"<p>{msg}</p><p><a href=\"{url}/account#emails\">Open Account → Emails</a></p></body>",
        status_code=200 if done else 400)
