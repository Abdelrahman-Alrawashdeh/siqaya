"""Persist demo irrigation commands and acknowledgments."""
from alembic import op
import sqlalchemy as sa

revision = "0005_demo_commands"
down_revision = "0004_invitations"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "demo_commands",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("device_id", sa.String(64), sa.ForeignKey("devices.id"), nullable=False),
        sa.Column("boot_id", sa.String(64), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("duration_seconds", sa.Integer()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("reason", sa.String(48)),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_demo_commands_device_id", "demo_commands", ["device_id"])
    op.create_index("ix_demo_commands_status", "demo_commands", ["status"])


def downgrade():
    op.drop_table("demo_commands")
