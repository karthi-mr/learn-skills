"""public_profiles: a learner's opt-in public page at /u/<handle> (v1.0.188)

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-28 12:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0033'
down_revision = '0032'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'public_profiles',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, unique=True),
        sa.Column('handle', sa.String(30), nullable=False),
        sa.Column('public', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('bio', sa.String(200), nullable=False, server_default=''),
        sa.Column('link', sa.String(200), nullable=False, server_default=''),
        sa.Column('show_badges', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('show_projects', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('tz_offset', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('hidden_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_public_profiles_handle', 'public_profiles', ['handle'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_public_profiles_handle', table_name='public_profiles')
    op.drop_table('public_profiles')
