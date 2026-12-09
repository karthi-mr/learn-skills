"""announcements: admin banners for everyone signed in

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-09 15:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0022'
down_revision = '0021'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'announcements',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('message', sa.String(300), nullable=False),
        sa.Column('tone', sa.String(10), nullable=False),
        sa.Column('link_url', sa.String(300), nullable=True),
        sa.Column('link_label', sa.String(60), nullable=True),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_by', sa.String(255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_announcements_ends_at', 'announcements', ['ends_at'])


def downgrade() -> None:
    op.drop_index('ix_announcements_ends_at', table_name='announcements')
    op.drop_table('announcements')
