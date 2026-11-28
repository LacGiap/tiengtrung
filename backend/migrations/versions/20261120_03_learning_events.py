"""Store tutor learning activity."""

import sqlalchemy as sa
from alembic import op

revision = "tutor_events_20261120"
down_revision = "tpdf20261120apply"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "learning_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lesson_id", sa.Integer(), sa.ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("listening_id", sa.Integer(), sa.ForeignKey("listening_exercises.id", ondelete="CASCADE")),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("correct", sa.Boolean()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_learning_events_scope", "learning_events", ["user_id", "lesson_id", "created_at"])


def downgrade():
    op.drop_table("learning_events")
