"""End-to-end check of REMOTE CONTROL of a physical-style device, in a throwaway database (never your real one).

A non-demo organization, an API and an ingest worker on temporary ports/databases, the real local broker, and a simulator
that follows firmware V14.1's rules (--physical). Exercises: pulse, the device's own refusals, stop, emergency stop, and the
case where remote control is switched off at the device.

    python scripts/e2e_remote.py
"""
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

import httpx

root = Path(__file__).resolve().parents[1]
api_dir = root / "apps" / "api"
python = sys.executable
env = {}
for line in (root / "infrastructure" / "local" / ".env.local").read_text(encoding="utf8").splitlines():
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip()

temp = Path(tempfile.mkdtemp(prefix="siqaya-e2e-"))
database = "sqlite:///" + str(temp / "e2e.db").replace("\\", "/")
UI = "--ui" in sys.argv
PORT = 8000 if UI else 8011   # the browser tests reach the API through the web proxy on 8000
base_env = {**os.environ, **env, "DATABASE_URL": database, "SECURE_COOKIE": "false", "SIQAYA_WEB_ORIGIN": f"http://127.0.0.1:{PORT}",
            "MQTT_HOST": "127.0.0.1"}
base_env.pop("REDIS_URL", None)   # no live stream needed here
procs, checks = [], []


def check(name, ok, detail=""):
    checks.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (" - " + detail if detail else ""), flush=True)


def spawn(*args, extra=None, **kwargs):
    proc = subprocess.Popen(args, cwd=kwargs.pop("cwd", api_dir), env={**base_env, **(extra or {})},
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kwargs)
    procs.append(proc)
    return proc


try:
    subprocess.run([python, "-m", "alembic", "upgrade", "head"], cwd=api_dir, env=base_env, check=True, capture_output=True)
    seed = f"""
import sys; sys.path.insert(0, r'{api_dir}')
from argon2 import PasswordHasher
from app.db import *
with Session.begin() as db:
    user = User(id='u1', email='real-admin@example.test', password_hash=PasswordHasher().hash('e2e-throwaway-password'))
    org = Organization(id='o1', name='E2E real organization', demo=False)
    farm = Farm(id='f1', org_id='o1', name='Field'); zone = Zone(id='z1', farm_id='f1', name='Bed')
    db.add_all([user, org, Membership(user_id='u1', org_id='o1', role='admin'), farm]); db.flush()
    db.add_all([zone]); db.flush()
    db.add_all([Device(id='phys-a', zone_id='z1'), Device(id='phys-b', zone_id='z1')])
"""
    subprocess.run([python, "-c", seed], env=base_env, check=True)
    spawn(python, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(PORT))
    spawn(python, "-m", "app.worker", extra={"MQTT_WORKER_USERNAME": "ingest-worker"})
    web = httpx.Client(base_url=f"http://127.0.0.1:{PORT}", timeout=15)
    for _ in range(40):
        try:
            if web.get("/api/v1/health").status_code == 200:
                break
        except httpx.HTTPError:
            time.sleep(0.5)
    assert web.post("/api/v1/auth/login", json={"email": "real-admin@example.test", "password": "e2e-throwaway-password"}).status_code == 204
    org = "/api/v1/organizations/o1"
    check("the organization is a real one (not a demo)", web.get("/api/v1/me").json()["organizations"][0]["demo"] is False)

    def credentials(device):
        issued = web.post(f"{org}/devices/{device}/credentials")
        assert issued.status_code == 200, issued.text
        return issued.json()["password"]

    def start_device(device, *flags):
        secret = credentials(device)
        proc = subprocess.Popen([python, str(root / "simulator" / "device.py"), device, "--physical", "--count", "100000", "--interval", "1", *flags],
                                env={**os.environ, "MQTT_HOST": "127.0.0.1", "MQTT_CA_FILE": env["MQTT_CA_FILE"], "SIQAYA_DEVICE_PASSWORD": secret},
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        procs.append(proc)
        return proc

    def wait_for(predicate, seconds=20):
        end = time.time() + seconds
        while time.time() < end:
            value = predicate()
            if value:
                return value
            time.sleep(0.5)
        return None

    def command(device, kind):
        return web.post(f"{org}/devices/{device}/commands", json={"id": str(uuid.uuid4()), "kind": kind})

    def history(device):
        return web.get(f"{org}/devices/{device}/commands").json()

    def latest_status(device, ident):
        for row in history(device):
            if row["id"] == ident:
                return row
        return {}

    if UI:
        start_device("phys-a", "--remote", "on", "--rest", "8")
        start_device("phys-b", "--remote", "off")
        wait_for(lambda: web.get(f"{org}/devices/phys-b/control").json().get("fresh"))
        web_dir = root / "apps" / "web"
        result = subprocess.run(["npx.cmd", "playwright", "test", "tests/remote.spec.ts", "--reporter=list", "--workers=1"], cwd=web_dir,
                                env={**os.environ, "SIQAYA_TEST_REMOTE_EMAIL": "real-admin@example.test", "SIQAYA_TEST_REMOTE_PASSWORD": "e2e-throwaway-password",
                                     "SIQAYA_REUSE_TEST_SERVER": "true", "SIQAYA_TEST_PORT": "3100",
                                     "SIQAYA_BROWSER": os.environ.get("SIQAYA_BROWSER", "")}, capture_output=True, text=True)
        print(result.stdout[:6000])
        checks.append(result.returncode == 0)
        raise SystemExit(0 if result.returncode == 0 else 1)

    # ——— device A: remote control enabled ———
    start_device("phys-a", "--remote", "on", "--rest", "8")
    ready = wait_for(lambda: web.get(f"{org}/devices/phys-a/control").json().get("can_pulse"))
    control = web.get(f"{org}/devices/phys-a/control").json()
    check("device telemetry arrives and control is ready", bool(ready), str({k: control[k] for k in ("mode", "fresh", "remote_enabled", "can_pulse")}))
    check("a physical device is not treated as a simulator", control["mode"] == "device")

    first = command("phys-a", "manual_pulse")
    check("a pulse is accepted by the API", first.status_code == 202 and first.json()["duration_seconds"] is None)
    ident = first.json()["id"]
    done = wait_for(lambda: latest_status("phys-a", ident).get("status") == "COMPLETED")
    check("the device ran the pulse and reported EXECUTING then COMPLETED", bool(done), latest_status("phys-a", ident).get("status", ""))

    second = command("phys-a", "manual_pulse")
    check("a second pulse is queued", second.status_code in (202, 409), str(second.status_code))
    if second.status_code == 202:
        refused = wait_for(lambda: latest_status("phys-a", second.json()["id"]).get("status") == "REJECTED")
        row = latest_status("phys-a", second.json()["id"])
        check("the device refuses it during its own rest protection", bool(refused) and row.get("reason") == "WAIT_PROTECTION", str(row.get("reason")))

    stopped = command("phys-a", "stop")
    stop_done = wait_for(lambda: latest_status("phys-a", stopped.json()["id"]).get("status") == "COMPLETED")
    check("stop is acknowledged", stopped.status_code == 202 and bool(stop_done))

    emergency = command("phys-a", "emergency_stop")
    em_done = wait_for(lambda: latest_status("phys-a", emergency.json()["id"]).get("status") == "COMPLETED")
    check("emergency stop is acknowledged", emergency.status_code == 202 and bool(em_done))
    blocked = wait_for(lambda: web.get(f"{org}/devices/phys-a/control").json().get("blocked"))
    check("the device then reports the emergency stop", bool(blocked))
    after = command("phys-a", "manual_pulse")
    check("a pulse is refused while the emergency stop is active", after.status_code == 409 and "emergency" in after.json()["detail"].lower())
    check("stop still works during an emergency stop", command("phys-a", "stop").status_code == 202)

    # ——— device B: remote control switched off at the device ———
    start_device("phys-b", "--remote", "off")
    wait_for(lambda: web.get(f"{org}/devices/phys-b/control").json().get("fresh"))
    off = web.get(f"{org}/devices/phys-b/control").json()
    check("a device with remote control off reports it", off["fresh"] and off["remote_enabled"] is False and off["can_pulse"] is False)
    refused = command("phys-b", "manual_pulse")
    check("the API refuses a pulse for it", refused.status_code == 409 and "switched off" in refused.json()["detail"])
    off_stop = command("phys-b", "stop")
    check("but stop is still honored", off_stop.status_code == 202 and bool(wait_for(lambda: latest_status("phys-b", off_stop.json()["id"]).get("status") == "COMPLETED")))
except SystemExit:
    pass
finally:
    for proc in procs:
        proc.terminate()
    time.sleep(1)
    for proc in procs:
        if proc.poll() is None:
            proc.kill()
print(f"\n{sum(checks)}/{len(checks)} checks passed")
sys.exit(0 if checks and all(checks) else 1)
