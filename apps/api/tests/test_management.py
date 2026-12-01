from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import live, main, worker
from app.db import (AccessRole, AuditEvent, Base, Device, DeviceAlert, Farm, LoginThrottle, Membership, Organization,
                    PasswordReset, Reading, User, Zone, now)

PASSWORD = "local-test-password"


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
            Organization(id="alpha", name="Alpha", demo=True), Organization(id="beta", name="Beta"),
            User(id="admin", email="admin@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="admin2", email="admin2@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="viewer", email="viewer@example.test", password_hash=main.hasher.hash(PASSWORD)),
            User(id="shared", email="shared@example.test", password_hash=main.hasher.hash(PASSWORD)),
        ])
        db.add_all([
            Membership(user_id="admin", org_id="alpha", role="admin"), Membership(user_id="admin2", org_id="alpha", role="admin"),
            Membership(user_id="viewer", org_id="alpha", role="viewer"),
            Membership(user_id="shared", org_id="alpha", role="viewer"), Membership(user_id="shared", org_id="beta", role="viewer"),
            Farm(id="farm-a", org_id="alpha", name="Alpha farm"), Farm(id="farm-b", org_id="beta", name="Beta farm"),
        ])
        db.add_all([Zone(id="zone-a", farm_id="farm-a", name="Alpha zone"), Zone(id="zone-b", farm_id="farm-b", name="Beta zone")])
        db.add_all([Device(id="demo-1", zone_id="zone-a"), Device(id="live-1", zone_id="zone-b")])
    with TestClient(main.app) as client:
        yield client, session


def sign_in(client, email="admin@example.test", password=PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def other_client():
    return TestClient(main.app)


def actions(session, org="alpha"):
    with session() as db:
        return [event.action for event in db.scalars(select(AuditEvent).where(AuditEvent.org_id == org).order_by(AuditEvent.id))]


# ——— sign-in throttling ———

def test_repeated_failures_lock_the_account_and_unknown_emails(setup):
    client, _ = setup
    for _ in range(5):
        assert sign_in(client, password="wrong-password").status_code == 401
    locked = sign_in(client)   # the correct password is refused while locked
    assert locked.status_code == 429 and locked.headers["Retry-After"]
    for _ in range(5):
        assert sign_in(client, "ghost@example.test", "wrong-password").status_code == 401
    assert sign_in(client, "ghost@example.test", "wrong-password").status_code == 429   # no account-existence oracle


def test_success_clears_earlier_failures(setup):
    client, session = setup
    for _ in range(4):
        sign_in(client, password="wrong-password")
    assert sign_in(client).status_code == 204
    with session() as db:
        assert db.scalar(select(LoginThrottle)) is None


def test_lock_expires(setup):
    client, session = setup
    for _ in range(5):
        sign_in(client, password="wrong-password")
    with session.begin() as db:
        db.scalar(select(LoginThrottle)).locked_until = now() - timedelta(seconds=1)
    assert sign_in(client).status_code == 204


# ——— account passwords ———

def test_change_password_revokes_other_sessions_and_is_audited(setup):
    client, session = setup
    assert sign_in(client).status_code == 204
    elsewhere = other_client()
    assert sign_in(elsewhere).status_code == 204
    path = "/api/v1/auth/change-password"
    assert client.post(path, json={"current_password": "nope-nope-nope", "new_password": "a-brand-new-password"}).status_code == 403
    assert client.post(path, json={"current_password": PASSWORD, "new_password": "short"}).status_code == 422
    assert client.post(path, json={"current_password": PASSWORD, "new_password": PASSWORD}).status_code == 422
    assert client.post(path, json={"current_password": PASSWORD, "new_password": "a-brand-new-password"}).status_code == 204
    assert client.get("/api/v1/me").status_code == 200        # this browser stays signed in
    assert elsewhere.get("/api/v1/me").status_code == 401       # every other one is signed out
    assert sign_in(other_client(), password=PASSWORD).status_code == 401
    assert sign_in(other_client(), password="a-brand-new-password").status_code == 204
    assert "account.password_changed" in actions(session)


def test_change_password_requires_a_session(setup):
    client, _ = setup
    body = {"current_password": PASSWORD, "new_password": "a-brand-new-password"}
    assert client.post("/api/v1/auth/change-password", json=body).status_code == 401


def test_wrong_current_password_is_throttled(setup):
    client, _ = setup
    sign_in(client)
    body = {"current_password": "wrong-wrong-wrong", "new_password": "a-brand-new-password"}
    for _ in range(5):
        assert client.post("/api/v1/auth/change-password", json=body).status_code == 403
    assert client.post("/api/v1/auth/change-password", json={**body, "current_password": PASSWORD}).status_code == 429


def test_logout_all_ends_every_session(setup):
    client, _ = setup
    sign_in(client)
    elsewhere = other_client()
    sign_in(elsewhere)
    assert client.post("/api/v1/auth/logout-all").status_code == 204
    assert client.get("/api/v1/me").status_code == 401 and elsewhere.get("/api/v1/me").status_code == 401


def test_admin_issued_reset_link_is_single_use(setup):
    client, session = setup
    sign_in(client)
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    link = client.post("/api/v1/organizations/alpha/members/viewer/password-reset")
    assert link.status_code == 201 and link.headers["Cache-Control"] == "no-store"
    token = link.json()["token"]
    anonymous = other_client()
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "short"}).status_code == 422
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "reset-by-the-owner"}).status_code == 204
    assert anonymous.post("/api/v1/auth/reset-password", json={"token": token, "password": "reset-again-please"}).status_code == 404
    assert viewer.get("/api/v1/me").status_code == 401          # old sessions end
    assert sign_in(other_client(), "viewer@example.test").status_code == 401
    assert sign_in(other_client(), "viewer@example.test", "reset-by-the-owner").status_code == 204
    assert "account.password_reset" in actions(session)


def test_reset_link_guards(setup):
    client, session = setup
    sign_in(client)
    assert client.post("/api/v1/organizations/alpha/members/admin/password-reset").status_code == 409      # not for yourself
    assert client.post("/api/v1/organizations/alpha/members/shared/password-reset").status_code == 409     # account also in another org
    assert client.post("/api/v1/organizations/alpha/members/ghost/password-reset").status_code == 404
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    assert viewer.post("/api/v1/organizations/alpha/members/admin2/password-reset").status_code == 404     # not an administrator
    token = client.post("/api/v1/organizations/alpha/members/viewer/password-reset").json()["token"]
    with session.begin() as db:
        db.scalar(select(PasswordReset)).expires_at = now() - timedelta(minutes=1)
    body = {"token": token, "password": "reset-by-the-owner"}
    assert other_client().post("/api/v1/auth/reset-password", json=body).status_code == 404
    assert other_client().post("/api/v1/auth/reset-password", json={**body, "token": "x" * 43}).status_code == 404


# ——— members, invitations, roles ———

def test_member_roles_and_the_last_administrator(setup):
    client, session = setup
    sign_in(client)
    assert client.put("/api/v1/organizations/alpha/members/viewer/access", json={"role": "admin"}).status_code == 204
    with session() as db:
        assert db.get(Membership, ("viewer", "alpha")).role == "admin"
    assert client.put("/api/v1/organizations/alpha/members/viewer/access", json={"role": "boss"}).status_code == 422
    assert client.put("/api/v1/organizations/alpha/members/ghost/access", json={"role": "viewer"}).status_code == 404
    for member in ("viewer", "admin2"):
        assert client.put(f"/api/v1/organizations/alpha/members/{member}/access", json={"role": "viewer"}).status_code == 204
    # "admin" is now the only administrator and cannot demote itself
    assert client.put("/api/v1/organizations/alpha/members/admin/access", json={"role": "viewer"}).status_code == 409
    assert "member.role_changed" in actions(session)


def test_promoting_clears_a_custom_role(setup):
    client, session = setup
    sign_in(client)
    role = client.post("/api/v1/organizations/alpha/roles", json={"name": "Auditor", "permissions": ["audit.read"]}).json()
    client.put("/api/v1/organizations/alpha/members/viewer/role", json={"role_id": role["id"]})
    client.put("/api/v1/organizations/alpha/members/viewer/access", json={"role": "admin"})
    with session() as db:
        assert db.get(Membership, ("viewer", "alpha")).access_role_id is None


def test_removing_members(setup):
    client, session = setup
    sign_in(client)
    assert client.delete("/api/v1/organizations/alpha/members/admin").status_code == 409        # not yourself
    assert client.delete("/api/v1/organizations/alpha/members/ghost").status_code == 404
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    assert viewer.get("/api/v1/organizations/alpha/inventory").status_code == 200
    assert client.delete("/api/v1/organizations/alpha/members/viewer").status_code == 204
    assert viewer.get("/api/v1/organizations/alpha/inventory").status_code == 404                # access ends immediately
    assert client.delete("/api/v1/organizations/alpha/members/admin2").status_code == 204        # another administrator may go
    removed = other_client()
    sign_in(removed, "admin2@example.test")
    assert removed.get("/api/v1/organizations/alpha/access").status_code == 404
    assert actions(session).count("member.removed") == 2
    with session() as db:
        assert db.get(User, "viewer") is not None      # the account itself survives; only the membership goes


def test_the_last_administrator_cannot_be_removed_by_a_viewer_or_by_itself(setup):
    client, _ = setup
    sign_in(client)
    client.delete("/api/v1/organizations/alpha/members/admin2")
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    assert viewer.delete("/api/v1/organizations/alpha/members/admin").status_code == 404     # a viewer cannot manage members
    assert client.delete("/api/v1/organizations/alpha/members/admin").status_code == 409


def test_pending_invitations_can_be_listed_and_revoked(setup):
    client, session = setup
    sign_in(client)
    created = client.post("/api/v1/organizations/alpha/invitations", json={"email": "new@example.test"}).json()
    pending = client.get("/api/v1/organizations/alpha/invitations").json()
    assert [item["email"] for item in pending] == ["new@example.test"]
    assert client.delete(f"/api/v1/organizations/alpha/invitations/{pending[0]['id']}").status_code == 204
    assert client.get("/api/v1/organizations/alpha/invitations").json() == []
    assert client.delete(f"/api/v1/organizations/alpha/invitations/{pending[0]['id']}").status_code == 404
    gone = other_client().post("/api/v1/auth/accept-invitation", json={"token": created["token"], "password": "a-valid-password-123"})
    assert gone.status_code == 404
    assert "invitation.revoked" in actions(session)
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    assert viewer.get("/api/v1/organizations/alpha/invitations").status_code == 404


def test_deleting_a_role_returns_members_to_viewer(setup):
    client, session = setup
    sign_in(client)
    role = client.post("/api/v1/organizations/alpha/roles", json={"name": "Auditor", "permissions": ["audit.read"]}).json()
    client.put("/api/v1/organizations/alpha/members/viewer/role", json={"role_id": role["id"]})
    assert client.delete(f"/api/v1/organizations/alpha/roles/{role['id']}").status_code == 204
    with session() as db:
        assert db.get(Membership, ("viewer", "alpha")).access_role_id is None
        assert db.get(AccessRole, role["id"]) is None
    assert client.delete(f"/api/v1/organizations/alpha/roles/{role['id']}").status_code == 404
    assert "role.deleted" in actions(session)


# ——— devices ———

def device_ids(client):
    return [item["id"] for item in client.get("/api/v1/organizations/alpha/inventory").json()["devices"]]


def test_register_and_deactivate_devices(setup):
    client, session = setup
    sign_in(client)
    path = "/api/v1/organizations/alpha/zones/zone-a/devices"
    created = client.post(path, json={"device_id": "esp32-field-01"})
    assert created.status_code == 201 and created.json()["active"] is True
    assert "esp32-field-01" in device_ids(client)
    assert client.post(path, json={"device_id": "esp32-field-01"}).status_code == 409           # already registered
    assert client.post(path, json={"device_id": "live-1"}).status_code == 409                    # another org's: same answer
    assert client.post(path, json={"device_id": "ingest-worker"}).status_code == 422             # reserved for the broker worker
    assert client.post(path, json={"device_id": "bad id!"}).status_code == 422
    assert client.post("/api/v1/organizations/alpha/zones/zone-b/devices", json={"device_id": "x1"}).status_code == 404
    assert client.delete("/api/v1/organizations/alpha/devices/live-1").status_code == 404        # cannot touch another org's device
    assert client.delete("/api/v1/organizations/alpha/devices/esp32-field-01").status_code == 204
    assert "esp32-field-01" not in device_ids(client)
    listing = {item["id"]: item["active"] for item in client.get("/api/v1/organizations/alpha/devices").json()}
    assert listing["esp32-field-01"] is False
    assert client.post(path, json={"device_id": "esp32-field-01"}).status_code == 201             # reactivation
    assert "esp32-field-01" in device_ids(client)
    assert {"device.registered", "device.deactivated", "device.reactivated"} <= set(actions(session))


def test_deactivated_devices_stop_accepting_readings(setup):
    client, _ = setup
    sign_in(client)
    client.delete("/api/v1/organizations/alpha/devices/demo-1")
    payload = ('{"protocol_version":1,"device_id":"demo-1","firmware_version":"simulator","boot_id":"b1","sequence":1,'
               '"uptime_ms":1,"sensors":{},"irrigation":{}}').encode()
    with pytest.raises(ValueError):
        worker.ingest("siqaya/v1/devices/demo-1/telemetry", payload)
    assert client.get("/api/v1/organizations/alpha/devices/demo-1/telemetry").status_code == 404


def test_device_management_is_admin_only(setup):
    client, _ = setup
    sign_in(client, "viewer@example.test")
    assert client.post("/api/v1/organizations/alpha/zones/zone-a/devices", json={"device_id": "x1"}).status_code == 404
    assert client.get("/api/v1/organizations/alpha/devices").status_code == 404
    assert client.delete("/api/v1/organizations/alpha/devices/demo-1").status_code == 404
    assert client.get("/api/v1/organizations/alpha/provisioning").status_code == 404


def test_provisioning_details_do_not_include_secrets(setup, monkeypatch):
    client, _ = setup
    monkeypatch.setenv("MQTT_PUBLIC_HOST", "broker.example.test")
    sign_in(client)
    body = client.get("/api/v1/organizations/alpha/provisioning").json()
    assert body["host"] == "broker.example.test" and body["port"] == 8883
    assert "password" not in str(body).lower()


# ——— notifications ———

def test_notifications_list_alerts_and_silent_devices(setup):
    client, session = setup
    with session.begin() as db:
        db.add(DeviceAlert(id="open-1", device_id="demo-1", kind="emergency_stop", opened_at=now() - timedelta(minutes=5)))
        db.add(DeviceAlert(id="old-1", device_id="demo-1", kind="persistent_fault", opened_at=now() - timedelta(days=2),
                           resolved_at=now() - timedelta(days=1), acknowledged_at=now() - timedelta(days=1)))
        db.add(Reading(device_id="demo-1", boot_id="b", sequence=1, received_at=now() - timedelta(hours=2), payload={}))
    sign_in(client)
    body = client.get("/api/v1/organizations/alpha/notifications").json()
    kinds = {(item["type"], item["kind"]) for item in body["items"]}
    assert kinds == {("alert", "emergency_stop"), ("offline", "device_offline")}      # resolved and acknowledged alerts drop out
    assert body["attention"] == 2
    assert client.get("/api/v1/organizations/beta/notifications").status_code == 404
    with session.begin() as db:
        db.add(Reading(device_id="demo-1", boot_id="b", sequence=2, received_at=now(), payload={}))
    assert {item["type"] for item in client.get("/api/v1/organizations/alpha/notifications").json()["items"]} == {"alert"}


def test_notifications_follow_permissions(setup):
    client, session = setup
    with session.begin() as db:
        db.add(AccessRole(id="audit-only", org_id="alpha", name="Audit", permissions=["audit.read"]))
        db.get(Membership, ("viewer", "alpha")).access_role_id = "audit-only"
    sign_in(client, "viewer@example.test")
    assert client.get("/api/v1/organizations/alpha/notifications").status_code == 404


# ——— dashboard layouts ———

def test_dashboard_layout_is_saved_per_user(setup):
    client, _ = setup
    sign_in(client)
    first = client.get("/api/v1/organizations/alpha/dashboard").json()
    assert first["default"] is True and first["layout"]["order"][0] == "kpis"
    layout = {"order": ["status", "kpis"], "hidden": ["activity"], "hidden_kpis": ["ph"]}
    saved = client.put("/api/v1/organizations/alpha/dashboard", json=layout).json()
    assert saved["layout"]["order"][:2] == ["status", "kpis"] and len(saved["layout"]["order"]) == 7    # nothing is lost
    assert saved["layout"]["hidden"] == ["activity"] and saved["layout"]["hidden_kpis"] == ["ph"]
    assert client.get("/api/v1/organizations/alpha/dashboard").json()["default"] is False
    viewer = other_client()
    sign_in(viewer, "viewer@example.test")
    assert viewer.get("/api/v1/organizations/alpha/dashboard").json()["default"] is True            # other users unaffected
    assert client.delete("/api/v1/organizations/alpha/dashboard").status_code == 204
    assert client.get("/api/v1/organizations/alpha/dashboard").json()["default"] is True


def test_dashboard_layout_validation(setup):
    client, _ = setup
    sign_in(client)
    path = "/api/v1/organizations/alpha/dashboard"
    assert client.put(path, json={"order": ["kpis", "kpis"], "hidden": [], "hidden_kpis": []}).status_code == 422
    assert client.put(path, json={"order": ["<script>"], "hidden": [], "hidden_kpis": []}).status_code == 422
    assert client.put(path, json={"order": [], "hidden": [], "hidden_kpis": ["nitrogen"]}).status_code == 422
    assert client.get("/api/v1/organizations/beta/dashboard").status_code == 404       # not a member


# ——— automatic broker credentials ———

class FakeBroker:
    """Stands in for the Mosquitto control channel and records what the API asked for."""
    def __init__(self, monkeypatch, *, exists=False, fail=None):
        self.sent, self.exists, self.fail = [], exists, fail
        monkeypatch.setenv("MQTT_ADMIN_HOST", "127.0.0.1")
        monkeypatch.setenv("MQTT_ADMIN_USERNAME", "admin")
        monkeypatch.setenv("MQTT_ADMIN_PASSWORD", "secret-admin-password")
        monkeypatch.setenv("MQTT_CA_FILE", "ca.crt")
        monkeypatch.setattr("app.broker._send", self.send)

    async def send(self, commands):
        if self.fail:
            raise self.fail
        self.sent.append(commands)
        out = []
        for command in commands:
            error = None
            if command["command"] == "createClient" and self.exists:
                error = "Client already exists"
            if command["command"] in ("createRole", "addRoleACL") and self.exists:
                error = "Role already exists"
            item = {"command": command["command"], **({"error": error} if error else {}), "correlationData": command.get("correlationData", "")}
            if command["command"] == "getClient":
                item["data"] = {"client": {"username": command["username"], "roles": [{"rolename": "siqaya-device"}]}}
            out.append(item)
        return out

    def names(self):
        return [command["command"] for batch in self.sent for command in batch]


def test_credentials_are_issued_once_and_never_stored(setup, monkeypatch):
    client, session = setup
    fake = FakeBroker(monkeypatch)
    sign_in(client)
    response = client.post("/api/v1/organizations/alpha/devices/demo-1/credentials")
    assert response.status_code == 200 and response.headers["Cache-Control"] == "no-store"
    body = response.json()
    assert body["username"] == "demo-1" and len(body["password"]) == 24
    created = [c for batch in fake.sent for c in batch if c["command"] == "createClient"][0]
    assert created["username"] == "demo-1" and created["password"] == body["password"] and created["roles"] == [{"rolename": "siqaya-device"}]
    assert "createRole" in fake.names() and "setDefaultACLAccess" in fake.names()
    with session() as db:   # the password appears nowhere in the database
        dump = " ".join(str(event.resource_name) + str(event.action) for event in db.scalars(select(AuditEvent)))
        assert body["password"] not in dump
    assert "device.credentials_issued" in actions(session)
    second = client.post("/api/v1/organizations/alpha/devices/demo-1/credentials").json()
    assert second["password"] != body["password"]      # every call rotates


def test_existing_broker_account_gets_a_new_password(setup, monkeypatch):
    client, _ = setup
    fake = FakeBroker(monkeypatch, exists=True)
    sign_in(client)
    assert client.post("/api/v1/organizations/alpha/devices/demo-1/credentials").status_code == 200
    assert {"setClientPassword", "enableClient", "getClient"} <= set(fake.names())
    assert "addClientRole" not in fake.names()      # the role is already there, and adding it twice is an error at the broker


def test_credentials_are_admin_only_and_isolated(setup, monkeypatch):
    client, _ = setup
    FakeBroker(monkeypatch)
    sign_in(client, "viewer@example.test")
    assert client.post("/api/v1/organizations/alpha/devices/demo-1/credentials").status_code == 404
    admin = other_client()
    sign_in(admin)
    assert admin.post("/api/v1/organizations/alpha/devices/live-1/credentials").status_code == 404      # another organization's device
    assert admin.post("/api/v1/organizations/alpha/devices/ghost/credentials").status_code == 404
    admin.delete("/api/v1/organizations/alpha/devices/demo-1")
    assert admin.post("/api/v1/organizations/alpha/devices/demo-1/credentials").status_code == 404      # inactive


def test_credentials_report_missing_or_unreachable_brokers(setup, monkeypatch):
    client, _ = setup
    sign_in(client)
    assert client.get("/api/v1/organizations/alpha/provisioning").json()["automatic"] is False
    assert client.post("/api/v1/organizations/alpha/devices/demo-1/credentials").status_code == 503
    from app.broker import BrokerUnavailable
    FakeBroker(monkeypatch, fail=BrokerUnavailable("down"))
    assert client.get("/api/v1/organizations/alpha/provisioning").json()["automatic"] is True
    assert client.post("/api/v1/organizations/alpha/devices/demo-1/credentials").status_code == 502


def test_deactivating_a_device_disables_its_broker_account(setup, monkeypatch):
    client, _ = setup
    fake = FakeBroker(monkeypatch)
    sign_in(client)
    assert client.delete("/api/v1/organizations/alpha/devices/demo-1").status_code == 204
    assert "disableClient" in fake.names()
    # a broker outage must not stop the deactivation itself
    from app.broker import BrokerUnavailable
    monkeypatch.setattr("app.broker._send", FakeBroker(monkeypatch, fail=BrokerUnavailable("down")).send)
    client.post("/api/v1/organizations/alpha/zones/zone-a/devices", json={"device_id": "again-1"})
    assert client.delete("/api/v1/organizations/alpha/devices/again-1").status_code == 204
    assert "again-1" not in [item["id"] for item in client.get("/api/v1/organizations/alpha/inventory").json()["devices"]]


def test_device_acls_only_allow_own_topics():
    from app.broker import DEVICE_COMMANDS
    topics = [command["topic"] for command in DEVICE_COMMANDS if command["command"] == "addRoleACL"]
    assert topics and all("%u" in topic and "+" not in topic and "#" not in topic for topic in topics)
