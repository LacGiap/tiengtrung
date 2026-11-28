"""V11 audit/rollback-source snapshots for reviewed SmartPDF applications.

Revision ID: tpdf20261120apply
Revises: tpdf20261120smart
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261120apply"
down_revision = "tpdf20261120smart"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "smart_pdf_apply_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lesson_id", sa.Integer(), nullable=False),
        sa.Column("material_id", sa.Integer(), nullable=False),
        sa.Column("smart_job_id", sa.Integer(), nullable=False),
        sa.Column("first_page", sa.Integer(), nullable=False),
        sa.Column("pages", sa.JSON(), nullable=False),
        sa.Column("selected_sections", sa.JSON(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("old_snapshot", sa.JSON(), nullable=False),
        sa.Column("new_snapshot", sa.JSON(), nullable=False),
        sa.Column("source_snapshot", sa.JSON(), nullable=False),
        sa.Column("previous_publication", sa.JSON(), nullable=True),
        sa.Column("before_sha256", sa.String(64), nullable=False),
        sa.Column("after_sha256", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_smart_pdf_apply_audits_lesson_id", "smart_pdf_apply_audits", ["lesson_id"])


def downgrade():
    raise RuntimeError("V11 giữ nhật ký nội dung cũ; không tự hủy nhật ký. Hãy sao lưu và xử lý thủ công.")
