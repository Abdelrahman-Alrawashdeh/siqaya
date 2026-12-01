from datetime import timedelta
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select, update

from .db import DemoCommand, Device, Farm, Organization, Reading, Zone, now
from .protocol import DeviceId
from .reports import utc_timestamp

Kind = Literal["manual_pulse", "stop", "emergency_stop"]
TERMINAL = ("COMPLETED", "REJECTED", "TIMED_OUT")
IN_FLIGHT = ("QUEUED", "DELIVERY_UNCONFIRMED", "DISPATCHED", "EXECUTING")
FRESH_SECONDS = 30


class CommandRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    kind: Kind
    duration_seconds: int | None = Field(default=None, ge=1, le=10, strict=True)

    @model_validator(mode="after")
    def validate_duration(self):
        # Simulators take a duration for pulses. Physical devices use their own fixed pulse, so the cloud sends none.
        if self.kind != "manual_pulse" and self.duration_seconds is not None:
            raise ValueError("Only manual pulses can have a duration")
        return self


class CommandMessage(CommandRequest):
    protocol_version: Literal[1]
    device_id: DeviceId
    boot_id: DeviceId
    expires_at: AwareDatetime


class Acknowledgment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    protocol_version: Literal[1]
    id: UUID
    device_id: DeviceId
    boot_id: DeviceId
    status: Literal["EXECUTING", "COMPLETED", "REJECTED"]
    reason: Literal[
        "INVALID_TARGET", "EXPIRED", "EMERGENCY_STOP", "PUMP_BUSY", "STOPPED",
        # reasons a physical device gives for refusing a pulse: its own safety rules decide
        "REMOTE_DISABLED", "PUMP_DISABLED", "STORAGE_ERROR", "RESET_REQUIRED", "FINISH_LEVEL_CALIBRATION",
        "CALIBRATE_WATER_LEVEL", "SOIL_SENSOR_ERROR", "LEVEL_SENSOR_ERROR", "LOW_WATER", "ACTIVE_SESSION",
        "WAIT_PROTECTION", "SYSTEM_BUSY", "SOIL_WET", "DAILY_LIMIT", "START_FAILED", "DEVICE_REFUSED",
    ] | None = None


def describe(command):
    return {
        "id": command.id, "kind": command.kind, "duration_seconds": command.duration_seconds,
        "status": command.status, "reason": command.reason, "created_at": utc_timestamp(command.created_at),
        "acknowledged_at": utc_timestamp(command.acknowledged_at) if command.acknowledged_at else None,
    }


def simulator_or_remote_ready(db, command):
    """Simulators always pass. A physical device must still report fresh telemetry with remote control enabled."""
    latest = db.scalar(select(Reading).where(Reading.device_id == command.device_id).order_by(
        Reading.received_at.desc(), Reading.id.desc()).limit(1))
    if latest is None:
        return False
    payload = latest.payload or {}
    if payload.get("firmware_version") == "simulator":
        return True
    return (utc_timestamp(latest.received_at) >= now() - timedelta(seconds=FRESH_SECONDS)
            and (payload.get("configuration") or {}).get("remote_commands") is True)


def claim(db):
    timestamp = now()
    db.execute(update(DemoCommand).where(
        DemoCommand.status.not_in(TERMINAL), DemoCommand.status != "EXECUTING",
        DemoCommand.expires_at < timestamp - timedelta(seconds=10),
    ).values(status="TIMED_OUT"))
    # a pulse that is running may finish well after its delivery window; give it a generous ceiling instead
    db.execute(update(DemoCommand).where(
        DemoCommand.status == "EXECUTING", DemoCommand.expires_at < timestamp - timedelta(minutes=10),
    ).values(status="TIMED_OUT"))
    active = select(Device.id).where(Device.active.is_(True))
    command = db.scalar(select(DemoCommand).where(
        DemoCommand.status == "QUEUED", DemoCommand.expires_at > timestamp, DemoCommand.device_id.in_(active),
    ).order_by((DemoCommand.kind == "emergency_stop").desc(),
               (DemoCommand.kind == "stop").desc(), DemoCommand.created_at).limit(1).with_for_update(skip_locked=True))
    if command is None:
        return None
    if command.kind == "manual_pulse" and not simulator_or_remote_ready(db, command):
        # second gate, checked when the command is about to leave: remote control may have been switched off meanwhile
        command.status, command.reason, command.acknowledged_at = "REJECTED", "REMOTE_DISABLED", timestamp
        return None
    command.status = "DELIVERY_UNCONFIRMED"
    return CommandMessage(
        protocol_version=1, id=UUID(command.id), device_id=command.device_id, boot_id=command.boot_id,
        kind=command.kind, duration_seconds=command.duration_seconds, expires_at=utc_timestamp(command.expires_at),
    )


def acknowledge(db, topic, payload):
    if len(payload) > 8192:
        raise ValueError("Acknowledgment exceeds size limit")
    ack = Acknowledgment.model_validate_json(payload)
    if topic != f"siqaya/v1/devices/{ack.device_id}/demo-ack":
        raise ValueError("Acknowledgment does not match topic")
    prior = ("DELIVERY_UNCONFIRMED", "DISPATCHED")
    if ack.status != "EXECUTING":
        prior += ("EXECUTING",)
    db.execute(update(DemoCommand).where(
        DemoCommand.id == str(ack.id), DemoCommand.device_id == ack.device_id,
        DemoCommand.boot_id == ack.boot_id, DemoCommand.status.in_(prior),
    ).values(status=ack.status, reason=ack.reason, acknowledged_at=now()))
