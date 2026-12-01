"""Remote control of physical devices: every gate, both directions, and the second check when a command leaves."""
import json
from datetime import timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import live, main, worker
from app.db import AuditEvent, Base, DemoCommand, Device, Farm, Membership, Organization, Reading, User, Zone, now

PASSWORD = "local-test-password"
COMMANDS = "/api/v1/organizations/beta/devices/live-1/commands"
CONTROL = "/api/v1/organizations/beta/devices/live-1/control"
ACK_TOPIC = "siqaya/v1/devices/live-1/demo-ack"
sequence = [0]


@pytest.fixture
def setup(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(engine, expire_on_commit=False)
    for module in (main, worker, live):
        monkeypatch.setattr(module, "Session", session)
    monkeypatch.setattr(main, "secure_cookie", False)
    with session.begin() as db:
        db.add_all([
            Organization(id="alpha", name="Alpha", demo=True), Organization(id="beta", name="Beta", demo=False),
            User(id="admin", email="admin@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="viewer", email="viewer@example.test", password_hash=main.hasher.hash(PASSWORD)),
        ])
        db.add_all([
            Membership(user_id="admin", org_id="beta", role="admin"), Membership(user_id="admin", org_id="alpha", role="admin"),
            Membership(user_id="viewer", org_id="beta", role="viewer"),
            Farm(id="farm-a", org_id="alpha", name="Alpha farm"), Farm(id="farm-b", org_id="beta", name="Beta farm"),
        ])
        db.add_all([Zone(id="zone-a", farm_id="farm-a", name="A"), Zone(id="zone-b", farm_id="farm-b", name="B")])
        db.add_all([Device(id="demo-1", zone_id="zone-a"), Device(id="live-1", zone_id="zone-b")])
    with TestClient(main.app) as client:
        client.post("/api/v1/auth/login", json={"email": "admin@example.test", "password": PASSWORD})
        yield client, session


def reading(session, *, remote=True, age=2, firmware="14.1.0-dev", emergency=False, fault=False, boot="boot-9"):
    sequence[0] += 1
    with session.begin() as db:
        db.add(Reading(device_id="live-1", boot_id=boot, sequence=sequence[0], received_at=now() - timedelta(seconds=age), payload={
            "firmware_version": firmware, "configuration": {"remote_commands": remote},
            "irrigation": {"state": "MONITOR", "emergency_stop": emergency, "persistent_fault": fault}}))


def pulse():
    return {"id": str(uuid4()), "kind": "manual_pulse"}


def stop_request(kind="stop"):
    return {"id": str(uuid4()), "kind": kind}


def acknowledge(request_id, status, reason=None, boot="boot-9"):
    worker.store_ack(ACK_TOPIC, json.dumps({"protocol_version": 1, "id": request_id, "device_id": "live-1", "boot_id": boot,
                                             "status": status, "reason": reason}).encode())


def test_a_pulse_reaches_a_physical_device_without_a_cloud_chosen_duration(setup):
    client, session = setup
    reading(session)
    request = pulse()
    queued = client.post(COMMANDS, json=request)
    assert queued.status_code == 202 and queued.json()["duration_seconds"] is None
    assert client.post(COMMANDS, json=request).json()["id"] == request["id"]            # idempotent
    with session() as db:
        assert "device.command_queued" in [e.action for e in db.scalars(select(AuditEvent).where(AuditEvent.org_id == "beta"))]
    message = worker.next_command()
    assert str(message.id) == request["id"] and message.kind == "manual_pulse"
    assert message.duration_seconds is None and message.boot_id == "boot-9"
    assert client.get(COMMANDS).json()[0]["status"] == "DELIVERY_UNCONFIRMED"


def test_a_pulse_is_refused_unless_every_gate_is_open(setup):
    client, session = setup
    assert client.post(COMMANDS, json=pulse()).status_code == 409                          # no reading at all
    reading(session, remote=False)
    assert "switched off" in client.post(COMMANDS, json=pulse()).json()["detail"]          # remote control is off at the device
    reading(session, remote=True, age=120)
    assert client.post(COMMANDS, json=pulse()).status_code == 409                          # stale
    reading(session, firmware="simulator")
    assert client.post(COMMANDS, json=pulse()).status_code == 409                          # a simulator cannot pose as a device
    reading(session, emergency=True)
    assert "emergency stop" in client.post(COMMANDS, json=pulse()).json()["detail"]
    reading(session, fault=True)
    assert client.post(COMMANDS, json=pulse()).status_code == 409
    reading(session)
    assert client.post(COMMANDS, json={**pulse(), "duration_seconds": 5}).status_code == 422   # the cloud cannot choose a length
    assert client.post(COMMANDS, json=pulse()).status_code == 202
    assert client.post(COMMANDS, json=pulse()).status_code == 409                              # one command in flight at a time


def test_stop_and_emergency_stop_always_go_through(setup):
    client, session = setup
    reading(session, remote=False, emergency=True, age=90)      # disabled, faulted and stale: stopping is still allowed
    assert client.post(COMMANDS, json=stop_request("stop")).status_code == 202
    assert client.post(COMMANDS, json=stop_request("emergency_stop")).status_code == 202
    assert client.post(COMMANDS, json={**stop_request(), "duration_seconds": 3}).status_code == 422
    assert worker.next_command().kind == "emergency_stop"                  # the most urgent command leaves first


def test_remote_commands_are_admin_only_and_isolated(setup):
    client, session = setup
    reading(session)
    assert client.post("/api/v1/organizations/beta/devices/demo-1/commands", json=pulse()).status_code == 404   # another org's device
    viewer = TestClient(main.app)
    viewer.post("/api/v1/auth/login", json={"email": "viewer@example.test", "password": PASSWORD})
    assert viewer.post(COMMANDS, json=pulse()).status_code == 404
    assert viewer.get(COMMANDS).status_code == 404 and viewer.get(CONTROL).status_code == 404


def test_remote_control_is_checked_again_when_the_command_leaves(setup):
    client, session = setup
    reading(session)
    assert client.post(COMMANDS, json=pulse()).status_code == 202
    reading(session, remote=False)                                         # switched off at the device in between
    assert worker.next_command() is None
    row = client.get(COMMANDS).json()[0]
    assert row["status"] == "REJECTED" and row["reason"] == "REMOTE_DISABLED"


def test_device_acknowledgments_and_refusal_reasons(setup):
    client, session = setup
    reading(session)
    first = pulse()
    client.post(COMMANDS, json=first)
    worker.published(worker.next_command())
    acknowledge(first["id"], "EXECUTING")
    assert client.get(COMMANDS).json()[0]["status"] == "EXECUTING"
    acknowledge(first["id"], "COMPLETED")
    assert client.get(COMMANDS).json()[0]["status"] == "COMPLETED"
    second = pulse()
    client.post(COMMANDS, json=second)
    worker.published(worker.next_command())
    acknowledge(second["id"], "REJECTED", "SOIL_WET")                      # the device's own safety rule said no
    assert client.get(COMMANDS).json()[0]["reason"] == "SOIL_WET"
    third = pulse()
    client.post(COMMANDS, json=third)
    worker.published(worker.next_command())
    with pytest.raises(ValueError):                                        # unknown reasons are refused outright (the worker logs and drops them)
        acknowledge(third["id"], "REJECTED", "MADE_UP_REASON")
    assert client.get(COMMANDS).json()[0]["status"] == "DISPATCHED"
    acknowledge(third["id"], "REJECTED", "DEVICE_REFUSED", boot="another-boot")
    assert client.get(COMMANDS).json()[0]["status"] == "DISPATCHED"        # an acknowledgment from another boot is ignored


def test_a_running_pulse_is_not_timed_out_after_its_delivery_window(setup):
    client, session = setup
    reading(session)
    client.post(COMMANDS, json=pulse())
    worker.published(worker.next_command())
    with session.begin() as db:
        command = db.scalar(select(DemoCommand))
        command.status, command.expires_at = "EXECUTING", now() - timedelta(minutes=2)
    worker.next_command()
    assert client.get(COMMANDS).json()[0]["status"] == "EXECUTING"
    with session.begin() as db:
        db.scalar(select(DemoCommand)).expires_at = now() - timedelta(minutes=11)
    worker.next_command()
    assert client.get(COMMANDS).json()[0]["status"] == "TIMED_OUT"        # but never forever


def test_control_status_explains_why_a_pulse_is_unavailable(setup):
    client, session = setup
    reading(session, remote=False)
    status = client.get(CONTROL).json()
    assert status["mode"] == "device" and status["fresh"] and not status["remote_enabled"] and not status["can_pulse"]
    reading(session, remote=True)
    assert client.get(CONTROL).json()["can_pulse"] is True
    client.post(COMMANDS, json=pulse())
    assert client.get(CONTROL).json()["busy"] is True and client.get(CONTROL).json()["can_pulse"] is False


def test_simulator_pulses_still_require_a_duration(setup):
    client, session = setup
    with session.begin() as db:
        db.add(Reading(device_id="demo-1", boot_id="demo-boot", sequence=1, payload={"firmware_version": "simulator", "sensors": {}}))
    path = "/api/v1/organizations/alpha/devices/demo-1/commands"
    assert client.post(path, json=pulse()).status_code == 422
    assert client.post(path, json={**pulse(), "duration_seconds": 3}).status_code == 202
    assert client.post(path.replace("commands", "demo-commands"), json=pulse()).status_code == 422
