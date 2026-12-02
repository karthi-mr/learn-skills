"""playground notebooks keep their files

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-02 18:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0011'
down_revision = '0010'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('playground_notebooks', schema=None) as batch_op:
        batch_op.add_column(sa.Column('files', sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('playground_notebooks', schema=None) as batch_op:
        batch_op.drop_column('files')
