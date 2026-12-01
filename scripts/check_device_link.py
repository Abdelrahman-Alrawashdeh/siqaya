"""Check the exact path an ESP32 will use: TLS to the LAN address with only the CA from its secrets.h, then the device login.

    python scripts/check_device_link.py [firmware-folder]

Connects and subscribes to the device's own command topic. It publishes nothing, so no reading is created.
"""
import asyncio
import re
import ssl
import sys
from pathlib import Path

folder = sys.argv[1] if len(sys.argv) > 1 else "SIQAYA_V14_0"
text = (Path(__file__).resolve().parents[1] / "firmware" / folder / "secrets.h").read_text(encoding="utf8")
host = re.search(r'SIQAYA_MQTT_HOST "([^"]+)"', text).group(1)
user = re.search(r'SIQAYA_DEVICE_ID "([^"]+)"', text).group(1)
secret = re.search(r'SIQAYA_DEVICE_PASSWORD "([^"]+)"', text).group(1)
ca = re.search(r'R"PEM\((.*?)\)PEM"', text, re.S).group(1).strip()


async def link():
    import aiomqtt
    context = ssl.create_default_context(cadata=ca)   # exactly the trust the firmware has
    async with aiomqtt.Client(hostname=host, port=8883, username=user, password=secret, tls_context=context, timeout=6) as client:
        await client.subscribe(f"siqaya/v1/devices/{user}/demo-command", qos=1)
    return f"OK: {user} connected to {host}:8883 over TLS and may use its own topics"


try:
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        print(runner.run(link()))
except Exception as failure:   # noqa: BLE001 - report any reason plainly
    print("FAILED:", type(failure).__name__, failure)
    sys.exit(1)
