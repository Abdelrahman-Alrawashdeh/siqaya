"""End-to-end check of the live pipeline against a running local stack (use a DEMO organization only).

device registered in the workspace -> broker account created automatically -> device connects over TLS ->
telemetry stored -> browser stream notified -> bad credentials, other devices' topics, rotation and deactivation behave.

    python scripts/e2e_live.py <demo-admin-email> <demo-admin-password>
"""
import asyncio
import json
import os
import secrets
import ssl
import subprocess
import sys
import time
from pathlib import Path

import aiomqtt
import httpx
from websockets.sync.client import connect

root = Path(__file__).resolve().parents[1]
env = {}
for line in (root / "infrastructure" / "local" / ".env.local").read_text(encoding="utf8").splitlines():
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        env[key] = value
WEB, API_WS = "http://localhost:3100", "ws://localhost:8000"
email, password = sys.argv[1], sys.argv[2]
checks = []


def check(name, ok, detail=""):
    checks.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (" — " + detail if detail else ""))


async def mqtt_login(device, secret, action=None):
    context = ssl.create_default_context(cafile=env["MQTT_CA_FILE"])
    async with aiomqtt.Client(hostname="127.0.0.1", port=8883, username=device, password=secret, tls_context=context, timeout=5) as client:
        return await (action(client) if action else asyncio.sleep(0))


def connects(device, secret):
    try:
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(mqtt_login(device, secret))
        return True
    except (aiomqtt.MqttError, OSError):
        return False


def subscribe_allowed(device, secret, topic):
    async def action(client):
        result = await client.subscribe(topic, qos=1)
        return not any(getattr(code, "is_failure", False) or code == 128 for code in (result if isinstance(result, list) else [result]))
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        return runner.run(mqtt_login(device, secret, action))


web = httpx.Client(base_url=WEB, headers={"Origin": WEB}, timeout=15)
assert web.post("/api/v1/auth/login", json={"email": email, "password": password}).status_code == 204
org = web.get("/api/v1/me").json()["organizations"][0]
assert org["demo"], "refusing to run against a real organization"
base = f"/api/v1/organizations/{org['id']}"
zone = web.get(base + "/inventory").json()["zones"][0]["id"]
device = "e2e-" + secrets.token_hex(3)

provisioning = web.get(base + "/provisioning").json()
check("automatic provisioning is configured", provisioning["automatic"] is True)
check("registering a device", web.post(f"{base}/zones/{zone}/devices", json={"device_id": device}).status_code == 201)
issued = web.post(f"{base}/devices/{device}/credentials")
check("broker account created automatically", issued.status_code == 200 and len(issued.json().get("password", "")) == 24)
secret = issued.json()["password"]
check("the CA certificate is included for the firmware", "BEGIN CERTIFICATE" in issued.json()["ca_certificate"])
check("the device can connect over TLS", connects(device, secret))
check("a wrong password is refused", not connects(device, secret[:-1] + ("a" if secret[-1] != "a" else "b")))
check("another device's command topic is refused", not subscribe_allowed(device, secret, "siqaya/v1/devices/someone-else/demo-command"))
check("its own command topic is allowed", subscribe_allowed(device, secret, f"siqaya/v1/devices/{device}/demo-command"))

cookie = "; ".join(f"{k}={v}" for k, v in web.cookies.items())
socket = connect(f"{API_WS}{base}/devices/{device}/live", additional_headers={"Origin": WEB, "Cookie": cookie}, open_timeout=10)
child_env = {**os.environ, "MQTT_HOST": "127.0.0.1", "MQTT_CA_FILE": env["MQTT_CA_FILE"], "SIQAYA_DEVICE_PASSWORD": secret}
sim = subprocess.Popen([sys.executable, str(root / "simulator" / "device.py"), device, "--count", "3", "--interval", "1"], env=child_env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
started = time.time()
event, readings = None, []
try:
    while time.time() - started < 25:
        try:
            message = json.loads(socket.recv(timeout=6))
        except TimeoutError:
            continue
        if message["type"] == "telemetry":
            event = message
            break
    check("the browser stream announces telemetry", event is not None, f"{time.time() - started:.1f}s after the device started")
    readings = web.get(f"{base}/devices/{device}/telemetry").json()
    check("the reading is stored and readable", len(readings) >= 1 and readings[0]["payload"]["device_id"] == device,
          f"{len(readings)} reading(s)")
finally:
    sim.wait(timeout=30)
    socket.close()

rotated = web.post(f"{base}/devices/{device}/credentials").json()["password"]
check("rotation: the old password stops working", not connects(device, secret))
check("rotation: the new password works", connects(device, rotated))
check("deactivation succeeds", web.delete(f"{base}/devices/{device}").status_code == 204)
check("a deactivated device can no longer connect", not connects(device, rotated))
print(f"\n{sum(checks)}/{len(checks)} checks passed")
sys.exit(0 if all(checks) else 1)
