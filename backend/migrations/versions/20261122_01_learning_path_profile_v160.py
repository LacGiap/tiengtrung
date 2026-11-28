"""Per-student questionnaire and editable occupation.

Revision ID: v160paths20261122
Revises: v157hsk1rel20261121
"""
from alembic import op
import sqlalchemy as sa
revision = 'v160paths20261122'
down_revision = 'v157hsk1rel20261121'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('user_learning_paths',
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('answers', sa.JSON(), nullable=False),
        sa.Column('occupation', sa.String(100), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade():
    op.drop_table('user_learning_paths')
