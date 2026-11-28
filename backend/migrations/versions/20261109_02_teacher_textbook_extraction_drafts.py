"""Teacher-only, unapproved PDF extraction drafts.

Revision ID: tpdf20261109b
Revises: tpdf20261109a
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261109b"
down_revision = "tpdf20261109a"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "textbook_extraction_drafts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("material_id", sa.Integer(), nullable=False),
        sa.Column("lesson_id", sa.Integer(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("page_start", sa.Integer(), nullable=False),
        sa.Column("page_end", sa.Integer(), nullable=False),
        sa.Column("model_name", sa.String(length=100), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="draft", nullable=False),
        sa.Column("extracted_data", sa.JSON(), nullable=False),
        sa.Column("teacher_edited_data", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["material_id"], ["textbook_materials.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_textbook_extraction_drafts_material_id", "textbook_extraction_drafts", ["material_id"])
    op.create_index("ix_textbook_extraction_drafts_lesson_id", "textbook_extraction_drafts", ["lesson_id"])


def downgrade():
    op.drop_index("ix_textbook_extraction_drafts_lesson_id", table_name="textbook_extraction_drafts")
    op.drop_index("ix_textbook_extraction_drafts_material_id", table_name="textbook_extraction_drafts")
    op.drop_table("textbook_extraction_drafts")
