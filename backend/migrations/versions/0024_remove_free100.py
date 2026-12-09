"""remove the built-in FREE100 coupon (100% off any course)

Migration 0017 gave every new database a built-in FREE100 coupon, so every copy made from the image had it — anyone
with an account could open any one course for free. This takes it away on every copy when it updates:
  - never used: deleted;
  - already used: switched off and marked, so the record of who used it stays (courses it opened stay open).
Only the built-in one is touched (its note starts with "Built-in:"): a FREE100 an admin made themselves is left alone.
SAVE80 (80% off) stays.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-09 20:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0024'
down_revision = '0023'
branch_labels = None
depends_on = None

coupons = sa.table('coupons', sa.column('id', sa.Integer), sa.column('code', sa.String), sa.column('active', sa.Boolean),
                   sa.column('note', sa.String))
redemptions = sa.table('coupon_redemptions', sa.column('coupon_id', sa.Integer))


def upgrade() -> None:
    conn = op.get_bind()
    row = conn.execute(sa.select(coupons.c.id).where(coupons.c.code == 'FREE100',
                                                     coupons.c.note.like('Built-in:%'))).first()
    if row is None:
        return
    used = conn.execute(sa.select(redemptions.c.coupon_id).where(redemptions.c.coupon_id == row.id).limit(1)).first()
    if used:
        conn.execute(coupons.update().where(coupons.c.id == row.id).values(
            active=False, note='Built-in FREE100, retired in v1.0.135 (switched off; kept because it was used)'))
    else:
        conn.execute(coupons.delete().where(coupons.c.id == row.id))


def downgrade() -> None:
    pass        # not brought back
