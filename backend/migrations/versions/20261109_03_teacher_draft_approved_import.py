"""Auditable teacher-only import of reviewed textbook draft.

Revision ID: tpdf20261109c
Revises: tpdf20261109b
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261109c"
down_revision = "tpdf20261109b"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "textbook_draft_imports",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("draft_id", sa.Integer(), nullable=False),
        sa.Column("lesson_id", sa.Integer(), nullable=False),
        sa.Column("approved_by_id", sa.Integer(), nullable=False),
        sa.Column("content_sha256", sa.String(length=64), nullable=False),
        sa.Column("summary", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["draft_id"], ["textbook_extraction_drafts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["approved_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.UniqueConstraint("draft_id", name="uq_textbook_draft_import_draft"),
    )
    op.create_index("ix_textbook_draft_imports_lesson_id", "textbook_draft_imports", ["lesson_id"])

def downgrade():
    op.drop_index("ix_textbook_draft_imports_lesson_id", table_name="textbook_draft_imports")
    op.drop_table("textbook_draft_imports")
