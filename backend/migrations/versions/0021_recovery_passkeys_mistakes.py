"""two-step recovery codes, passkeys, quiz mistakes for the daily review

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-09 10:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0021'
down_revision = '0020'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('totp_recovery', sa.JSON(), nullable=True))
    op.create_table(
        'passkeys',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('credential_id', sa.String(512), nullable=False, unique=True),
        sa.Column('public_key', sa.LargeBinary(), nullable=False),
        sa.Column('sign_count', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('transports', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_passkeys_user_id', 'passkeys', ['user_id'])
    op.create_table(
        'webauthn_challenges',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('challenge', sa.String(128), nullable=False, unique=True),
        sa.Column('purpose', sa.String(16), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_webauthn_challenges_expires_at', 'webauthn_challenges', ['expires_at'])
    op.create_table(
        'quiz_mistakes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('topic_slug', sa.String(100), nullable=False),
        sa.Column('module_slug', sa.String(100), nullable=False),
        sa.Column('section_slug', sa.String(100), nullable=False),
        sa.Column('qindex', sa.Integer(), nullable=False),
        sa.Column('box', sa.Integer(), nullable=False),
        sa.Column('due', sa.Date(), nullable=False),
        sa.Column('misses', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'topic_slug', 'module_slug', 'section_slug', 'qindex', name='uq_quiz_mistake'),
    )
    op.create_index('ix_quiz_mistakes_user_id', 'quiz_mistakes', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_quiz_mistakes_user_id', table_name='quiz_mistakes')
    op.drop_table('quiz_mistakes')
    op.drop_index('ix_webauthn_challenges_expires_at', table_name='webauthn_challenges')
    op.drop_table('webauthn_challenges')
    op.drop_index('ix_passkeys_user_id', table_name='passkeys')
    op.drop_table('passkeys')
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('totp_recovery')
