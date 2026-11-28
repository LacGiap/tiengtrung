"""Preserve source/audit snapshots when Teacher deletes unused legacy lessons.

Revision ID: tdel20261119a
Revises: tpdf20261113e
"""
from alembic import op
import sqlalchemy as sa

revision = "tdel20261119a"
down_revision = "tpdf20261113e"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "lesson_deletion_archives",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("original_lesson_id", sa.Integer(), nullable=False),
        sa.Column("course_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("deleted_by_id", sa.Integer(), nullable=False),
        sa.Column("was_published", sa.Boolean(), nullable=False),
        sa.Column("had_pdf_records", sa.Boolean(), nullable=False),
        sa.Column("content_sha256", sa.String(length=64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["deleted_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("original_lesson_id", name="uq_deleted_lesson_original_id"),
    )
    op.create_index("ix_lesson_deletion_archives_original_lesson_id", "lesson_deletion_archives", ["original_lesson_id"])


def downgrade():
    # Never silently discard archived course or publication history.
    raise RuntimeError("Khong downgrade tu dong: bang luu tru xoa bai hoc chua du lieu can sao luu.")
