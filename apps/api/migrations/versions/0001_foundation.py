"""Initial identity, inventory and telemetry schema."""
from alembic import op
import sqlalchemy as sa

revision = "0001_foundation"
down_revision = None
branch_labels = None
depends_on = None


def id_column(size=36):
    return sa.Column("id", sa.String(size), primary_key=True)


def link(name, target, *, primary_key=False):
    return sa.Column(name, sa.String(64 if target == "devices.id" else 36),
                     sa.ForeignKey(target), nullable=False, primary_key=primary_key)


def upgrade():
    op.create_table("organizations", id_column(), sa.Column("name", sa.String(120), nullable=False),
                    sa.Column("demo", sa.Boolean(), nullable=False))
    op.create_table("users", id_column(), sa.Column("email", sa.String(254), nullable=False, unique=True),
                    sa.Column("password_hash", sa.String(255), nullable=False))
    op.create_table("memberships", link("user_id", "users.id", primary_key=True),
                    link("org_id", "organizations.id", primary_key=True),
                    sa.Column("role", sa.String(24), nullable=False))
    op.create_table("login_sessions", sa.Column("digest", sa.String(64), primary_key=True),
                    link("user_id", "users.id"), sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False))
    op.create_table("farms", id_column(), link("org_id", "organizations.id"),
                    sa.Column("name", sa.String(120), nullable=False))
    op.create_table("zones", id_column(), link("farm_id", "farms.id"),
                    sa.Column("name", sa.String(120), nullable=False))
    op.create_table("devices", id_column(64), link("zone_id", "zones.id"),
                    sa.Column("active", sa.Boolean(), nullable=False))
    op.create_table("readings", sa.Column("id", sa.Integer(), primary_key=True),
                    link("device_id", "devices.id"), sa.Column("boot_id", sa.String(64), nullable=False),
                    sa.Column("sequence", sa.Integer(), nullable=False),
                    sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
                    sa.Column("payload", sa.JSON(), nullable=False),
                    sa.UniqueConstraint("device_id", "boot_id", "sequence"))
    for table, columns in (
        ("login_sessions", ("user_id", "expires_at")), ("farms", ("org_id",)),
        ("zones", ("farm_id",)), ("devices", ("zone_id",)), ("readings", ("device_id", "received_at")),
    ):
        for column in columns:
            op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    for table in ("readings", "devices", "zones", "farms", "login_sessions", "memberships", "users", "organizations"):
        op.drop_table(table)
