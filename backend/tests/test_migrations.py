"""Alembic migrations: fresh databases, databases from before migrations, and models ↔ migrations drift.
Set MIGRATION_TEST_URL to an empty Postgres database to run these against Postgres too (CI does)."""
import os

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, inspect, text

import app.models  # noqa: F401  (register tables)
from app.db import Base
from app.migrate import BASELINE, alembic_config, head_revision, run_migrations


def _reset(engine):
    with engine.begin() as conn:
        if conn.dialect.name == "postgresql":
            conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
        else:
            Base.metadata.drop_all(conn)
            conn.execute(text("DROP TABLE IF EXISTS alembic_version"))


def _diff(engine):
    with engine.connect() as conn:
        return compare_metadata(MigrationContext.configure(conn, opts={"compare_type": True}), Base.metadata)


@pytest.fixture(params=["sqlite", "postgres"])
def engine(request, tmp_path):
    if request.param == "postgres":
        url = os.environ.get("MIGRATION_TEST_URL")
        if not url:
            pytest.skip("set MIGRATION_TEST_URL to an empty Postgres database")
    else:
        url = f"sqlite:///{tmp_path / 'm.db'}"
    eng = create_engine(url)
    _reset(eng)
    yield eng
    _reset(eng)
    eng.dispose()


def test_fresh_database_matches_the_models(engine):
    assert run_migrations(engine) == head_revision()
    assert _diff(engine) == [], "app/models.py changed without a migration: run `alembic revision --autogenerate`"
    assert run_migrations(engine) == head_revision()          # running again is a no-op


def test_fresh_database_has_the_built_in_coupons(engine):
    run_migrations(engine)
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT code, percent_off, active, topic_slug, max_uses FROM coupons ORDER BY code")).all()
    assert [tuple(r) for r in rows] == [("SAVE80", 80, True, None, None)]          # FREE100 retired in 0024


@pytest.mark.parametrize("used", [False, True])
def test_the_built_in_free100_is_retired_on_existing_copies(engine, used):
    with engine.begin() as conn:
        command.upgrade(alembic_config(conn), "0023")
        assert conn.execute(text("SELECT active FROM coupons WHERE code = 'FREE100'")).scalar() is not None
        if used:
            conn.execute(text("INSERT INTO users (id, email, name, password_hash, created_at) "
                              "VALUES (1, 'friend@example.com', 'Friend', 'x', CURRENT_TIMESTAMP)"))
            conn.execute(text("INSERT INTO coupon_redemptions (coupon_id, user_id, topic_slug, created_at) "
                              "SELECT id, 1, 'python', CURRENT_TIMESTAMP FROM coupons WHERE code = 'FREE100'"))
    assert run_migrations(engine) == head_revision()
    with engine.connect() as conn:
        free = conn.execute(text("SELECT active FROM coupons WHERE code = 'FREE100'")).all()
        assert free == ([(False,)] if used else [])
        assert conn.execute(text("SELECT count(*) FROM coupon_redemptions")).scalar() == (1 if used else 0)
        assert conn.execute(text("SELECT active FROM coupons WHERE code = 'SAVE80'")).scalar() in (True, 1)


def test_a_free100_an_admin_made_is_left_alone(engine):
    with engine.begin() as conn:
        command.upgrade(alembic_config(conn), "0023")
        conn.execute(text("UPDATE coupons SET note = 'My own' WHERE code = 'FREE100'"))
    run_migrations(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM coupons WHERE code = 'FREE100'")).scalar() == 1


def test_database_from_before_migrations_is_adopted(engine):
    # A v1.0.16-era database: the v1.0.17 schema minus the certificates table, and no alembic_version.
    with engine.begin() as conn:
        command.upgrade(alembic_config(conn), BASELINE)
        conn.execute(text("DROP TABLE certificates"))
        conn.execute(text("DROP TABLE alembic_version"))
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (id, email, name, password_hash, created_at) "
                          "VALUES (1, 'old@example.com', 'Old', 'x', CURRENT_TIMESTAMP)"))
    assert run_migrations(engine) == head_revision()
    names = set(inspect(engine).get_table_names())
    assert {"certificates", "alembic_version"} <= names
    with engine.connect() as conn:                             # existing data is kept; new columns get defaults
        assert conn.execute(text("SELECT email, weekly_goal FROM users")).one() == ("old@example.com", 3)
    assert _diff(engine) == []
