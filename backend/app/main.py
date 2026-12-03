import logging
import secrets
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (register tables)
from .config import get_settings
from .content.loader import registry
from .db import engine, wait_for_db
from .grader.kernel import kernels as nb_kernels
from .grader.service import sandbox_self_check
from .migrate import run_migrations
from .models import User
from .routers import auth, learn, playground, projects, study
from .security import get_current_user

logging.basicConfig(level=logging.INFO)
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
        log.info("code sandbox: %s", sandbox_self_check())
    except Exception as exc:  # noqa: BLE001
        log.error("code sandbox FAILED — running learner code is disabled: %s", exc)
    wait_for_db()
    log.info("database schema at revision %s", run_migrations(engine))
    registry.load(settings.content_dir, settings.project_pass_mark)
    yield
    nb_kernels.shutdown_all()


app = FastAPI(
    title=f"{settings.app_name} API",
    version="1.0.104",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(learn.router)
app.include_router(projects.router)
app.include_router(playground.router)
app.include_router(study.router)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok", "topics": len(registry.topics)}


@app.post("/api/admin/reload-content", tags=["meta"])
def reload_content(user: Annotated[User, Depends(get_current_user)]):
    """Re-read topic YAML from disk (handy while authoring new topics)."""
    registry.load(settings.content_dir, settings.project_pass_mark)
    return {"topics": list(registry.topics)}
