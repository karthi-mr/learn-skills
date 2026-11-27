"""flashcard spaced repetition

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-27 18:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('flashcard_reviews',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('card_id', sa.String(length=32), nullable=False),
    sa.Column('topic_slug', sa.String(length=100), nullable=False),
    sa.Column('box', sa.Integer(), nullable=False),
    sa.Column('due', sa.Date(), nullable=False),
    sa.Column('first_seen', sa.Date(), nullable=False),
    sa.Column('reviews', sa.Integer(), nullable=False),
    sa.Column('lapses', sa.Integer(), nullable=False),
    sa.Column('last_reviewed', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'card_id', name='uq_flashcard_review')
    )
    with op.batch_alter_table('flashcard_reviews', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_flashcard_reviews_user_id'), ['user_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('flashcard_reviews', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_flashcard_reviews_user_id'))
    op.drop_table('flashcard_reviews')
