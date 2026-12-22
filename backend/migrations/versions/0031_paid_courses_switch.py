"""the "Paid courses" switch: off after this update, so every course is free until an admin turns it on (v1.0.170)

Records when courses became free on this copy: people who enroll from then on keep those courses if prices are turned
on later (app/pricing.py set_paid_courses).

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-22 18:00:00
"""
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision = '0031'
down_revision = '0030'
branch_labels = None
depends_on = None

KEYS = ("paid_courses", "courses_free_since")
site_info = sa.table('site_info', sa.column('key', sa.String), sa.column('value', sa.String))


def upgrade() -> None:
    op.bulk_insert(site_info, [{"key": "paid_courses", "value": "off"},
                               {"key": "courses_free_since", "value": datetime.now(UTC).isoformat()}])


def downgrade() -> None:
    op.execute(site_info.delete().where(site_info.c.key.in_(KEYS)))
