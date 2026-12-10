"""quiz/test/exam attempts and project results can be marked as imported ("Import a data file")

Imported results still open the next lessons, but a certificate needs results earned on this server: the data file
is plain JSON, so anyone could write "passed" into it.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-10 12:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0026'
down_revision = '0025'
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ('quiz_attempts', 'project_submissions'):
        with op.batch_alter_table(table) as t:
            t.add_column(sa.Column('imported', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    for table in ('quiz_attempts', 'project_submissions'):
        with op.batch_alter_table(table) as t:
            t.drop_column('imported')
