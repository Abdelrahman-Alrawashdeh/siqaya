"""Seed a DISPOSABLE local SQLite database with simulator-shaped telemetry for visual QA.

Everything it writes lives in a demo organization (firmware_version "simulator"), so the UI shows DEMO MODE.
Usage: DATABASE_URL=sqlite:///./.qa/ui-demo.db python scripts/seed_ui_demo.py
"""
import math, os, subprocess, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

root = Path(__file__).resolve().parents[1]
api = root / "apps" / "api"
os.environ.setdefault("DATABASE_URL", "sqlite:///" + str(root / ".qa" / "ui-demo.db").replace("\\", "/"))
subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=api, check=True)
sys.path.insert(0, str(api))

from argon2 import PasswordHasher  # noqa: E402
from sqlalchemy import select  # noqa: E402
from app.db import Device, DeviceAlert, Farm, Membership, Organization, Reading, Session, User, Zone  # noqa: E402

EMAIL, PASSWORD, DEVICE = "qa-admin@example.test", "qa-visual-review-pass", "sim-greenhouse-01"
with Session.begin() as db:
    if db.scalar(select(User).where(User.email == EMAIL)):
        print("already seeded"); raise SystemExit
    user = User(email=EMAIL, password_hash=PasswordHasher().hash(PASSWORD)); db.add(user)
    org = Organization(name="SIQAYA Demo", demo=True); db.add(org); db.flush()
    db.add(Membership(user_id=user.id, org_id=org.id, role="admin"))
    farm = Farm(org_id=org.id, name="North Greenhouse"); db.add(farm); db.flush()
    zone = Zone(farm_id=farm.id, name="Lettuce bay A"); db.add(zone)
    farm2 = Farm(org_id=org.id, name="Research plots"); db.add(farm2); db.flush()
    db.add(Zone(farm_id=farm2.id, name="Trial 1")); db.flush()
    db.add(Device(id=DEVICE, zone_id=zone.id))
    end = datetime.now(timezone.utc); count = 1440; boot = "qaboot0001"
    for i in range(count):
        t = end - timedelta(minutes=(count - 1 - i))
        relay = (i % 90) in range(40, 43)
        db.add(Reading(device_id=DEVICE, boot_id=boot, sequence=i, received_at=t, payload={
            "protocol_version": 1, "device_id": DEVICE, "firmware_version": "simulator", "boot_id": boot, "sequence": i,
            "uptime_ms": i * 60000,
            "sensors": {
                "soil_moisture": round(44 + 6 * math.sin(i / 38) - (i % 90) * 0.04 + (3 if relay else 0), 2), "soil_valid": True,
                "air_temperature": round(24 + 2.5 * math.sin(i / 70), 2), "air_humidity": round(56 + 6 * math.cos(i / 55), 1), "air_valid": True,
                "water_temperature": round(19.5 + 0.8 * math.sin(i / 90), 2), "water_temperature_valid": True,
                "water_level": round(72 - i * 0.02, 1), "water_level_valid": True,
                "light_intensity": round(22000 + 4000 * math.sin(i / 60)), "light_valid": True, "ph": None, "ph_valid": False},
            "irrigation": {"state": "PUMPING" if relay else "IDLE", "pump_relay_command_active": relay, "emergency_stop": False, "persistent_fault": False},
        }))
print("seeded", EMAIL, PASSWORD, DEVICE)
