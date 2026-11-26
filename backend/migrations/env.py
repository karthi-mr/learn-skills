"""Alembic environment: runs against app settings' DATABASE_URL (or a connection passed in by app/migrate.py)."""
from alembic import context
from sqlalchemy import create_engine

from app import models  # noqa: F401  (register every table on Base.metadata)
from app.config import get_settings
from app.db import Base

target_metadata = Base.metadata


def _configure(connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
        render_as_batch=connection.dialect.name == "sqlite",   # SQLite can't ALTER most things in place
    )


def run_migrations_online() -> None:
    connection = context.config.attributes.get("connection")
    if connection is not None:                                 # called from app/migrate.py
        _configure(connection)
        with context.begin_transaction():
            context.run_migrations()
        return
    url = context.config.attributes.get("url") or get_settings().database_url
    with create_engine(url).connect() as conn:
        _configure(conn)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    context.configure(url=get_settings().database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    run_migrations_online()
