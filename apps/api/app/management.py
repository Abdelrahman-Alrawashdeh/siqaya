"""Account, member, device, notification and dashboard management endpoints."""
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Response
from argon2.exceptions import VerificationError
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError

from . import broker, mailer
from .alerts import describe_alert
from .db import (AccessRole, AuditEvent, DashboardLayout, Device, DeviceAlert, Farm, Invitation, LoginSession, Membership,
                 PasswordReset, Reading, User, Zone, now)
from .main import CookieToken, DB, Identity, cookie_name, digest, hasher, membership, secure_cookie
from .protocol import DeviceId
from .reports import utc_timestamp
from .throttle import clear_failures, locked, record_failure, throttle_key

logger = logging.getLogger("siqaya.management")
router = APIRouter(prefix="/api/v1")
OFFLINE_AFTER = timedelta(minutes=15)
RESET_LIFETIME = timedelta(hours=1)
RESERVED_DEVICE_IDS = {"ingest-worker"}
KPI_KEYS = ("soil_moisture", "air_temperature", "air_humidity", "water_temperature", "water_level", "light_intensity", "ph")
WIDGETS = ("kpis", "status", "trends", "alerts", "summary", "activity", "shortcuts")


def aware(value: datetime | None):
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def audit(db, org_id, actor_id, action, resource_id, resource_name):
    db.add(AuditEvent(org_id=org_id, actor_id=actor_id, action=action, resource_id=str(resource_id)[:64],
                      resource_name=str(resource_name)[:120]))


def audit_everywhere(db, user_id, action, name):
    """Account-level events are recorded in every organization the account belongs to."""
    for org_id in db.scalars(select(Membership.org_id).where(Membership.user_id == user_id)):
        audit(db, org_id, user_id, action, user_id, name)


def admin_count(db, org_id):
    return db.scalar(select(func.count()).select_from(Membership).where(Membership.org_id == org_id, Membership.role == "admin"))


# ——— account ———

class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


class PasswordResetRedemption(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    password: str = Field(min_length=12, max_length=256)


@router.post("/auth/change-password", status_code=204)
def change_password(data: PasswordChange, user_id: Identity, db: DB, token: CookieToken = None):
    user = db.get(User, user_id)
    key = throttle_key(user.email)
    if locked(db, key):
        raise HTTPException(429, "Too many attempts. Try again later.", headers={"Retry-After": "900"})
    try:
        hasher.verify(user.password_hash, data.current_password)
    except VerificationError:
        record_failure(db, key)
        db.commit()
        raise HTTPException(403, "The current password is incorrect.") from None
    if data.new_password == data.current_password:
        raise HTTPException(422, "Choose a password different from the current one.")
    user.password_hash = hasher.hash(data.new_password)
    clear_failures(db, key)
    # every other device and browser signs in again; this session continues
    db.execute(delete(LoginSession).where(LoginSession.user_id == user_id, LoginSession.digest != digest(token or "")))
    audit_everywhere(db, user_id, "account.password_changed", user.email)
    db.commit()


@router.post("/auth/logout-all", status_code=204)
def logout_all(response: Response, user_id: Identity, db: DB):
    db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))
    db.commit()
    response.delete_cookie(cookie_name, httponly=True, secure=secure_cookie, samesite="strict")


@router.post("/auth/reset-password", status_code=204)
def reset_password(data: PasswordResetRedemption, response: Response, db: DB):
    reset = db.scalar(select(PasswordReset).where(
        PasswordReset.digest == digest(data.token), PasswordReset.used_at.is_(None), PasswordReset.expires_at > now(),
    ))
    if reset is None:
        raise HTTPException(404, "This reset link is unavailable or has expired")
    claimed = db.execute(update(PasswordReset).where(PasswordReset.id == reset.id, PasswordReset.used_at.is_(None))
                         .values(used_at=now())).rowcount
    if claimed != 1:
        raise HTTPException(404, "This reset link is unavailable or has expired")
    user = db.get(User, reset.user_id)
    user.password_hash = hasher.hash(data.password)
    clear_failures(db, throttle_key(user.email))
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    audit_everywhere(db, user.id, "account.password_reset", user.email)
    db.commit()
    response.delete_cookie(cookie_name, httponly=True, secure=secure_cookie, samesite="strict")


# ——— members, invitations and roles ———

class MemberRole(BaseModel):
    role: Literal["admin", "viewer"]


@router.put("/organizations/{org_id}/members/{member_id}/access", status_code=204)
def set_member_role(org_id: str, member_id: str, data: MemberRole, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    target = db.get(Membership, (member_id, org_id))
    if target is None:
        raise HTTPException(404, "Member unavailable")
    if target.role == data.role:
        return
    if target.role == "admin" and admin_count(db, org_id) <= 1:
        raise HTTPException(409, "An organization needs at least one administrator")
    target.role = data.role
    target.access_role_id = None
    email = db.get(User, member_id).email
    audit(db, org_id, user_id, "member.role_changed", member_id, f"{email}: {data.role}")
    db.commit()


@router.delete("/organizations/{org_id}/members/{member_id}", status_code=204)
def remove_member(org_id: str, member_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    if member_id == user_id:
        raise HTTPException(409, "You cannot remove your own membership")
    target = db.get(Membership, (member_id, org_id))
    if target is None:
        raise HTTPException(404, "Member unavailable")
    if target.role == "admin" and admin_count(db, org_id) <= 1:
        raise HTTPException(409, "An organization needs at least one administrator")
    email = db.get(User, member_id).email
    db.delete(target)
    db.execute(delete(DashboardLayout).where(DashboardLayout.user_id == member_id, DashboardLayout.org_id == org_id))
    audit(db, org_id, user_id, "member.removed", member_id, email)
    db.commit()


@router.post("/organizations/{org_id}/members/{member_id}/password-reset", status_code=201)
def issue_password_reset(org_id: str, member_id: str, user_id: Identity, db: DB, response: Response, background: BackgroundTasks):
    membership(db, user_id, org_id, admin=True)
    if member_id == user_id:
        raise HTTPException(409, "Change your own password from Settings")
    if db.get(Membership, (member_id, org_id)) is None:
        raise HTTPException(404, "Member unavailable")
    other = db.scalar(select(func.count()).select_from(Membership).where(Membership.user_id == member_id, Membership.org_id != org_id))
    if other:
        # an administrator of one organization must not be able to take over an account that also belongs to another
        raise HTTPException(409, "This account belongs to other organizations. The account owner must change the password.")
    token = secrets.token_urlsafe(32)
    expires_at = now() + RESET_LIFETIME
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == member_id, PasswordReset.used_at.is_(None)))
    db.add(PasswordReset(digest=digest(token), user_id=member_id, org_id=org_id, expires_at=expires_at))
    target = db.get(User, member_id).email
    audit(db, org_id, user_id, "member.password_reset_issued", member_id, target)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    emailed = mailer.configured()
    if emailed:
        background.add_task(mailer.send, target, *mailer.password_reset(f"{mailer.public_url()}/auth/reset-password#{token}"))
    return {"token": token, "expires_at": expires_at, "emailed": emailed}


@router.get("/organizations/{org_id}/invitations")
def pending_invitations(org_id: str, user_id: Identity, db: DB, response: Response):
    membership(db, user_id, org_id, admin=True)
    response.headers["Cache-Control"] = "no-store"
    rows = db.scalars(select(Invitation).where(
        Invitation.org_id == org_id, Invitation.used_at.is_(None), Invitation.expires_at > now(),
    ).order_by(Invitation.expires_at.desc()))
    return [{"id": item.id, "email": item.email, "expires_at": aware(item.expires_at)} for item in rows]


@router.delete("/organizations/{org_id}/invitations/{invitation_id}", status_code=204)
def revoke_invitation(org_id: str, invitation_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    invitation = db.scalar(select(Invitation).where(
        Invitation.id == invitation_id, Invitation.org_id == org_id, Invitation.used_at.is_(None),
    ))
    if invitation is None:
        raise HTTPException(404, "Invitation unavailable")
    invitation.used_at = now()
    audit(db, org_id, user_id, "invitation.revoked", invitation.id, invitation.email)
    db.commit()


@router.delete("/organizations/{org_id}/roles/{role_id}", status_code=204)
def delete_role(org_id: str, role_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    role = db.get(AccessRole, role_id)
    if role is None or role.org_id != org_id:
        raise HTTPException(404, "Role unavailable")
    db.execute(update(Membership).where(Membership.access_role_id == role_id).values(access_role_id=None))
    name = role.name
    db.delete(role)
    audit(db, org_id, user_id, "role.deleted", role_id, name)
    db.commit()


# ——— devices ———

class DeviceRegistration(BaseModel):
    device_id: DeviceId


def owned_zone(db, org_id, zone_id):
    zone = db.scalar(select(Zone).join(Farm).where(Zone.id == zone_id, Farm.org_id == org_id))
    if zone is None:
        raise HTTPException(404, "Zone unavailable")
    return zone


@router.post("/organizations/{org_id}/zones/{zone_id}/devices", status_code=201)
def register_device(org_id: str, zone_id: str, data: DeviceRegistration, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    owned_zone(db, org_id, zone_id)
    if data.device_id in RESERVED_DEVICE_IDS:
        raise HTTPException(422, "That identifier is reserved")
    existing = db.get(Device, data.device_id)
    action = "device.registered"
    if existing is not None:
        owner = db.scalar(select(Farm.org_id).join(Zone).where(Zone.id == existing.zone_id))
        if owner != org_id or existing.active:
            # never reveal whether another organization uses the identifier
            raise HTTPException(409, "That device identifier is already registered")
        existing.zone_id, existing.active = zone_id, True
        action = "device.reactivated"
    else:
        db.add(Device(id=data.device_id, zone_id=zone_id))
    audit(db, org_id, user_id, action, data.device_id, data.device_id)
    db.commit()
    return {"id": data.device_id, "zone_id": zone_id, "active": True}


@router.get("/organizations/{org_id}/devices")
def all_devices(org_id: str, user_id: Identity, db: DB, response: Response):
    membership(db, user_id, org_id, admin=True)
    response.headers["Cache-Control"] = "no-store"
    rows = db.scalars(select(Device).join(Zone).join(Farm).where(Farm.org_id == org_id).order_by(Device.id))
    return [{"id": item.id, "zone_id": item.zone_id, "active": item.active} for item in rows]


@router.delete("/organizations/{org_id}/devices/{device_id}", status_code=204)
def deactivate_device(org_id: str, device_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    device = db.scalar(select(Device).join(Zone).join(Farm).where(Device.id == device_id, Farm.org_id == org_id))
    if device is None:
        raise HTTPException(404, "Device unavailable")
    if device.active:
        device.active = False   # the ingest worker rejects readings from inactive devices; history is kept
        audit(db, org_id, user_id, "device.deactivated", device_id, device_id)
        db.commit()
        if broker.configured():
            try:   # also cut the device off at the broker; the database flag above already blocks its readings
                broker.disable_device(device_id)
            except broker.BrokerError:
                logger.warning("Could not disable %s at the broker", device_id)


@router.post("/organizations/{org_id}/devices/{device_id}/credentials")
def issue_credentials(org_id: str, device_id: str, user_id: Identity, db: DB, response: Response):
    """Create or rotate the device's broker account. The password is returned once and is not stored anywhere."""
    membership(db, user_id, org_id, admin=True)
    device = db.scalar(select(Device).join(Zone).join(Farm).where(Device.id == device_id, Farm.org_id == org_id, Device.active.is_(True)))
    if device is None:
        raise HTTPException(404, "Device unavailable")
    if not broker.configured():
        raise HTTPException(503, "Automatic provisioning is not configured")
    password = broker.new_password()
    try:
        broker.issue_device_credentials(device_id, password)
    except broker.BrokerUnavailable:
        raise HTTPException(502, "The broker could not be reached") from None
    except broker.BrokerError:
        logger.exception("Broker refused credentials for %s", device_id)
        raise HTTPException(502, "The broker rejected the request") from None
    audit(db, org_id, user_id, "device.credentials_issued", device_id, device_id)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return {"device_id": device_id, "username": device_id, "password": password, **connection_details()}


def ca_certificate():
    """The broker's public CA certificate (not a secret). Devices need it to verify the broker."""
    try:
        return open(os.environ["MQTT_CA_FILE"], encoding="ascii").read().strip()
    except (KeyError, OSError, UnicodeDecodeError):
        return ""


def connection_details():
    return {
        "ca_certificate": ca_certificate(),
        "host": os.environ.get("MQTT_PUBLIC_HOST") or os.environ.get("MQTT_HOST") or "",
        "port": int(os.environ.get("MQTT_PUBLIC_PORT", "8883")),
        "telemetry_topic": "siqaya/v1/devices/{device_id}/telemetry",
        "protocol_version": 1,
    }


@router.get("/organizations/{org_id}/provisioning")
def provisioning(org_id: str, user_id: Identity, db: DB, response: Response):
    """Connection details a device needs. Credentials are issued separately and never stored here."""
    membership(db, user_id, org_id, admin=True)
    response.headers["Cache-Control"] = "no-store"
    return {**connection_details(), "automatic": broker.configured()}


# ——— notifications ———

@router.get("/organizations/{org_id}/notifications")
def notifications(org_id: str, user_id: Identity, db: DB, response: Response):
    """Device alerts that are open or still unacknowledged, plus devices that stopped reporting."""
    membership(db, user_id, org_id, "telemetry.read")
    response.headers["Cache-Control"] = "no-store"
    since = now() - timedelta(days=30)
    alerts = db.execute(select(DeviceAlert).join(Device, Device.id == DeviceAlert.device_id).join(Zone).join(Farm).where(
        Farm.org_id == org_id, Device.active.is_(True), DeviceAlert.opened_at >= since,
        or_(DeviceAlert.resolved_at.is_(None), DeviceAlert.acknowledged_at.is_(None)),
    ).order_by(DeviceAlert.opened_at.desc()).limit(20)).scalars().all()
    items = []
    for alert in alerts:
        info = describe_alert(alert)
        items.append({"id": alert.id, "type": "alert", "kind": alert.kind, "device_id": alert.device_id, "at": info["opened_at"],
                      "resolved": alert.resolved_at is not None, "acknowledged": alert.acknowledged_at is not None})
    last_seen = db.execute(select(Device.id, func.max(Reading.received_at)).join(Zone, Zone.id == Device.zone_id).join(Farm)
                           .join(Reading, Reading.device_id == Device.id).where(Farm.org_id == org_id, Device.active.is_(True))
                           .group_by(Device.id)).all()
    for device_id, seen in last_seen:
        seen = aware(seen)
        if seen < now() - OFFLINE_AFTER:
            items.append({"id": "offline:" + device_id, "type": "offline", "kind": "device_offline", "device_id": device_id,
                          "at": seen, "resolved": False, "acknowledged": False})
    items.sort(key=lambda item: item["at"], reverse=True)
    unread = sum(1 for item in items if not item["resolved"] or not item["acknowledged"])
    return {"items": items[:25], "attention": unread}


# ——— dashboard layout ———

class DashboardDefinition(BaseModel):
    order: list[Literal["kpis", "status", "trends", "alerts", "summary", "activity", "shortcuts"]] = Field(max_length=len(WIDGETS))
    hidden: list[Literal["kpis", "status", "trends", "alerts", "summary", "activity", "shortcuts"]] = Field(max_length=len(WIDGETS))
    hidden_kpis: list[Literal["soil_moisture", "air_temperature", "air_humidity", "water_temperature", "water_level", "light_intensity", "ph"]] = Field(max_length=len(KPI_KEYS))


def default_layout():
    return {"order": list(WIDGETS), "hidden": [], "hidden_kpis": []}


@router.get("/organizations/{org_id}/dashboard")
def get_dashboard(org_id: str, user_id: Identity, db: DB, response: Response):
    membership(db, user_id, org_id)
    response.headers["Cache-Control"] = "no-store"
    row = db.get(DashboardLayout, (user_id, org_id))
    return {"layout": row.layout if row else default_layout(), "default": row is None}


@router.put("/organizations/{org_id}/dashboard")
def save_dashboard(org_id: str, data: DashboardDefinition, user_id: Identity, db: DB):
    membership(db, user_id, org_id)
    if len(set(data.order)) != len(data.order) or len(set(data.hidden)) != len(data.hidden) or len(set(data.hidden_kpis)) != len(data.hidden_kpis):
        raise HTTPException(422, "Duplicate entries")
    order = data.order + [item for item in WIDGETS if item not in data.order]   # new widgets are never lost
    layout = {"order": order, "hidden": data.hidden, "hidden_kpis": data.hidden_kpis}
    row = db.get(DashboardLayout, (user_id, org_id))
    if row is None:
        db.add(DashboardLayout(user_id=user_id, org_id=org_id, layout=layout, updated_at=now()))
    else:
        row.layout, row.updated_at = layout, now()
    db.commit()
    return {"layout": layout, "default": False}


@router.delete("/organizations/{org_id}/dashboard", status_code=204)
def reset_dashboard(org_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id)
    db.execute(delete(DashboardLayout).where(DashboardLayout.user_id == user_id, DashboardLayout.org_id == org_id))
    db.commit()


# ——— remote control ———

from datetime import timedelta  # noqa: E402

from .demo_commands import FRESH_SECONDS, IN_FLIGHT, CommandRequest, describe  # noqa: E402
from .db import DemoCommand, Organization  # noqa: E402
from .main import create_demo_command, demo_command_history, device_readings  # noqa: E402


def device_status(latest):
    """What the latest reading says about remote control. Used by the API gates and shown by the workspace."""
    payload = (latest.payload or {}) if latest else {}
    configuration, irrigation = payload.get("configuration") or {}, payload.get("irrigation") or {}
    fresh = latest is not None and utc_timestamp(latest.received_at) >= now() - timedelta(seconds=FRESH_SECONDS)
    return {
        "simulator": payload.get("firmware_version") == "simulator",
        "fresh": fresh,
        "remote_enabled": configuration.get("remote_commands") is True,
        "blocked": irrigation.get("emergency_stop") is True or irrigation.get("persistent_fault") is True,
    }


@router.get("/organizations/{org_id}/devices/{device_id}/control")
def control_status(org_id: str, device_id: str, user_id: Identity, db: DB, response: Response):
    """Whether remote commands can be sent to this device right now, and why not."""
    membership(db, user_id, org_id, admin=True)
    latest = db.scalar(device_readings(org_id, device_id, user_id, db).limit(1))
    status = device_status(latest)
    busy = db.scalar(select(func.count()).select_from(DemoCommand).where(
        DemoCommand.device_id == device_id, DemoCommand.status.in_(IN_FLIGHT),
        DemoCommand.created_at > now() - timedelta(minutes=5)))
    response.headers["Cache-Control"] = "no-store"
    if db.get(Organization, org_id).demo:
        return {"mode": "simulator", **status, "busy": bool(busy), "can_pulse": status["fresh"] and not status["blocked"] and not busy}
    return {"mode": "device", **status, "busy": bool(busy),
            "can_pulse": status["fresh"] and status["remote_enabled"] and not status["blocked"] and not busy}


@router.post("/organizations/{org_id}/devices/{device_id}/commands", status_code=202)
def create_command(org_id: str, device_id: str, data: CommandRequest, user_id: Identity, db: DB):
    """Queue a pulse, stop or emergency stop. The device decides: its own safety rules can still refuse a pulse."""
    membership(db, user_id, org_id, admin=True)
    if db.get(Organization, org_id).demo:
        return create_demo_command(org_id, device_id, data, user_id, db)
    query = device_readings(org_id, device_id, user_id, db)
    existing = db.get(DemoCommand, str(data.id))
    if existing:
        if (existing.device_id, existing.kind, existing.duration_seconds) != (device_id, data.kind, data.duration_seconds):
            raise HTTPException(409, "Command identifier is already in use")
        return describe(existing)
    if data.duration_seconds is not None:
        raise HTTPException(422, "The pulse length is set by the device")
    latest = db.scalar(query.limit(1))
    status = device_status(latest)
    if latest is None or status["simulator"]:
        raise HTTPException(409, "A current device connection is required")
    if data.kind == "manual_pulse":
        if not status["fresh"]:
            raise HTTPException(409, "A current device connection is required")
        if not status["remote_enabled"]:
            raise HTTPException(409, "Remote control is switched off on this device")
        if status["blocked"]:
            raise HTTPException(409, "The device reports an emergency stop or a fault")
        if db.scalar(select(func.count()).select_from(DemoCommand).where(
                DemoCommand.device_id == device_id, DemoCommand.status.in_(IN_FLIGHT),
                DemoCommand.created_at > now() - timedelta(minutes=5))):
            raise HTTPException(409, "A command is already in progress")
    timestamp = now()
    command = DemoCommand(id=str(data.id), device_id=device_id, boot_id=latest.boot_id, kind=data.kind, duration_seconds=None,
                          created_at=timestamp, expires_at=timestamp + timedelta(seconds=FRESH_SECONDS))
    db.add(command)
    audit(db, org_id, user_id, "device.command_queued", command.id, f"{device_id}: {command.kind}")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Command identifier is already in use") from None
    return describe(command)


@router.get("/organizations/{org_id}/devices/{device_id}/commands")
def command_history(org_id: str, device_id: str, user_id: Identity, db: DB):
    membership(db, user_id, org_id, admin=True)
    if db.get(Organization, org_id).demo:
        return demo_command_history(org_id, device_id, user_id, db)
    device_readings(org_id, device_id, user_id, db)
    return [describe(command) for command in db.scalars(select(DemoCommand).where(
        DemoCommand.device_id == device_id).order_by(DemoCommand.created_at.desc(), DemoCommand.id.desc()).limit(20))]


# ——— self-service password reset ———

class ForgotPassword(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.get("/auth/features")
def auth_features():
    """What the sign-in pages may offer. Public and free of account data."""
    return {"email": mailer.configured()}


def send_reset_link(email: str):
    """Runs after the response, so the visitor cannot tell by timing whether the account exists."""
    from . import main as core   # looked up at call time, so the application's current database session is used
    with core.Session() as db:
        user = db.scalar(select(User).where(User.email == email))
        org_id = db.scalar(select(Membership.org_id).where(Membership.user_id == user.id).limit(1)) if user else None
        if user is None or org_id is None:
            return
        token = secrets.token_urlsafe(32)
        db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None)))
        db.add(PasswordReset(digest=digest(token), user_id=user.id, org_id=org_id, expires_at=now() + RESET_LIFETIME))
        audit_everywhere(db, user.id, "account.password_reset_requested", user.email)
        db.commit()
    mailer.send(email, *mailer.password_reset(f"{mailer.public_url()}/auth/reset-password#{token}"))


@router.post("/auth/forgot-password", status_code=204)
def forgot_password(data: ForgotPassword, db: DB, background: BackgroundTasks):
    """Always answers the same way, whether or not the address belongs to an account."""
    if not mailer.configured():
        raise HTTPException(503, "Password reset by email is not configured")
    email = data.email.strip().lower()
    key = throttle_key("forgot:" + email)
    if locked(db, key):
        return                      # quiet: a limit that answers differently would reveal that the account exists
    record_failure(db, key)         # every request counts, so five a quarter-hour at most per address
    db.commit()
    background.add_task(send_reset_link, email)
