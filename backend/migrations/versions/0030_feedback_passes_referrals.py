"""lesson feedback, all-access passes and referral codes (v1.0.168)

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-21 10:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0030'
down_revision = '0029'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'lesson_feedback',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('topic_slug', sa.String(length=100), nullable=False),
        sa.Column('module_slug', sa.String(length=100), nullable=False),
        sa.Column('section_slug', sa.String(length=100), nullable=False),
        sa.Column('helpful', sa.Boolean(), nullable=False),
        sa.Column('comment', sa.Text(), nullable=False, server_default=''),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('user_id', 'topic_slug', 'module_slug', 'section_slug', name='uq_lesson_feedback'),
    )
    op.create_index('ix_lesson_feedback_topic', 'lesson_feedback', ['topic_slug', 'module_slug', 'section_slug'])

    op.create_table(
        'pass_plans',
        sa.Column('slug', sa.String(length=16), primary_key=True),
        sa.Column('title', sa.String(length=60), nullable=False),
        sa.Column('days', sa.Integer(), nullable=False),
        sa.Column('price_paise', sa.Integer(), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    plans = sa.table('pass_plans', sa.column('slug', sa.String), sa.column('title', sa.String), sa.column('days', sa.Integer),
                     sa.column('price_paise', sa.Integer), sa.column('active', sa.Boolean))
    op.bulk_insert(plans, [
        {'slug': 'month', 'title': 'Monthly', 'days': 30, 'price_paise': 39_900, 'active': True},
        {'slug': 'year', 'title': 'Yearly', 'days': 365, 'price_paise': 2_99_900, 'active': True},
    ])

    op.add_column('payment_orders', sa.Column('kind', sa.String(length=16), nullable=False, server_default='course'))
    op.add_column('payment_orders', sa.Column('referral', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        'access_passes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('plan', sa.String(length=16), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('method', sa.String(length=16), nullable=False),
        sa.Column('amount_paise', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('order_id', sa.Integer(), sa.ForeignKey('payment_orders.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_access_passes_user_id', 'access_passes', ['user_id'])
    op.create_index('uq_access_passes_order', 'access_passes', ['order_id'], unique=True)

    with op.batch_alter_table('users') as batch:      # batch: SQLite can't add a foreign-key column in place
        batch.add_column(sa.Column('referral_code', sa.String(length=16), nullable=True))
        batch.add_column(sa.Column('referred_by_id', sa.Integer(), nullable=True))
        batch.create_foreign_key('fk_users_referred_by_id', 'users', ['referred_by_id'], ['id'], ondelete='SET NULL')
    op.create_index('ix_users_referral_code', 'users', ['referral_code'], unique=True)
    op.create_table(
        'referral_rewards',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('referrer_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('friend_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, unique=True),
        sa.Column('order_id', sa.Integer(), sa.ForeignKey('payment_orders.id', ondelete='SET NULL'), nullable=True),
        sa.Column('xp', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_referral_rewards_referrer_id', 'referral_rewards', ['referrer_id'])


def downgrade() -> None:
    op.drop_table('referral_rewards')
    op.drop_index('ix_users_referral_code', table_name='users')
    with op.batch_alter_table('users') as batch:      # dropping the column drops its foreign key too
        batch.drop_column('referred_by_id')
        batch.drop_column('referral_code')
    op.drop_table('access_passes')
    op.drop_column('payment_orders', 'referral')
    op.drop_column('payment_orders', 'kind')
    op.drop_table('pass_plans')
    op.drop_table('lesson_feedback')
