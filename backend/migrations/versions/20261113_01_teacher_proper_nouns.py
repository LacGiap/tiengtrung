"""Keep teacher-verified proper nouns separate from official vocabulary.

Revision ID: tpdf20261113d
Revises: tpdf20261109c
"""
from alembic import op
import sqlalchemy as sa

revision = "tpdf20261113d"
down_revision = "tpdf20261109c"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "lesson_proper_nouns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lesson_id", sa.Integer(), nullable=False),
        sa.Column("hanzi", sa.String(length=100), nullable=False),
        sa.Column("pinyin", sa.String(length=200), nullable=False),
        sa.Column("meaning_vi", sa.String(length=255), nullable=False),
        sa.Column("source_pdf_page", sa.Integer(), nullable=False),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("lesson_id", "hanzi", name="uq_lesson_proper_noun_hanzi"),
        sa.UniqueConstraint("lesson_id", "order_index", name="uq_lesson_proper_noun_order"),
    )
    op.create_index("ix_lesson_proper_nouns_lesson_id", "lesson_proper_nouns", ["lesson_id"])


def downgrade():
    op.drop_index("ix_lesson_proper_nouns_lesson_id", table_name="lesson_proper_nouns")
    op.drop_table("lesson_proper_nouns")
