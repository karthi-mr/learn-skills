"""saved playground notebooks

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-28 21:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0008'
down_revision = '0007'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('playground_notebooks',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('cells', sa.JSON(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('playground_notebooks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_playground_notebooks_user_id'), ['user_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('playground_notebooks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_playground_notebooks_user_id'))
    op.drop_table('playground_notebooks')
