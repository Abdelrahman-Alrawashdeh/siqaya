"""Create a device's broker account and write its firmware secrets header.

    python scripts/firmware_secrets.py esp32s3 [--wifi-ssid NAME --wifi-password PASS]

Needs the local stack's infrastructure/local/.env.local (made by scripts/local_setup.py) and a running broker.
The password goes into firmware/SIQAYA_V14_0/secrets.h (git-ignored) and is NOT printed. An existing secrets.h is kept
and the new one is written next to it as secrets.generated.h.
"""
import argparse
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
for line in (root / "infrastructure" / "local" / ".env.local").read_text(encoding="utf8").splitlines():
    if "=" in line and not line.startswith("#"):
        key, value = line.split("=", 1)
        os.environ[key] = value
sys.path.insert(0, str(root / "apps" / "api"))

from sqlalchemy import select  # noqa: E402
from app import broker  # noqa: E402
from app.db import Device, Session  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("device_id")
parser.add_argument("--wifi-ssid", default="")
parser.add_argument("--wifi-password", default="")
parser.add_argument("--firmware", default="SIQAYA_V14_0")
args = parser.parse_args()

with Session() as db:
    device = db.scalar(select(Device).where(Device.id == args.device_id, Device.active.is_(True)))
if device is None:
    sys.exit(f"{args.device_id} is not an active registered device")

password = broker.new_password()
broker.issue_device_credentials(device.id, password)
ca = Path(os.environ["MQTT_CA_FILE"]).read_text(encoding="ascii").strip()
folder = root / "firmware" / args.firmware
text = (folder / "secrets.example.h").read_text(encoding="utf8")
replacements = {
    '#define SIQAYA_WIFI_SSID ""': f'#define SIQAYA_WIFI_SSID "{args.wifi_ssid}"',
    '#define SIQAYA_WIFI_PASSWORD ""': f'#define SIQAYA_WIFI_PASSWORD "{args.wifi_password}"',
    '#define SIQAYA_MQTT_HOST "mqtt.example.test"': f'#define SIQAYA_MQTT_HOST "{os.environ["MQTT_PUBLIC_HOST"]}"',
    '#define SIQAYA_DEVICE_ID "replace-with-broker-username"': f'#define SIQAYA_DEVICE_ID "{device.id}"',
    '#define SIQAYA_DEVICE_PASSWORD ""': f'#define SIQAYA_DEVICE_PASSWORD "{password}"',
    "-----BEGIN CERTIFICATE-----\nREPLACE_WITH_TRUSTED_CA\n-----END CERTIFICATE-----": ca,
}
for old, new in replacements.items():
    if old not in text:
        sys.exit(f"secrets.example.h changed: cannot find {old[:40]!r}")
    text = text.replace(old, new)
target = folder / "secrets.h"
if target.exists():
    target = folder / "secrets.generated.h"
target.write_text(text, encoding="utf8")
print(f"written: {target}")
print("broker account ready for", device.id, "-> host", os.environ["MQTT_PUBLIC_HOST"] + ":8883")
if not args.wifi_ssid:
    print("NEXT: open the file and fill in SIQAYA_WIFI_SSID and SIQAYA_WIFI_PASSWORD")
