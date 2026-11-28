"""Teacher PDF textbook storage metadata (source documents only).

Revision ID: tpdf20261109a
Revises: 888cb3641a43
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261109a"
down_revision = "888cb3641a43"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "textbook_materials",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("course_id", sa.Integer(), nullable=False),
        sa.Column("uploaded_by_id", sa.Integer(), nullable=True),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("stored_filename", sa.String(length=40), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["course_id"], ["courses.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["uploaded_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("stored_filename"),
        sa.UniqueConstraint("course_id", "sha256", name="uq_textbook_materials_course_sha256"),
    )
    op.create_index(
        "ix_textbook_materials_course_id", "textbook_materials", ["course_id"]
    )


def downgrade():
    op.drop_index("ix_textbook_materials_course_id", table_name="textbook_materials")
    op.drop_table("textbook_materials")
