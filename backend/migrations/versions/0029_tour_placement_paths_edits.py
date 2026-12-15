"""tour, weekly email, placement tests, path certificates and lesson edits (v1.0.166)

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-15 20:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0029'
down_revision = '0028'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('tour_seen_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('weekly_email', sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column('users', sa.Column('weekly_email_at', sa.DateTime(timezone=True), nullable=True))
    # people who already use the app know their way around: the tour is for new accounts (anyone can replay it)
    op.execute(sa.text("UPDATE users SET tour_seen_at = CURRENT_TIMESTAMP"))
    op.create_table(
        'placement_tests',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('topic_slug', sa.String(length=100), nullable=False),
        sa.Column('score', sa.Integer(), nullable=False),
        sa.Column('total', sa.Integer(), nullable=False),
        sa.Column('placed', sa.JSON(), nullable=False),
        sa.Column('details', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'topic_slug', name='uq_placement_test'),
    )
    op.create_index('ix_placement_tests_user_id', 'placement_tests', ['user_id'])
    op.create_table(
        'module_placements',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('topic_slug', sa.String(length=100), nullable=False),
        sa.Column('module_slug', sa.String(length=100), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'topic_slug', 'module_slug', name='uq_module_placement'),
    )
    op.create_index('ix_module_placements_user_id', 'module_placements', ['user_id'])
    op.create_table(
        'path_certificates',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('code', sa.String(length=32), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('path_id', sa.String(length=40), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('details', sa.JSON(), nullable=False),
        sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'path_id', name='uq_path_certificate'),
    )
    op.create_index('ix_path_certificates_code', 'path_certificates', ['code'], unique=True)
    op.create_index('ix_path_certificates_user_id', 'path_certificates', ['user_id'])
    op.create_table(
        'lesson_overrides',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('topic_slug', sa.String(length=100), nullable=False),
        sa.Column('module_slug', sa.String(length=100), nullable=False),
        sa.Column('section_slug', sa.String(length=100), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('updated_by', sa.String(length=255), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('topic_slug', 'module_slug', 'section_slug', name='uq_lesson_override'),
    )


def downgrade() -> None:
    op.drop_table('lesson_overrides')
    op.drop_index('ix_path_certificates_user_id', table_name='path_certificates')
    op.drop_index('ix_path_certificates_code', table_name='path_certificates')
    op.drop_table('path_certificates')
    op.drop_index('ix_module_placements_user_id', table_name='module_placements')
    op.drop_table('module_placements')
    op.drop_index('ix_placement_tests_user_id', table_name='placement_tests')
    op.drop_table('placement_tests')
    op.drop_column('users', 'weekly_email_at')
    op.drop_column('users', 'weekly_email')
    op.drop_column('users', 'tour_seen_at')
