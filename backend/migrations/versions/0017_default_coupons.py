"""built-in coupons: FREE100 (100% off) and SAVE80 (80% off) on every course, switched on

They come with the database, so every install has them, a fresh one on another machine included. They're added once:
an admin can switch them off, edit or delete them under Admin → Coupons, and a later restart won't bring them back.
Percentage coupons take the same share off a course's rupee price or its XP cost. Each learner can use each code once.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-06 10:00:00
"""
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

revision = '0017'
down_revision = '0016'
branch_labels = None
depends_on = None

DEFAULT_COUPONS = [
    ('FREE100', 100, 'Built-in: 100% off any one course (price or XP) — one use per learner'),
    ('SAVE80', 80, 'Built-in: 80% off any one course (price or XP) — one use per learner'),
]

coupons = sa.table(
    'coupons',
    sa.column('code', sa.String), sa.column('percent_off', sa.Integer), sa.column('amount_off_paise', sa.Integer),
    sa.column('topic_slug', sa.String), sa.column('max_uses', sa.Integer), sa.column('valid_until', sa.DateTime),
    sa.column('active', sa.Boolean), sa.column('featured', sa.Boolean), sa.column('note', sa.String),
    sa.column('created_at', sa.DateTime),
)


def upgrade() -> None:
    conn = op.get_bind()
    for code, percent, note in DEFAULT_COUPONS:
        if conn.execute(sa.select(coupons.c.code).where(coupons.c.code == code)).first():
            continue                                    # an admin already made a coupon with this code: leave it
        conn.execute(coupons.insert().values(
            code=code, percent_off=percent, amount_off_paise=None, topic_slug=None, max_uses=None, valid_until=None,
            active=True, featured=False, note=note, created_at=datetime.now(UTC),
        ))


def downgrade() -> None:
    op.execute(coupons.delete().where(coupons.c.code.in_([c for c, _, _ in DEFAULT_COUPONS])))
