"""Add organization-defined access roles."""
from alembic import op
import sqlalchemy as sa

revision = "0003_access_roles"
down_revision = "0002_audit_events"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "access_roles",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("org_id", sa.String(36), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("permissions", sa.JSON(), nullable=False),
        sa.UniqueConstraint("org_id", "name"),
    )
    with op.batch_alter_table("memberships") as batch:
        batch.add_column(sa.Column("access_role_id", sa.String(36)))
        batch.create_foreign_key("fk_memberships_access_role", "access_roles", ["access_role_id"], ["id"])


def downgrade():
    with op.batch_alter_table("memberships") as batch:
        batch.drop_constraint("fk_memberships_access_role", type_="foreignkey")
        batch.drop_column("access_role_id")
    op.drop_table("access_roles")
