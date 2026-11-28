"""V15.2: track explicit Teacher activation of each topic course.

Revision ID: v152topic20261121
Revises: tutor_events_20261120
"""
from alembic import op
import sqlalchemy as sa

revision = 'v152topic20261121'
down_revision = 'tutor_events_20261120'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'topic_course_activation_audits',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('course_id', sa.Integer(), sa.ForeignKey('courses.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('activated_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('published_count', sa.Integer(), nullable=False),
        sa.Column('confirmation', sa.String(70), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_topic_course_activation_audits_course_id', 'topic_course_activation_audits', ['course_id'])


def downgrade():
    op.drop_index('ix_topic_course_activation_audits_course_id', table_name='topic_course_activation_audits')
    op.drop_table('topic_course_activation_audits')
