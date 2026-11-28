"""Release pointers; no migration of existing lesson, quiz or progress rows.

Revision ID: v157hsk1rel20261121
Revises: v156hsk1book20261121
"""
from alembic import op
import sqlalchemy as sa

revision = 'v157hsk1rel20261121'
down_revision = 'v156hsk1book20261121'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('hsk1_book_releases',
        sa.Column('lesson_id', sa.Integer(), sa.ForeignKey('lessons.id', ondelete='RESTRICT'), primary_key=True),
        sa.Column('version_id', sa.Integer(), sa.ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True),
        sa.Column('updated_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table('hsk1_book_release_audits',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('lesson_id', sa.Integer(), sa.ForeignKey('lessons.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('action', sa.String(30), nullable=False),
        sa.Column('previous_version_id', sa.Integer(), sa.ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True),
        sa.Column('next_version_id', sa.Integer(), sa.ForeignKey('hsk1_book_versions.id', ondelete='RESTRICT'), nullable=True),
        sa.Column('actor_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('legacy_snapshot_sha256', sa.String(64), nullable=False),
        sa.Column('note', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_hsk1_book_release_audits_lesson_id','hsk1_book_release_audits',['lesson_id'])


def downgrade():
    op.drop_index('ix_hsk1_book_release_audits_lesson_id', table_name='hsk1_book_release_audits')
    op.drop_table('hsk1_book_release_audits')
    op.drop_table('hsk1_book_releases')
