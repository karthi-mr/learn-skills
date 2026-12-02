"""saved playground snippets

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-02 10:30:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0010'
down_revision = '0009'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('playground_snippets',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('lang', sa.String(length=20), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('files', sa.JSON(), nullable=False),
    sa.Column('stdin', sa.String(length=10000), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('playground_snippets', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_playground_snippets_user_id'), ['user_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('playground_snippets', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_playground_snippets_user_id'))
    op.drop_table('playground_snippets')
