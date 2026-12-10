"""users record their sign-up consent: 18 or older, and the Terms and Privacy Policy accepted (DPDP Act)

consent_at is when they confirmed, consent_version which version of the policies (the date in routers/legal.py).
Accounts made before this stay empty.

Revision ID: 0027
Revises: 0026
Create Date: 2026-12-10 18:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0027'
down_revision = '0026'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users') as t:
        t.add_column(sa.Column('consent_at', sa.DateTime(timezone=True), nullable=True))
        t.add_column(sa.Column('consent_version', sa.String(length=20), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('users') as t:
        t.drop_column('consent_version')
        t.drop_column('consent_at')
