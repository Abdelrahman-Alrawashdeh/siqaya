"""Store device-reported alert episodes and acknowledgments."""
from alembic import op
import sqlalchemy as sa

revision = "0007_device_alerts"
down_revision = "0006_analytics_index"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("devices", sa.Column("alert_boot_id", sa.String(64)))
    op.create_table(
        "device_alerts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("device_id", sa.String(64), sa.ForeignKey("devices.id"), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True)),
        sa.Column("acknowledged_by", sa.String(36), sa.ForeignKey("users.id")),
    )
    op.create_index("ix_device_alerts_device_id", "device_alerts", ["device_id"])
    open_episode = sa.text("resolved_at IS NULL")
    op.create_index("ix_device_alerts_open", "device_alerts", ["device_id", "kind"], unique=True,
                    sqlite_where=open_episode, postgresql_where=open_episode)


def downgrade():
    op.drop_table("device_alerts")
    op.drop_column("devices", "alert_boot_id")
