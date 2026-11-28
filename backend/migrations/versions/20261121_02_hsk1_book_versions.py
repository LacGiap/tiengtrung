"""Immutable candidates for the NEW HSK 1 textbook before a lesson is modified.

Revision ID: v156hsk1book20261121
Revises: v152topic20261121
"""
from alembic import op
import sqlalchemy as sa

revision = 'v156hsk1book20261121'
down_revision = 'v152topic20261121'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'hsk1_book_versions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('lesson_id', sa.Integer(), sa.ForeignKey('lessons.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('source_pdf_sha256', sa.String(64), nullable=False),
        sa.Column('payload_sha256', sa.String(64), nullable=False),
        sa.Column('base_snapshot_sha256', sa.String(64), nullable=False),
        sa.Column('base_snapshot', sa.JSON(), nullable=False),
        sa.Column('proposed_content', sa.JSON(), nullable=False),
        sa.Column('status', sa.String(20), nullable=False, server_default='staged'),
        sa.Column('reviewed_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='RESTRICT')),
        sa.Column('reviewed_at', sa.DateTime(timezone=True)),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('lesson_id', 'payload_sha256', 'base_snapshot_sha256', name='uq_hsk1_version_lesson_payload_base'),
    )
    op.create_index('ix_hsk1_book_versions_lesson_id', 'hsk1_book_versions', ['lesson_id'])


def downgrade():
    op.drop_index('ix_hsk1_book_versions_lesson_id', table_name='hsk1_book_versions')
    op.drop_table('hsk1_book_versions')
