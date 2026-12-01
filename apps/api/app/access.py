from typing import Literal

from .db import AccessRole, Membership

Permission = Literal["inventory.read", "inventory.write", "telemetry.read", "audit.read"]
PERMISSIONS = ("inventory.read", "inventory.write", "telemetry.read", "audit.read")


def permissions(db, member: Membership | None) -> tuple[str, ...]:
    if member is None:
        return ()
    if member.role == "admin":
        return PERMISSIONS
    if member.access_role_id:
        role = db.get(AccessRole, member.access_role_id)
        if role and role.org_id == member.org_id:
            return tuple(item for item in PERMISSIONS if item in role.permissions)
        return ()
    if member.role == "viewer":
        return ("inventory.read", "telemetry.read")
    return ()
