"""shared playground links

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-28 18:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('shared_playgrounds',
    sa.Column('id', sa.String(length=16), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('kind', sa.String(length=20), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('payload', sa.JSON(), nullable=False),
    sa.Column('views', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('shared_playgrounds', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_shared_playgrounds_user_id'), ['user_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('shared_playgrounds', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_shared_playgrounds_user_id'))
    op.drop_table('shared_playgrounds')
