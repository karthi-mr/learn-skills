"""known_devices on users (new sign-in emails) and rate_limit_hits (rate limits that survive restarts)

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-07 10:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0020'
down_revision = '0019'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('known_devices', sa.JSON(), nullable=True))
    op.create_table(
        'rate_limit_hits',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('key', sa.String(200), nullable=False),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_rate_limit_hits_key', 'rate_limit_hits', ['key'])
    op.create_index('ix_rate_limit_hits_at', 'rate_limit_hits', ['at'])


def downgrade() -> None:
    op.drop_index('ix_rate_limit_hits_at', table_name='rate_limit_hits')
    op.drop_index('ix_rate_limit_hits_key', table_name='rate_limit_hits')
    op.drop_table('rate_limit_hits')
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('known_devices')
