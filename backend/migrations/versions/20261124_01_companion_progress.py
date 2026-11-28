"""Remember lesson positions and exact listening submission counts."""
import sqlalchemy as sa
from alembic import op

revision = "companion20261124"
down_revision = "v160paths20261122"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("user_lesson_progress", sa.Column("stage_key", sa.String(64)))
    op.add_column("user_lesson_progress", sa.Column("stage_label", sa.String(200)))
    op.add_column("user_listening_results", sa.Column("latest_total", sa.Integer()))
    op.add_column("user_listening_results", sa.Column("latest_correct", sa.Integer()))


def downgrade():
    op.drop_column("user_listening_results", "latest_correct")
    op.drop_column("user_listening_results", "latest_total")
    op.drop_column("user_lesson_progress", "stage_label")
    op.drop_column("user_lesson_progress", "stage_key")
