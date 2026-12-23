"""users.kept_activity: the times a learner studied in a course they then started over, so the streak survives (v1.0.178)

Revision ID: 0032
Revises: 0031
Create Date: 2026-12-23 18:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0032'
down_revision = '0031'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('kept_activity', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'kept_activity')
