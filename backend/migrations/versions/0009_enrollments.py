"""course enrollments (existing learners are enrolled in every topic they have activity in)

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-01 18:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = '0009'
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('enrollments',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('topic_slug', sa.String(length=100), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'topic_slug', name='uq_enrollment')
    )
    with op.batch_alter_table('enrollments', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_enrollments_user_id'), ['user_id'], unique=False)
    # Nobody loses access: learners who already started a topic (quizzes, projects, pins, view mode, plans,
    # certificates) are enrolled in it, dated by their first activity.
    op.execute("""
        INSERT INTO enrollments (user_id, topic_slug, created_at)
        SELECT user_id, topic_slug, MIN(at) FROM (
            SELECT user_id, topic_slug, created_at AS at FROM quiz_attempts
            UNION ALL SELECT user_id, topic_slug, created_at FROM project_submissions
            UNION ALL SELECT user_id, topic_slug, created_at FROM topic_pins
            UNION ALL SELECT user_id, topic_slug, created_at FROM topic_view_modes
            UNION ALL SELECT user_id, topic_slug, created_at FROM study_plans
            UNION ALL SELECT user_id, topic_slug, issued_at FROM certificates
        ) AS activity
        GROUP BY user_id, topic_slug
    """)


def downgrade() -> None:
    with op.batch_alter_table('enrollments', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_enrollments_user_id'))
    op.drop_table('enrollments')
