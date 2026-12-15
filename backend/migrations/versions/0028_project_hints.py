"""project_hints: hints learners buy with XP for a failing project check (app/project_hints.py)

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-15 12:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0028'
down_revision = '0027'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'project_hints',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('topic_slug', sa.String(length=100), nullable=False),
        sa.Column('module_slug', sa.String(length=100), nullable=False),
        sa.Column('criterion_id', sa.String(length=100), nullable=False),
        sa.Column('level', sa.Integer(), nullable=False),
        sa.Column('xp_spent', sa.Integer(), nullable=False),
        sa.Column('source', sa.String(length=10), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'topic_slug', 'module_slug', 'criterion_id', 'level', name='uq_project_hint'),
    )
    op.create_index('ix_project_hints_user_id', 'project_hints', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_project_hints_user_id', table_name='project_hints')
    op.drop_table('project_hints')
