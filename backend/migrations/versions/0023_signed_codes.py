"""signed unlock codes: this copy's install ID, and a record of codes made here for other copies

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-09 18:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0023'
down_revision = '0022'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'site_info',
        sa.Column('key', sa.String(50), primary_key=True),
        sa.Column('value', sa.String(200), nullable=False),
    )
    op.create_table(
        'signed_codes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('code_id', sa.String(10), nullable=False, unique=True),
        sa.Column('topic_slug', sa.String(100), nullable=True),
        sa.Column('bound_kind', sa.String(10), nullable=False),
        sa.Column('bound_to', sa.String(255), nullable=False),
        sa.Column('last_day', sa.Date(), nullable=False),
        sa.Column('note', sa.String(200), nullable=False),
        sa.Column('created_by', sa.String(255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('signed_codes')
    op.drop_table('site_info')
