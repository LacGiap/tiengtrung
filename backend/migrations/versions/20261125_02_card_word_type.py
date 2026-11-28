"""Keep lexical category independently of learner-defined groups."""
import sqlalchemy as sa
from alembic import op

revision = "cardpos20261125"
down_revision = "decks20261125"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("personal_cards", sa.Column("word_type", sa.String(100), nullable=False, server_default=""))


def downgrade():
    op.drop_column("personal_cards", "word_type")
