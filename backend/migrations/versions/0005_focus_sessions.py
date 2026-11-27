"""pomodoro focus sessions

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-27 21:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('focus_sessions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('minutes', sa.Integer(), nullable=False),
    sa.Column('topic_slug', sa.String(length=100), nullable=True),
    sa.Column('module_slug', sa.String(length=100), nullable=True),
    sa.Column('section_slug', sa.String(length=100), nullable=True),
    sa.Column('label', sa.String(length=120), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('focus_sessions', schema=None) as batch_op:
        batch_op.create_index('ix_focus_user_started', ['user_id', 'started_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('focus_sessions', schema=None) as batch_op:
        batch_op.drop_index('ix_focus_user_started')
    op.drop_table('focus_sessions')
