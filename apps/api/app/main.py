import hashlib
import os
import secrets
from datetime import timedelta, timezone
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Query, Response, WebSocket
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DatabaseSession

from . import mailer
from .access import PERMISSIONS, Permission, permissions
from .alerts import describe_alert
from .analytics import ANALYTICS_LIMIT, summarize
from .db import AccessRole, AuditEvent, DemoCommand, Device, DeviceAlert, Farm, Invitation, LoginSession, Membership, Organization, Reading, Session, User, Zone, now
from .demo_commands import FRESH_SECONDS, CommandRequest, describe
from .live import stream
from .throttle import clear_failures, locked, record_failure, throttle_key
from .reports import FIELDS, REPORT_LIMIT, csv_report, excel_report, pdf_report, rows_for, utc_timestamp

app = FastAPI(title="SIQAYA Core", version="0.1.0")
hasher = PasswordHasher()
dummy_hash = hasher.hash(secrets.token_urlsafe(32))
cookie_name = "siqaya_session"
secure_cookie = os.environ.get("SECURE_COOKIE", "true").lower() == "true"


def db_session():
    with Session() as db:
        yield db


DB = Annotated[DatabaseSession, Depends(db_session)]
CookieToken = Annotated[str | None, Cookie(alias=cookie_name)]


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def identity(db: DB, token: CookieToken = None):
    user_id = session_user_id(db, token)
    if user_id is None:
        raise HTTPException(401, "Sign in required")
    return user_id


def session_user_id(db, token):
    return db.scalar(select(LoginSession.user_id).where(
        LoginSession.digest == digest(token or ""),
        LoginSession.expires_at > now(),
    ))


Identity = Annotated[str, Depends(identity)]


def membership(db, user_id, org_id, permission: Permission | None = None, *, admin=False):
    record = db.get(Membership, (user_id, org_id))
    if not record or (admin and record.role != "admin") or (permission and permission not in permissions(db, record)):
        raise HTTPException(404, "Organization or resource unavailable")
    return record


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class ResourceName(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")


class RoleDefinition(ResourceName):
    permissions: set[Permission] = Field(min_length=1, max_length=len(PERMISSIONS))

    @model_validator(mode="after")
    def require_inventory_read_for_write(self):
        if "inventory.write" in self.permissions and "inventory.read" not in self.permissions:
            raise ValueError("Inventory changes require inventory read access")
        return self


class RoleAssignment(BaseModel):
    role_id: str | None = Field(max_length=36)


class InvitationRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+$")


class InvitationAcceptance(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    password: str | None = Field(default=None, min_length=12, max_length=256)


@app.get("/api/v1/health")
def health(db: DB):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.post("/api/v1/auth/login", status_code=204)
def login(credentials: Login, response: Response, db: DB, token: CookieToken = None):
    email = credentials.email.strip().lower()
    key = throttle_key(email)
    if locked(db, key):
        raise HTTPException(429, "Too many sign-in attempts. Try again in a few minutes.", headers={"Retry-After": "900"})
    user = db.scalar(select(User).where(User.email == email))
    try:
        hasher.verify(user.password_hash if user else dummy_hash, credentials.password)
    except VerificationError:
        record_failure(db, key)
        db.commit()
        raise HTTPException(401, "Invalid email or password") from None
    if user is None:
        record_failure(db, key)
        db.commit()
        raise HTTPException(401, "Invalid email or password")
    clear_failures(db, key)
    if token and (previous := db.get(LoginSession, digest(token))):
        db.delete(previous)
    db.execute(delete(LoginSession).where(LoginSession.expires_at <= now()))
    raw = secrets.token_urlsafe(32)
    lifetime = timedelta(hours=8)
    db.add(LoginSession(digest=digest(raw), user_id=user.id, expires_at=now() + lifetime))
    db.commit()
    response.set_cookie(cookie_name, raw, httponly=True, secure=secure_cookie, samesite="strict",
                        max_age=int(lifetime.total_seconds()))
    response.headers["Cache-Control"] = "no-store"


@app.post("/api/v1/auth/logout", status_code=204)
def logout(response: Response, db: DB, token: CookieToken = None):
    if token and (session := db.get(LoginSession, digest(token))):
        db.delete(session)
        db.commit()
    response.delete_cookie(cookie_name, httponly=True, secure=secure_cookie, samesite="strict")


@app.get("/api/v1/me")
def me(user_id: Identity, db: DB):
    user = db.get(User, user_id)
    rows = db.execute(select(Organization, Membership).join(Membership).where(
        Membership.user_id == user_id
    ).order_by(Organization.name))
    return {"email": user.email, "organizations": [
        {"id": org.id, "name": org.name, "demo": org.demo, "role": member.role,
         "permissions": permissions(db, member)} for org, member in rows
    ]}


@app.get("/api/v1/organizations/{org_id}/access")
def organization_access(org_id: str, user_id: Identity, db: DB, response: Response):
    membership(db, user_id, org_id, admin=True)
    members = db.execute(select(User, Membership).join(Membership).where(
        Membership.org_id == org_id
    ).order_by(User.email))
    roles = db.scalars(select(AccessRole).where(AccessRole.org_id == org_id).order_by(AccessRole.name))
    response.headers["Cache-Control"] = "no-store"
    return {
        "permissions": PERMISSIONS,
        "roles": [{"id": role.id, "name": role.name, "permissions": role.permissions} for role in roles],
        "members": [{"id": user.id, "email": user.email, "role": member.role,
                     "role_id": member.access_role_id} for user, member in members],
    }


@app.post("/api/v1/organizations/{org_id}/invitations", status_code=201)
def create_invitation(org_id: str, data: InvitationRequest, user_id: Identity, db: DB, response: Response, background: BackgroundTasks):
    membership(db, user_id, org_id, admin=True)
    email = data.email.lower()
    existing = db.scalar(select(User.id).where(User.email == email))
    if existing and db.get(Membership, (existing, org_id)):
        raise HTTPException(409, "This account is already a member")
    token = secrets.token_urlsafe(32)
    expires_at = now() + timedelta(hours=48)
    invitation = Invitation(digest=digest(token), org_id=org_id, email=email, expires_at=expires_at)
    db.add(invitation)
    db.flush()
    db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="invitation.created",
                      resource_id=invitation.id, resource_name=email[:120]))
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    emailed = mailer.configured()
    if emailed:   # the link is still returned, so an administrator can share it by hand if the message never arrives
        subject, body = mailer.invitation(db.get(Organization, org_id).name, f"{mailer.public_url()}/auth/accept-invitation#{token}")
        background.add_task(mailer.send, email, subject, body)
    return {"token": token, "expires_at": expires_at, "emailed": emailed}


@app.post("/api/v1/auth/accept-invitation", status_code=204)
def accept_invitation(data: InvitationAcceptance, db: DB, token: CookieToken = None):
    invitation = db.scalar(select(Invitation).where(
        Invitation.digest == digest(data.token), Invitation.used_at.is_(None), Invitation.expires_at > now(),
    ))
    if invitation is None:
        raise HTTPException(404, "Invitation is unavailable or has expired")
    user = db.scalar(select(User).where(User.email == invitation.email))
    if user is not None:
        if session_user_id(db, token) != user.id:
            raise HTTPException(401, "Sign in to the invited account first")
        if db.get(Membership, (user.id, invitation.org_id)):
            raise HTTPException(409, "This account is already a member")
    else:
        if data.password is None:
            raise HTTPException(422, "Set a password of at least 12 characters")
        user = User(email=invitation.email, password_hash=hasher.hash(data.password))
        db.add(user)
    try:
        claimed = db.execute(update(Invitation).where(
            Invitation.id == invitation.id, Invitation.used_at.is_(None), Invitation.expires_at > now(),
        ).values(used_at=now()).returning(Invitation.id).execution_options(
            synchronize_session=False, autoflush=False,
        )).scalar_one_or_none()
        if claimed is None:
            raise HTTPException(404, "Invitation is unavailable or has expired")
        db.flush()
        db.add(Membership(user_id=user.id, org_id=invitation.org_id, role="viewer"))
        db.add(AuditEvent(org_id=invitation.org_id, actor_id=user.id, action="invitation.accepted",
                          resource_id=invitation.id, resource_name=invitation.email[:120]))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Account or membership changed. Sign in and try again.") from None


@app.post("/api/v1/organizations/{org_id}/roles", status_code=201)
def create_role(org_id: str, data: RoleDefinition, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    role = AccessRole(org_id=org_id)
    return save_role(db, role, data, user_id, "role.created")


@app.put("/api/v1/organizations/{org_id}/roles/{role_id}")
def update_role(org_id: str, role_id: str, data: RoleDefinition, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    role = db.get(AccessRole, role_id)
    if role is None or role.org_id != org_id:
        raise HTTPException(404, "Role unavailable")
    return save_role(db, role, data, user_id, "role.updated")


def save_role(db, role, data, user_id, action):
    role.name = data.name.strip()
    role.permissions = sorted(data.permissions)
    db.add(role)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A role with that name already exists") from None
    db.add(AuditEvent(org_id=role.org_id, actor_id=user_id, action=action,
                      resource_id=role.id, resource_name=role.name))
    db.commit()
    return {"id": role.id, "name": role.name, "permissions": role.permissions}


@app.put("/api/v1/organizations/{org_id}/members/{member_id}/role", status_code=204)
def assign_role(org_id: str, member_id: str, data: RoleAssignment, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    target = db.get(Membership, (member_id, org_id))
    if target is None:
        raise HTTPException(404, "Member unavailable")
    if target.role != "viewer":
        raise HTTPException(409, "Only viewer memberships can receive a custom role")
    role = db.get(AccessRole, data.role_id) if data.role_id is not None else None
    if data.role_id is not None and (role is None or role.org_id != org_id):
        raise HTTPException(404, "Role unavailable")
    if target.access_role_id == data.role_id:
        return
    target.access_role_id = data.role_id
    db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="role.assigned" if role else "role.cleared",
                      resource_id=member_id, resource_name=role.name if role else "Viewer"))
    db.commit()


@app.get("/api/v1/organizations/{org_id}/inventory")
def inventory(org_id: str, user_id: Identity, db: DB):
    granted = permissions(db, membership(db, user_id, org_id))
    if not {"inventory.read", "telemetry.read"}.intersection(granted):
        raise HTTPException(404, "Organization or resource unavailable")
    farms = db.scalars(select(Farm).where(Farm.org_id == org_id).order_by(Farm.name)) if "inventory.read" in granted else ()
    zones = db.scalars(select(Zone).join(Farm).where(Farm.org_id == org_id).order_by(Zone.name)) if "inventory.read" in granted else ()
    devices = db.scalars(select(Device).join(Zone).join(Farm).where(
        Farm.org_id == org_id, Device.active.is_(True)
    ).order_by(Device.id)) if "telemetry.read" in granted else ()
    return {
        "farms": [{"id": farm.id, "name": farm.name} for farm in farms],
        "zones": [{"id": zone.id, "name": zone.name, "farm_id": zone.farm_id} for zone in zones],
        "devices": [{"id": device.id, **({"zone_id": device.zone_id} if "inventory.read" in granted else {})}
                    for device in devices],
    }


@app.post("/api/v1/organizations/{org_id}/farms", status_code=201)
def add_farm(org_id: str, data: ResourceName, user_id: Identity, db: DB):
    membership(db, user_id, org_id, "inventory.write")
    farm = Farm(org_id=org_id, name=data.name.strip())
    db.add(farm)
    db.flush()
    db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="farm.created",
                      resource_id=farm.id, resource_name=farm.name))
    db.commit()
    return {"id": farm.id, "name": farm.name}


@app.post("/api/v1/organizations/{org_id}/farms/{farm_id}/zones", status_code=201)
def add_zone(org_id: str, farm_id: str, data: ResourceName, user_id: Identity, db: DB):
    membership(db, user_id, org_id, "inventory.write")
    if db.scalar(select(Farm.id).where(Farm.id == farm_id, Farm.org_id == org_id)) is None:
        raise HTTPException(404, "Farm unavailable")
    zone = Zone(farm_id=farm_id, name=data.name.strip())
    db.add(zone)
    db.flush()
    db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="zone.created",
                      resource_id=zone.id, resource_name=zone.name))
    db.commit()
    return {"id": zone.id, "name": zone.name}


@app.get("/api/v1/organizations/{org_id}/audit-events")
def audit_events(org_id: str, user_id: Identity, db: DB, response: Response,
                 before: Annotated[int | None, Query(ge=1, le=2147483647)] = None,
                 limit: Annotated[int, Query(ge=1, le=100)] = 25):
    membership(db, user_id, org_id, "audit.read")
    query = select(AuditEvent, User.email).outerjoin(User, User.id == AuditEvent.actor_id).where(
        AuditEvent.org_id == org_id
    )
    if before is not None:
        query = query.where(AuditEvent.id < before)
    rows = db.execute(query.order_by(AuditEvent.id.desc()).limit(limit + 1)).all()
    response.headers["Cache-Control"] = "no-store"
    return {
        "events": [{
            "id": item.id, "actor_id": item.actor_id, "actor_email": email,
            "action": item.action, "resource_id": item.resource_id, "resource_name": item.resource_name,
            "occurred_at": item.occurred_at.replace(tzinfo=timezone.utc) if item.occurred_at.tzinfo is None
            else item.occurred_at,
        } for item, email in rows[:limit]],
        "next_before": rows[limit - 1][0].id if len(rows) > limit else None,
    }


@app.get("/api/v1/organizations/{org_id}/devices/{device_id}/telemetry")
def telemetry(org_id: str, device_id: str, user_id: Identity, db: DB,
              limit: Annotated[int, Query(ge=1, le=200)] = 30):
    readings = db.scalars(device_readings(org_id, device_id, user_id, db).limit(limit))
    return [{"received_at": utc_timestamp(item.received_at), "payload": item.payload} for item in readings]


def device_readings(org_id, device_id, user_id, db):
    membership(db, user_id, org_id, "telemetry.read")
    permitted = db.scalar(select(Device.id).join(Zone).join(Farm).where(
        Device.id == device_id, Farm.org_id == org_id, Device.active.is_(True)
    ))
    if permitted is None:
        raise HTTPException(404, "Device unavailable")
    return select(Reading).where(Reading.device_id == device_id).order_by(
        Reading.received_at.desc(), Reading.id.desc()
    )


@app.post("/api/v1/organizations/{org_id}/devices/{device_id}/demo-commands", status_code=202)
def create_demo_command(org_id: str, device_id: str, data: CommandRequest, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    if not db.get(Organization, org_id).demo:
        raise HTTPException(404, "Demo commands are unavailable")
    if data.kind == "manual_pulse" and data.duration_seconds is None:
        raise HTTPException(422, "A simulator pulse needs a duration")
    query = device_readings(org_id, device_id, user_id, db)

    def existing_result():
        existing = db.get(DemoCommand, str(data.id))
        if not existing:
            return None
        if (existing.device_id, existing.kind, existing.duration_seconds) != (
            device_id, data.kind, data.duration_seconds
        ):
            raise HTTPException(409, "Command identifier is already in use")
        return describe(existing)

    if existing := existing_result():
        return existing
    latest = db.scalar(query.limit(1))
    timestamp = now()
    if (latest is None or latest.payload.get("firmware_version") != "simulator"
            or utc_timestamp(latest.received_at) < timestamp - timedelta(seconds=FRESH_SECONDS)):
        raise HTTPException(409, "A current simulator connection is required")
    command = DemoCommand(id=str(data.id), device_id=device_id, boot_id=latest.boot_id,
                          kind=data.kind, duration_seconds=data.duration_seconds,
                          created_at=timestamp, expires_at=timestamp + timedelta(seconds=FRESH_SECONDS))
    db.add(command)
    db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="demo.command.queued",
                      resource_id=command.id, resource_name=f"{device_id}: {command.kind}"))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if existing := existing_result():
            return existing
        raise
    return describe(command)


@app.get("/api/v1/organizations/{org_id}/devices/{device_id}/demo-commands")
def demo_command_history(org_id: str, device_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    if not db.get(Organization, org_id).demo:
        raise HTTPException(404, "Demo commands are unavailable")
    device_readings(org_id, device_id, user_id, db)
    return [describe(command) for command in db.scalars(select(DemoCommand).where(
        DemoCommand.device_id == device_id
    ).order_by(DemoCommand.created_at.desc(), DemoCommand.id.desc()).limit(20))]


@app.get("/api/v1/organizations/{org_id}/devices/{device_id}/telemetry.{extension}")
def telemetry_report(org_id: str, device_id: str, extension: Literal["csv", "xlsx", "pdf"],
                     user_id: Identity, db: DB, start: AwareDatetime | None = None,
                     end: AwareDatetime | None = None):
    query = device_readings(org_id, device_id, user_id, db)
    if start is not None and end is not None and start >= end:
        raise HTTPException(422, "Start must be earlier than end")
    if start is not None:
        query = query.where(Reading.received_at >= start.astimezone(timezone.utc))
    if end is not None:
        query = query.where(Reading.received_at < end.astimezone(timezone.utc))
    rows = list(rows_for(db.scalars(query.limit(REPORT_LIMIT + 1))))
    truncated = len(rows) > REPORT_LIMIT
    rows = rows[:REPORT_LIMIT]
    if extension == "xlsx":
        content, media_type = excel_report(rows), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif extension == "pdf":
        content, media_type = pdf_report(rows, device_id, truncated), "application/pdf"
    else:
        content, media_type = csv_report(rows), "text/csv"
    return Response(content, media_type=media_type, headers={
        "Content-Disposition": f'attachment; filename="siqaya-telemetry.{extension}"',
        "Cache-Control": "no-store", "X-SIQAYA-Report-Truncated": str(truncated).lower(),
    })


@app.get("/api/v1/organizations/{org_id}/devices/{device_id}/analytics")
def device_analytics(org_id: str, device_id: str, user_id: Identity, db: DB, response: Response,
                     field: str = "soil_moisture", hours: Literal["24", "168", "720"] = "24"):
    query = device_readings(org_id, device_id, user_id, db)
    if field not in FIELDS:
        raise HTTPException(422, "Unknown sensor field")
    end = now().replace(minute=0, second=0, microsecond=0)
    if hours == "24":
        end += timedelta(hours=1)
    else:
        end = end.replace(hour=0) + timedelta(days=1)
    start = end - timedelta(hours=int(hours))
    readings = db.scalars(query.where(
        Reading.received_at >= start, Reading.received_at < end
    ).limit(ANALYTICS_LIMIT + 1).execution_options(yield_per=256))
    response.headers["Cache-Control"] = "no-store"
    return summarize(readings, field, int(hours), start, end)


@app.websocket("/api/v1/organizations/{org_id}/devices/{device_id}/live")
async def device_live(websocket: WebSocket, org_id: str, device_id: str):
    await stream(websocket, org_id, device_id, digest(websocket.cookies.get(cookie_name, "")))


@app.get("/api/v1/organizations/{org_id}/devices/{device_id}/alerts")
def device_alerts(org_id: str, device_id: str, user_id: Identity, db: DB, response: Response):
    device_readings(org_id, device_id, user_id, db)
    response.headers["Cache-Control"] = "no-store"
    return [describe_alert(alert) for alert in db.scalars(select(DeviceAlert).where(
        DeviceAlert.device_id == device_id
    ).order_by(DeviceAlert.resolved_at.is_not(None), DeviceAlert.opened_at.desc(), DeviceAlert.id.desc()).limit(50))]


@app.post("/api/v1/organizations/{org_id}/devices/{device_id}/alerts/{alert_id}/acknowledge", status_code=204)
def acknowledge_alert(org_id: str, device_id: str, alert_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    device_readings(org_id, device_id, user_id, db)
    alert = db.scalar(select(DeviceAlert).where(
        DeviceAlert.id == alert_id, DeviceAlert.device_id == device_id,
    ).with_for_update())
    if alert is None:
        raise HTTPException(404, "Alert unavailable")
    if alert.acknowledged_at is None:
        alert.acknowledged_at = now()
        alert.acknowledged_by = user_id
        db.add(AuditEvent(org_id=org_id, actor_id=user_id, action="alert.acknowledged",
                          resource_id=alert.id, resource_name=f"{device_id}: {alert.kind}"))
        db.commit()


from .management import router as management_router  # noqa: E402  (registered last: it imports helpers defined above)

app.include_router(management_router)
