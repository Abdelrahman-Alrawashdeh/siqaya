import csv
import io
import json
from datetime import datetime, timedelta, timezone
from zipfile import ZipFile
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import live, main, worker
from app.db import AccessRole, Base, Device, Farm, Invitation, Membership, Organization, Reading, User, Zone, now


@pytest.fixture
def setup(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main, "Session", session)
    monkeypatch.setattr(worker, "Session", session)
    monkeypatch.setattr(live, "Session", session)
    monkeypatch.setattr(main, "secure_cookie", False)
    with session.begin() as db:
        db.add_all([
            Organization(id="alpha", name="Alpha", demo=True),
            Organization(id="beta", name="Beta", demo=False),
            User(id="admin", email="admin@example.test", password_hash=main.hasher.hash("local-test-password")),
            User(id="viewer", email="viewer@example.test", password_hash=main.hasher.hash("local-test-password")),
        ])
        db.add_all([
            Membership(user_id="admin", org_id="alpha", role="admin"),
            Membership(user_id="viewer", org_id="alpha", role="viewer"),
            Farm(id="farm-b", org_id="beta", name="Beta farm"),
            Farm(id="farm-a", org_id="alpha", name="Alpha farm"),
        ])
        db.add_all([Zone(id="zone-a", farm_id="farm-a", name="Alpha zone"),
                    Zone(id="zone-b", farm_id="farm-b", name="Beta zone")])
        db.add_all([Device(id="demo-1", zone_id="zone-a"), Device(id="live-1", zone_id="zone-b")])
    with TestClient(main.app) as client:
        yield client, session


def sign_in(client, email="admin@example.test", password="local-test-password"):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_demo_command_authorization_idempotency_and_terminal_ack(setup):
    client, session = setup
    path = "/api/v1/organizations/alpha/devices/demo-1/demo-commands"
    payload = {"id": str(uuid4()), "kind": "manual_pulse", "duration_seconds": 2}
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.post(path, json=payload).status_code == 404
    assert sign_in(client).status_code == 204
    assert client.post(path, json=payload).status_code == 409
    with session.begin() as db:
        db.add(Membership(user_id="admin", org_id="beta", role="admin"))
        db.add(Reading(device_id="demo-1", boot_id="demo-boot", sequence=1,
                       payload={"firmware_version": "simulator", "sensors": {}}))
    assert client.post(path.replace("alpha/devices/demo-1", "beta/devices/live-1"), json=payload).status_code == 404
    assert client.post(path, json={**payload, "duration_seconds": 11}).status_code == 422
    assert client.post(path, json=payload).status_code == 202
    assert client.post(path, json=payload).json()["id"] == payload["id"]
    assert client.post(path, json={**payload, "duration_seconds": 3}).status_code == 409
    command = worker.next_command()
    assert str(command.id) == payload["id"]
    assert worker.next_command() is None
    worker.published(command)
    ack = {"protocol_version": 1, "id": payload["id"], "device_id": "demo-1",
           "boot_id": "wrong-boot", "status": "COMPLETED"}
    topic = "siqaya/v1/devices/demo-1/demo-ack"
    worker.store_ack(topic, json.dumps(ack).encode())
    assert client.get(path).json()[0]["status"] == "DISPATCHED"
    ack["boot_id"] = "demo-boot"
    worker.store_ack(topic, json.dumps(ack).encode())
    worker.store_ack(topic, json.dumps({**ack, "status": "EXECUTING"}).encode())
    assert [row["status"] for row in client.get(path).json()] == ["COMPLETED"]


def test_session_login_and_revocation(setup):
    client, _ = setup
    assert client.get("/api/v1/me").status_code == 401
    assert sign_in(client, password="wrong").status_code == 401
    login = sign_in(client)
    assert login.status_code == 204
    assert "HttpOnly" in login.headers["Set-Cookie"]
    original = client.cookies.get(main.cookie_name)
    assert client.get("/api/v1/me").json()["organizations"][0]["id"] == "alpha"
    assert client.post("/api/v1/auth/logout").status_code == 204
    client.cookies.set(main.cookie_name, original)
    assert client.get("/api/v1/me").status_code == 401


def test_tenant_and_role_enforcement(setup):
    client, _ = setup
    assert sign_in(client).status_code == 204
    assert client.get("/api/v1/organizations/beta/inventory").status_code == 404
    assert client.get("/api/v1/organizations/alpha/devices/live-1/telemetry").status_code == 404
    assert client.post("/api/v1/organizations/alpha/farms/farm-b/zones", json={"name": "Denied"}).status_code == 404
    assert client.post("/api/v1/organizations/alpha/farms", json={"name": "Added"}).status_code == 201
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.get("/api/v1/organizations/alpha/inventory").status_code == 200
    assert client.post("/api/v1/organizations/alpha/farms", json={"name": "Denied"}).status_code == 404


def test_telemetry_binding_deduplication_and_demo_isolation(setup):
    client, session = setup
    payload = {
        "device_id": "demo-1", "boot_id": "boot-1", "protocol_version": 1,
        "firmware_version": "simulator", "sequence": 1, "uptime_ms": 100,
        "sensors": {"soil_moisture": 42, "soil_valid": True}, "irrigation": {},
    }
    topic = "siqaya/v1/devices/demo-1/telemetry"
    assert worker.ingest(topic, json.dumps(payload).encode())
    assert not worker.ingest(topic, json.dumps(payload).encode())
    with pytest.raises(ValueError):
        worker.ingest("siqaya/v1/devices/live-1/telemetry", json.dumps(payload).encode())
    payload["device_id"] = "live-1"
    with pytest.raises(ValueError):
        worker.ingest("siqaya/v1/devices/live-1/telemetry", json.dumps(payload).encode())
    with session() as db:
        assert len(list(db.scalars(select(Reading)))) == 1
    assert sign_in(client).status_code == 204
    history = client.get("/api/v1/organizations/alpha/devices/demo-1/telemetry")
    assert history.json()[0]["payload"]["sensors"]["soil_moisture"] == 42
    assert datetime.fromisoformat(history.json()[0]["received_at"]).utcoffset() == timedelta(0)
    export = client.get("/api/v1/organizations/alpha/devices/demo-1/telemetry.csv")
    assert export.status_code == 200 and "42" in export.text
    assert client.get("/api/v1/organizations/alpha/devices/live-1/telemetry.csv").status_code == 404


def test_telemetry_report_formats_dates_and_tenant_isolation(setup):
    client, session = setup
    path = "/api/v1/organizations/alpha/devices/demo-1/telemetry"
    with session.begin() as db:
        for day, value, valid in [(20, 95, True), (21, 42, True), (22, 77, False), (23, 83, True)]:
            db.add(Reading(device_id="demo-1", boot_id="report", sequence=day,
                           received_at=datetime(2026, 11, day, tzinfo=timezone.utc),
                           payload={"sensors": {"soil_moisture": value, "soil_valid": valid}}))
    assert client.get(path + ".pdf").status_code == 401
    assert sign_in(client).status_code == 204
    params = {"start": "2026-11-21T03:00:00+03:00", "end": "2026-11-23T00:00:00Z"}
    csv_export = client.get(path + ".csv", params=params)
    assert csv_export.status_code == 200
    rows = list(csv.DictReader(io.StringIO(csv_export.text)))
    assert [row["soil_moisture"] for row in rows] == ["", "42"]
    assert csv_export.headers["X-SIQAYA-Report-Truncated"] == "false"
    excel = client.get(path + ".xlsx", params=params)
    assert excel.status_code == 200
    assert excel.headers["Content-Disposition"].endswith('siqaya-telemetry.xlsx"')
    with ZipFile(io.BytesIO(excel.content)) as workbook:
        assert workbook.testzip() is None
        sheet = workbook.read("xl/worksheets/sheet1.xml")
        assert b'<c r="B3"><v>42</v></c>' in sheet
        assert b'<c r="B2"' not in sheet
    pdf = client.get(path + ".pdf", params=params)
    assert pdf.status_code == 200
    assert pdf.headers["Content-Type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-") and pdf.content.rstrip().endswith(b"%%EOF")
    assert client.get(path + ".csv", params={"start": "2026-11-21T00:00:00"}).status_code == 422
    assert client.get(path + ".csv", params={"start": params["end"], "end": params["start"]}).status_code == 422
    for extension in (".csv", ".xlsx", ".pdf"):
        assert client.get(path.replace("demo-1", "live-1") + extension).status_code == 404


def test_analytics_preserves_empty_buckets_and_excludes_invalid_values(setup, monkeypatch):
    client, session = setup
    path = "/api/v1/organizations/alpha/devices/demo-1/analytics"
    base = datetime(2026, 11, 24, 12, tzinfo=timezone.utc)
    monkeypatch.setattr(main, "now", lambda: base)
    assert sign_in(client).status_code == 204
    with session.begin() as db:
        for sequence, delta, value, valid in [(1, -90, 20, True), (2, -80, 30, True), (3, -75, 90, False),
                                               (4, -150, 40, True), (5, -2000, 1, True)]:
            db.add(Reading(device_id="demo-1", boot_id="analysis", sequence=sequence,
                           received_at=base + timedelta(minutes=delta),
                           payload={"sensors": {"soil_moisture": value, "soil_valid": valid}}))
    result = client.get(path, params={"field": "soil_moisture", "hours": 24})
    assert result.status_code == 200
    buckets = result.json()["buckets"]
    assert len(buckets) == 24
    assert [(row["count"], row["minimum"], row["mean"], row["maximum"]) for row in buckets[-4:]] == [
        (1, 40, 40, 40), (2, 20, 25, 30), (0, None, None, None), (0, None, None, None),
    ]
    assert client.get(path, params={"hours": "220"}).status_code == 422
    assert client.get(path, params={"field": "absent"}).status_code == 422
    assert client.get(path.replace("demo-1", "live-1")).status_code == 404
    assert len(client.get(path, params={"hours": 168}).json()["buckets"]) == 7


def test_device_alert_episodes_acknowledgment_and_old_telemetry(setup):
    client, _ = setup
    path = "/api/v1/organizations/alpha/devices/demo-1/alerts"
    topic = "siqaya/v1/devices/demo-1/telemetry"

    def publish(boot, sequence, **irrigation):
        payload = {"protocol_version": 1, "device_id": "demo-1", "firmware_version": "simulator",
                   "boot_id": boot, "sequence": sequence, "uptime_ms": sequence * 100,
                   "sensors": {}, "irrigation": irrigation}
        assert worker.ingest(topic, json.dumps(payload).encode())

    publish("old", 6, emergency_stop=True)
    publish("old", 7, emergency_stop=True)
    publish("old", 5, emergency_stop=False)
    assert sign_in(client).status_code == 204
    alerts = client.get(path).json()
    assert len(alerts) == 1 and alerts[0]["resolved_at"] is None
    alert_id = alerts[0]["id"]
    ack = f"{path}/{alert_id}/acknowledge"
    assert client.post(ack).status_code == 204
    assert client.post(ack).status_code == 204
    assert client.get(path).json()[0]["acknowledged_at"] is not None
    assert len(client.get("/api/v1/organizations/alpha/audit-events").json()["events"]) == 1
    publish("new", 1, emergency_stop=False)
    publish("old", 8, emergency_stop=True)
    assert client.get(path).json()[0]["resolved_at"] is not None
    publish("new", 2, emergency_stop=True, persistent_fault=True)
    alerts = client.get(path).json()
    assert len(alerts) == 3 and {item["kind"] for item in alerts[:2]} == {"emergency_stop", "persistent_fault"}
    assert client.get(path.replace("demo-1", "live-1")).status_code == 404
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.get(path).status_code == 200
    assert client.post(ack).status_code == 404


def test_audit_records_successful_changes_and_is_admin_only(setup):
    client, _ = setup
    path = "/api/v1/organizations/alpha"
    assert client.get(path + "/audit-events").status_code == 401
    assert sign_in(client).status_code == 204
    assert client.post(path + "/farms/farm-b/zones", json={"name": "Denied"}).status_code == 404
    farm = client.post(path + "/farms", json={"name": "North farm"}).json()
    zone = client.post(f"{path}/farms/{farm['id']}/zones", json={"name": "Greenhouse"}).json()
    first = client.get(path + "/audit-events", params={"limit": 1}).json()
    assert [(event["action"], event["resource_id"], event["actor_email"]) for event in first["events"]] == [
        ("zone.created", zone["id"], "admin@example.test"),
    ]
    second = client.get(path + "/audit-events", params={"before": first["next_before"]}).json()
    assert [(event["action"], event["resource_id"]) for event in second["events"]] == [("farm.created", farm["id"])]
    assert second["next_before"] is None
    assert client.get("/api/v1/organizations/beta/audit-events").status_code == 404
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.get(path + "/audit-events").status_code == 404


def test_custom_role_enforced_for_existing_session_and_tenant(setup):
    client, session = setup
    path = "/api/v1/organizations/alpha"
    assignment = path + "/members/viewer/role"
    with session.begin() as db:
        db.add(AccessRole(id="other-role", org_id="beta", name="Other role", permissions=["audit.read"]))
    assert sign_in(client, "viewer@example.test").status_code == 204
    viewer_token = client.cookies.get(main.cookie_name)
    assert live.authorize(main.digest(viewer_token), "alpha", "demo-1")

    client.cookies.clear()
    assert sign_in(client).status_code == 204
    admin_token = client.cookies.get(main.cookie_name)
    assert client.put(assignment, json={"role_id": "other-role"}).status_code == 404
    assert client.put(path + "/roles/other-role", json={"name": "Denied", "permissions": ["audit.read"]}).status_code == 404
    assert client.post(path + "/roles", json={"name": "Invalid", "permissions": ["inventory.write"]}).status_code == 422
    definition = {"name": "Auditor", "permissions": ["audit.read"]}
    response = client.post(path + "/roles", json=definition)
    assert response.status_code == 201
    role = response.json()["id"]
    assert client.post(path + "/roles", json=definition).status_code == 409
    assert client.put(path + "/members/admin/role", json={"role_id": role}).status_code == 409
    assert client.put(assignment, json={"role_id": role}).status_code == 204
    assert client.put(assignment, json={"role_id": role}).status_code == 204
    client.cookies.clear()
    client.cookies.set(main.cookie_name, viewer_token)
    assert client.get("/api/v1/me").json()["organizations"][0]["permissions"] == ["audit.read"]
    assert client.get(path + "/inventory").status_code == 404
    assert client.get(path + "/devices/demo-1/telemetry.csv").status_code == 404
    assert not live.authorize(main.digest(viewer_token), "alpha", "demo-1")
    assert client.get(path + "/access").status_code == 404
    assert client.post(path + "/roles", json=definition).status_code == 404
    assert client.get("/api/v1/organizations/beta/audit-events").status_code == 404
    events = client.get(path + "/audit-events").json()["events"]
    assert [event["action"] for event in events] == ["role.assigned", "role.created"]
    client.cookies.clear()
    client.cookies.set(main.cookie_name, admin_token)
    updated = {"name": "Telemetry operator", "permissions": ["telemetry.read"]}
    assert client.put(path + f"/roles/{role}", json=updated).status_code == 200
    assert live.authorize(main.digest(viewer_token), "alpha", "demo-1")
    assert client.get(path + "/audit-events").json()["events"][0]["action"] == "role.updated"
    client.cookies.clear()
    client.cookies.set(main.cookie_name, viewer_token)
    assert client.get(path + "/inventory").json() == {"farms": [], "zones": [], "devices": [{"id": "demo-1"}]}
    assert client.get(path + "/audit-events").status_code == 404
    client.cookies.clear()
    client.cookies.set(main.cookie_name, admin_token)
    assert client.put(assignment, json={"role_id": None}).status_code == 204
    assert live.authorize(main.digest(viewer_token), "alpha", "demo-1")


def test_new_invitation_is_tenant_scoped_expiring_and_single_use(setup):
    client, session = setup
    invitations = "/api/v1/organizations/alpha/invitations"
    accept = "/api/v1/auth/accept-invitation"
    email = "invited@example.test"
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.post(invitations, json={"email": email}).status_code == 404
    assert sign_in(client).status_code == 204
    assert client.post(invitations.replace("alpha", "beta"), json={"email": email}).status_code == 404
    assert client.post(invitations, json={"email": "viewer@example.test"}).status_code == 409
    old_token = client.post(invitations, json={"email": email}).json()["token"]
    with session.begin() as db:
        old = db.scalar(select(Invitation).where(Invitation.digest == main.digest(old_token)))
        old.expires_at = now() - timedelta(seconds=1)
    response = client.post(invitations, json={"email": email.upper()})
    assert response.status_code == 201 and response.headers["Cache-Control"] == "no-store"
    token = response.json()["token"]
    client.cookies.clear()
    assert client.post(accept, json={"token": old_token, "password": "a-strong-local-test-password"}).status_code == 404
    assert client.post(accept, json={"token": token}).status_code == 422
    payload = {"token": token, "password": "a-strong-local-test-password"}
    assert client.post(accept, json=payload).status_code == 204
    assert client.post(accept, json=payload).status_code == 404
    assert sign_in(client, email, payload["password"]).status_code == 204
    assert [(org["id"], org["role"]) for org in client.get("/api/v1/me").json()["organizations"]] == [("alpha", "viewer")]


def test_existing_account_must_authenticate_to_accept_invitation(setup):
    client, session = setup
    with session.begin() as db:
        db.add(Membership(user_id="admin", org_id="beta", role="admin"))
    assert sign_in(client).status_code == 204
    response = client.post("/api/v1/organizations/beta/invitations", json={"email": "viewer@example.test"})
    input_data = {"token": response.json()["token"]}
    accept = "/api/v1/auth/accept-invitation"
    assert client.post(accept, json={**input_data, "password": "cannot-replace-existing"}).status_code == 401
    assert sign_in(client, "viewer@example.test").status_code == 204
    assert client.post(accept, json=input_data).status_code == 204
    assert {org["id"] for org in client.get("/api/v1/me").json()["organizations"]} == {"alpha", "beta"}
