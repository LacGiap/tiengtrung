"""Personal vocabulary decks and cards."""
from alembic import op
import sqlalchemy as sa

revision = "decks20261125"
down_revision = "companion20261124"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("vocabulary_decks",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("user_id", sa.Integer, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(100), nullable=False))
    op.create_table("personal_cards",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("deck_id", sa.Integer, sa.ForeignKey("vocabulary_decks.id", ondelete="CASCADE"), nullable=False, index=True),
        *[sa.Column(name, sa.Text, nullable=False) for name in ("hanzi", "pinyin", "meaning_vi", "group_name", "example")])


def downgrade():
    op.drop_table("personal_cards")
    op.drop_table("vocabulary_decks")
