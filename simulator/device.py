import argparse
import asyncio
import json
import math
import os
import ssl
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import aiomqtt

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))
from app.demo_commands import CommandMessage


class DemoIrrigation:
    def __init__(self, client, device_id, boot):
        self.client = client
        self.device_id = device_id
        self.boot = boot
        self.emergency_stop = False
        self.active = None
        self.deadline = 0
        self.seen = {}

    async def ack(self, command, status, reason=None):
        payload = {
            "protocol_version": 1, "id": str(command.id), "device_id": self.device_id,
            "boot_id": self.boot, "status": status, "reason": reason,
        }
        await self.client.publish(f"siqaya/v1/devices/{self.device_id}/demo-ack",
                                  json.dumps(payload), qos=1, retain=False)

    async def finish(self):
        if self.active and time.monotonic() >= self.deadline:
            command, self.active = self.active, None
            await self.ack(command, "COMPLETED")

    async def listen(self):
        async for message in self.client.messages:
            if message.retain or not isinstance(message.payload, bytes):
                continue
            try:
                command = CommandMessage.model_validate_json(message.payload)
            except ValueError:
                continue
            if command.device_id != self.device_id or command.boot_id != self.boot:
                continue
            timestamp = datetime.now(timezone.utc)
            self.seen = {key: expiry for key, expiry in self.seen.items() if expiry > timestamp}
            if command.id in self.seen:
                continue
            if command.expires_at <= timestamp:
                await self.ack(command, "REJECTED", "EXPIRED")
                continue
            self.seen[command.id] = command.expires_at
            await self.finish()
            if command.kind == "manual_pulse":
                if self.emergency_stop:
                    await self.ack(command, "REJECTED", "EMERGENCY_STOP")
                elif self.active:
                    await self.ack(command, "REJECTED", "PUMP_BUSY")
                else:
                    self.active = command
                    self.deadline = time.monotonic() + command.duration_seconds
                    await self.ack(command, "EXECUTING")
            else:
                if command.kind == "emergency_stop":
                    self.emergency_stop = True
                if self.active:
                    interrupted, self.active = self.active, None
                    await self.ack(interrupted, "REJECTED", "STOPPED")
                await self.ack(command, "COMPLETED")

    def state(self):
        return {"state": "LOCKOUT" if self.emergency_stop else "PUMPING" if self.active else "IDLE",
                "pump_relay_command_active": self.active is not None, "emergency_stop": self.emergency_stop,
                "persistent_fault": False}

    async def wait(self, interval):
        deadline = time.monotonic() + interval
        while time.monotonic() < deadline:
            await self.finish()
            await asyncio.sleep(min(0.1, max(0, deadline - time.monotonic())))


class PhysicalSim(DemoIrrigation):
    """Behaves like firmware V14.1: a fixed pulse chosen by the device, its own refusals, rest protection, emergency lockout.
    A protocol-conformance stand-in for tests; it never claims to be hardware (firmware_version 14.1.0-sim)."""
    PULSE = 1.5

    def __init__(self, client, device_id, boot, remote=True, rest=120.0, soil_wet=False):
        super().__init__(client, device_id, boot)
        self.remote, self.rest, self.soil_wet = remote, rest, soil_wet
        self.rest_until = 0.0

    def refusal(self):
        if self.emergency_stop:
            return "EMERGENCY_STOP"
        if self.active:
            return "PUMP_BUSY"
        if self.soil_wet:
            return "SOIL_WET"
        if time.monotonic() < self.rest_until:
            return "WAIT_PROTECTION"
        return None

    async def finish(self):
        if self.active and time.monotonic() >= self.deadline:
            command, self.active = self.active, None
            self.rest_until = time.monotonic() + self.rest
            await self.ack(command, "COMPLETED")

    async def listen(self):
        async for message in self.client.messages:
            if message.retain or not isinstance(message.payload, bytes):
                continue
            try:
                command = CommandMessage.model_validate_json(message.payload)
            except ValueError:
                continue
            if command.device_id != self.device_id or command.boot_id != self.boot:
                continue
            if command.expires_at <= datetime.now(timezone.utc):
                await self.ack(command, "REJECTED", "EXPIRED")
                continue
            if command.id in self.seen:
                continue
            self.seen[command.id] = command.expires_at
            await self.finish()
            if command.kind == "manual_pulse":
                if not self.remote:
                    await self.ack(command, "REJECTED", "REMOTE_DISABLED")
                elif (reason := self.refusal()):
                    await self.ack(command, "REJECTED", reason)
                else:
                    self.active, self.deadline = command, time.monotonic() + self.PULSE
                    await self.ack(command, "EXECUTING")
                continue
            if command.kind == "emergency_stop":
                self.emergency_stop = True
            if self.active:
                interrupted, self.active = self.active, None
                await self.ack(interrupted, "REJECTED", "STOPPED")
            await self.ack(command, "COMPLETED")


async def simulate(device_id, count, interval, physical=False, remote=True, rest=120.0):
    context = ssl.create_default_context(cafile=os.environ["MQTT_CA_FILE"])
    topic = f"siqaya/v1/devices/{device_id}/telemetry"
    boot = uuid.uuid4().hex
    start = time.monotonic()
    async with aiomqtt.Client(os.environ["MQTT_HOST"], port=int(os.environ.get("MQTT_PORT", "8883")), username=device_id,
                              password=os.environ["SIQAYA_DEVICE_PASSWORD"], tls_context=context) as client:
        await client.subscribe(f"siqaya/v1/devices/{device_id}/demo-command", qos=1)
        irrigation = PhysicalSim(client, device_id, boot, remote, rest) if physical else DemoIrrigation(client, device_id, boot)
        listener = asyncio.create_task(irrigation.listen())
        try:
            await publish_readings(client, irrigation, topic, count, interval, start)
        finally:
            listener.cancel()
            await asyncio.gather(listener, return_exceptions=True)


async def publish_readings(client, irrigation, topic, count, interval, start):
    for sequence in range(count):
        await irrigation.finish()
        payload = {
            "protocol_version": 1, "device_id": irrigation.device_id, "firmware_version": "14.1.0-sim" if isinstance(irrigation, PhysicalSim) else "simulator",
            "boot_id": irrigation.boot, "sequence": sequence, "uptime_ms": int((time.monotonic() - start) * 1000),
            "sensors": {
                "soil_moisture": round(42 + 4 * math.sin(sequence / 8), 2), "soil_valid": True,
                "air_temperature": 24.2, "air_humidity": 54, "air_valid": True,
                "water_temperature": 19.5, "water_temperature_valid": True,
                "water_level": 70, "water_level_valid": True, "light_intensity": 22000, "light_valid": True,
                "ph": None, "ph_valid": False,
            },
            "irrigation": irrigation.state(),
            **({"configuration": {"remote_commands": irrigation.remote}} if isinstance(irrigation, PhysicalSim) else {}),
        }
        await client.publish(topic, json.dumps(payload, allow_nan=False), qos=1, retain=False)
        if sequence + 1 < count:
            await irrigation.wait(interval)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Publish SIQAYA DEMO telemetry")
    parser.add_argument("device_id")
    parser.add_argument("--count", type=int, default=12)
    parser.add_argument("--interval", type=float, default=5)
    parser.add_argument("--physical", action="store_true", help="behave like a real device (organizations that are not demos only)")
    parser.add_argument("--remote", choices=("on", "off"), default="on", help="with --physical: whether remote pulses are enabled")
    parser.add_argument("--rest", type=float, default=120.0, help="with --physical: seconds of rest protection after a pulse")
    args = parser.parse_args()
    if not 1 <= args.count <= 100000 or not 1 <= args.interval <= 3600:
        parser.error("Use 1–100000 readings and a 1–3600 second interval")
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(simulate(args.device_id, args.count, args.interval, args.physical, args.remote == "on", args.rest))
