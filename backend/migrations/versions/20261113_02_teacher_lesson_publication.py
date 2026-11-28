"""Audit trail for explicit Teacher publication of checked lessons.

Revision ID: tpdf20261113e
Revises: tpdf20261113d
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261113e"
down_revision = "tpdf20261113d"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "lesson_publication_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lesson_id", sa.Integer(), nullable=False),
        sa.Column("published_by_id", sa.Integer(), nullable=False),
        sa.Column("content_sha256", sa.String(length=64), nullable=False),
        sa.Column("checklist", sa.JSON(), nullable=False),
        sa.Column("content_counts", sa.JSON(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["published_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("lesson_id", name="uq_lesson_publication_once"),
    )
    op.create_index("ix_lesson_publication_audits_lesson_id", "lesson_publication_audits", ["lesson_id"])


def downgrade():
    op.drop_index("ix_lesson_publication_audits_lesson_id", table_name="lesson_publication_audits")
    op.drop_table("lesson_publication_audits")
