"""signed codes can be cancelled: when, and by whom

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-10 10:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0025'
down_revision = '0024'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('signed_codes') as t:
        t.add_column(sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True))
        t.add_column(sa.Column('cancelled_by', sa.String(255), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('signed_codes') as t:
        t.drop_column('cancelled_by')
        t.drop_column('cancelled_at')
