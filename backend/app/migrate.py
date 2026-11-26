"""Database schema migrations (Alembic), run automatically when the server starts.

* New database → every migration runs, creating the schema.
* Database created before migrations existed (SkillForge ≤ 1.0.17, tables made by `create_all`) → the baseline
  migration (0001) creates only the tables it's missing, then newer migrations run as usual.
* Up-to-date database → nothing happens.

After changing app/models.py, add a migration:  cd backend && alembic revision --autogenerate -m "what changed"
(CI fails if the models and the migrations disagree — see tests/test_migrations.py).
"""

from __future__ import annotations

import logging

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection, Engine

from .config import BASE_DIR

log = logging.getLogger("skillforge.migrate")
BASELINE = "0001"
LOCK_ID = 726_311                     # Postgres advisory lock: one server migrates at a time


def alembic_config(connection: Connection | None = None) -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(BASE_DIR / "migrations"))
    if connection is not None:
        cfg.attributes["connection"] = connection
    return cfg


def head_revision() -> str:
    return ScriptDirectory.from_config(alembic_config()).get_current_head()


def run_migrations(engine: Engine) -> str:
    """Bring the database to the latest schema. Returns the revision it ends at."""
    with engine.begin() as conn:
        if conn.dialect.name == "postgresql":
            conn.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": LOCK_ID})
        cfg = alembic_config(conn)
        tables = set(inspect(conn).get_table_names())
        if "alembic_version" not in tables and "users" in tables:
            log.info("Existing database without migration history — adopting it (baseline %s)", BASELINE)
        before = MigrationContext.configure(conn).get_current_revision()
        command.upgrade(cfg, "head")
        after = MigrationContext.configure(conn).get_current_revision()
    if before != after:
        log.info("Database migrated %s → %s", before or "(empty)", after)
    return after
