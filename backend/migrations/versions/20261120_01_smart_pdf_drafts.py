"""Create isolated Smart PDF draft records; no changes to lessons/students.

Revision ID: tpdf20261120smart
Revises: tdel20261119a
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261120smart"
down_revision = "tdel20261119a"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "smart_pdf_drafts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("material_id", sa.Integer(), sa.ForeignKey("textbook_materials.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("page_spec", sa.String(500), nullable=False),
        sa.Column("selected_pages", sa.JSON(), nullable=False),
        sa.Column("page_results", sa.JSON(), nullable=False),
        sa.Column("group_links", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(30), nullable=False, server_default="draft"),
        sa.Column("last_error", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_smart_pdf_drafts_material_id", "smart_pdf_drafts", ["material_id"])


def downgrade():
    raise RuntimeError("Không tự động xóa kho bản nháp PDF. Cần sao lưu và thao tác thủ công.")
