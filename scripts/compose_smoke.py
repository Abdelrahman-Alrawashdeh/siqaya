"""Validate the isolated SIQAYA Compose test stack with disposable credentials."""
import asyncio
import json
import os
from pathlib import Path
import secrets
import ssl
import subprocess
import sys
import time
import uuid

import aiomqtt
import httpx
from websockets.sync.client import connect

root = Path(__file__).resolve().parents[1]
origin = os.environ.get("SIQAYA_SMOKE_ORIGIN", "http://127.0.0.1:3000")
project = ["docker", "compose", "-p", os.environ.get("SIQAYA_SMOKE_PROJECT", "siqaya-validation")]
password = secrets.token_urlsafe(20)
email = f"validation-{secrets.token_hex(6)}@example.test"


def api_shell(arguments, data=None):
    return subprocess.run([*project, "exec", "-T", "api", "python", *arguments],
                          input=data, text=True, check=True, capture_output=True).stdout.strip()


async def verify_broker_access():
    host = os.environ["MQTT_HOST"]
    port = int(os.environ.get("MQTT_PORT", "8883"))
    context = ssl.create_default_context(cafile=os.environ["MQTT_CA_FILE"])
    site = {"hostname": host, "port": port, "tls_context": context}
    marker = secrets.token_hex(16).encode()
    own = "siqaya/v1/devices/demo-check/telemetry"
    other = "siqaya/v1/devices/other-validation-device/telemetry"
    try:
        async with aiomqtt.Client(**site, username="demo-check", password=secrets.token_urlsafe(32)):
            raise AssertionError("Broker accepted an invalid device password")
    except aiomqtt.MqttError:
        pass
    async with aiomqtt.Client(**site, username="ingest-worker",
                              password=os.environ["MQTT_WORKER_PASSWORD"]) as observer:
        await observer.subscribe("siqaya/v1/devices/+/telemetry", qos=1)
        async with aiomqtt.Client(**site, username="demo-check",
                                  password=os.environ["SIQAYA_DEVICE_PASSWORD"]) as device:
            await device.publish(other, marker, qos=1)
            await device.publish(own, marker, qos=1)
        async with asyncio.timeout(8):
            async for message in observer.messages:
                if message.payload == marker:
                    assert str(message.topic) == own, "Broker accepted telemetry outside the device's topic"
                    break


def verify_demo_commands(client, device_path, previous_boot):
    with subprocess.Popen([sys.executable, str(root / "simulator/device.py"), "demo-check",
                           "--count", "35", "--interval", "1"], env=os.environ) as simulator:
        def wait_for(check):
            deadline = time.monotonic() + 12
            while time.monotonic() < deadline and simulator.poll() is None:
                if result := check():
                    return result
                time.sleep(0.25)
            raise AssertionError("Timed out waiting for simulated device operation")

        def latest():
            readings = client.get(device_path + "/telemetry").raise_for_status().json()
            if readings:
                return readings[0]["payload"]
            return {}

        def send(kind, **fields):
            command = {"id": str(uuid.uuid4()), "kind": kind, **fields}
            url = device_path + "/demo-commands"
            assert client.post(url, json=command).raise_for_status().json()["id"] == command["id"]
            return command["id"]

        def status(command_id, expected):
            rows = client.get(device_path + "/demo-commands").raise_for_status().json()
            return next((row for row in rows if row["id"] == command_id and row["status"] == expected), None)

        try:
            wait_for(lambda: latest().get("boot_id") not in (None, previous_boot))
            pulse = send("manual_pulse", duration_seconds=2)
            wait_for(lambda: status(pulse, "COMPLETED"))
            stop = send("emergency_stop")
            wait_for(lambda: status(stop, "COMPLETED"))
            wait_for(lambda: latest().get("irrigation", {}).get("emergency_stop") is True)
            def active_alert():
                alerts = client.get(device_path + "/alerts").raise_for_status().json()
                return next((item for item in alerts if item["kind"] == "emergency_stop"
                             and item["resolved_at"] is None), None)

            alert = wait_for(active_alert)
            assert client.post(device_path + f"/alerts/{alert['id']}/acknowledge").status_code == 204
            assert active_alert()["acknowledged_at"]
            refused = send("manual_pulse", duration_seconds=1)
            assert wait_for(lambda: status(refused, "REJECTED"))["reason"] == "EMERGENCY_STOP"
        finally:
            if simulator.poll() is None:
                simulator.terminate()


def main():
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(verify_broker_access())
    seed = """
import json, sys
from argon2 import PasswordHasher
from app.db import Membership, Organization, Session, User

data = json.load(sys.stdin)
with Session.begin() as db:
    user = User(email=data["email"], password_hash=PasswordHasher().hash(data["password"]))
    org = Organization(name="SIQAYA Test Demo", demo=True)
    other = Organization(name="SIQAYA Other Tenant")
    db.add_all([user, org, other])
    db.flush()
    db.add(Membership(user_id=user.id, org_id=org.id, role="admin"))
    print(json.dumps([org.id, other.id]))
"""
    org, other = json.loads(api_shell(["-c", seed], json.dumps({"email": email, "password": password})))
    with httpx.Client(base_url=origin, timeout=15) as client:
        assert client.get("/").is_success
        assert client.get("/api/v1/health").json() == {"status": "ok"}
        assert client.get("/api/v1/me").status_code == 401
        response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
        response.raise_for_status()
        assert response.status_code == 204
        assert client.get(f"/api/v1/organizations/{other}/inventory").status_code == 404
        path = f"/api/v1/organizations/{org}"
        farm = client.post(f"{path}/farms", json={"name": "Validation Farm"}).raise_for_status().json()["id"]
        zone = client.post(f"{path}/farms/{farm}/zones", json={"name": "Validation Zone"}).raise_for_status().json()["id"]
        db_update = """
import json, sys
from app.db import Device, Session
zone = json.load(sys.stdin)
with Session.begin() as db:
    device = db.get(Device, "demo-check")
    if device is None:
        db.add(Device(id="demo-check", zone_id=zone))
    else:
        device.zone_id = zone
"""
        api_shell(["-c", db_update], json.dumps(zone))
        device_path = f"{path}/devices/demo-check"
        headers = {"Cookie": "siqaya_session=" + client.cookies["siqaya_session"]}
        with connect(origin.replace("http:", "ws:") + device_path + "/live", origin=origin,
                     additional_headers=headers, open_timeout=10) as websocket:
            assert json.loads(websocket.recv(timeout=12))["type"] == "ping"
            subprocess.run([sys.executable, str(root / "simulator/device.py"), "demo-check",
                            "--count", "2", "--interval", "1"], check=True, env=os.environ)
            deadline = time.monotonic() + 12
            while time.monotonic() < deadline:
                if json.loads(websocket.recv(timeout=12))["type"] == "telemetry":
                    break
            else:
                raise AssertionError("Timed out waiting for the Redis/WebSocket notification")
        readings = client.get(device_path + "/telemetry").raise_for_status().json()
        assert readings[0]["payload"]["firmware_version"] == "simulator"
        assert sum(item["payload"]["boot_id"] == readings[0]["payload"]["boot_id"] for item in readings) == 2
        assert "soil_moisture" in client.get(device_path + "/telemetry.csv").raise_for_status().text
        assert client.get(device_path + "/telemetry.xlsx").raise_for_status().content.startswith(b"PK")
        assert client.get(device_path + "/telemetry.pdf").raise_for_status().content.startswith(b"%PDF-")
        trends = client.get(device_path + "/analytics", params={"hours": "24"}).raise_for_status().json()
        assert len(trends["buckets"]) == 24 and sum(row["count"] for row in trends["buckets"]) >= 2
        verify_demo_commands(client, device_path, readings[0]["payload"]["boot_id"])
        assert client.get("/ar").is_success
        invitee_email = f"invited-{secrets.token_hex(6)}@example.test"
        invitation = client.post(f"{path}/invitations", json={"email": invitee_email}).raise_for_status().json()
        with httpx.Client(base_url=origin, timeout=15) as invitee:
            acceptance = {"token": invitation["token"], "password": password}
            assert invitee.post("/api/v1/auth/accept-invitation", json=acceptance).status_code == 204
            assert invitee.post("/api/v1/auth/accept-invitation", json=acceptance).status_code == 404
            assert invitee.post("/api/v1/auth/login", json={"email": invitee_email, "password": password}).status_code == 204
            member = next(row for row in client.get(f"{path}/access").raise_for_status().json()["members"]
                          if row["email"] == invitee_email)
            role = client.post(f"{path}/roles", json={
                "name": "Smoke auditor", "permissions": ["audit.read"],
            }).raise_for_status().json()
            assignment = client.put(f"{path}/members/{member['id']}/role", json={"role_id": role["id"]})
            assert assignment.status_code == 204
            assert invitee.get(device_path + "/telemetry").status_code == 404
            assert invitee.get(f"{path}/audit-events").is_success
        assert client.post("/api/v1/auth/logout").status_code == 204
        assert client.get("/api/v1/me").status_code == 401
    print("Compose smoke test passed: PostgreSQL, TLS MQTT ACL, Redis/WebSocket, simulator commands, reports and tenant access")


if __name__ == "__main__":
    main()
