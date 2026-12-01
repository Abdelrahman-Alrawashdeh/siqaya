"""Index telemetry history by device and receipt time."""
from alembic import op

revision = "0006_analytics_index"
down_revision = "0005_demo_commands"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index("ix_readings_device_received_id", "readings", ["device_id", "received_at", "id"])


def downgrade():
    op.drop_index("ix_readings_device_received_id", table_name="readings")
