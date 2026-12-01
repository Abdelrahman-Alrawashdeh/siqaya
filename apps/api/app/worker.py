import asyncio
import logging
import os
import ssl

import aiomqtt
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from .alerts import observe
from .db import DemoCommand, Device, Organization, Farm, Reading, Session, Zone, now
from .demo_commands import acknowledge, claim
from .protocol import telemetry_for_topic

logger = logging.getLogger("siqaya.ingest")


def ingest(topic: str, payload: bytes):
    data = telemetry_for_topic(topic, payload)
    with Session() as db:
        registered = db.execute(select(Device, Organization.demo).select_from(Device).join(Zone).join(Farm).join(Organization).where(
            Device.id == data.device_id, Device.active.is_(True)
        ).with_for_update(of=Device)).one_or_none()
        if registered is None or registered.demo != (data.firmware_version == "simulator"):
            raise ValueError("Unregistered device or incompatible environment")
        device = registered.Device
        key = (Reading.device_id == data.device_id, Reading.boot_id == data.boot_id,
               Reading.sequence == data.sequence)
        if db.scalar(select(Reading.id).where(*key)):
            return False
        newest = db.scalar(select(Reading.sequence).where(
            Reading.device_id == data.device_id, Reading.boot_id == data.boot_id,
        ).order_by(Reading.sequence.desc()).limit(1))
        timestamp = now()
        db.add(Reading(device_id=data.device_id, boot_id=data.boot_id, sequence=data.sequence, received_at=timestamp,
                       payload=data.model_dump(mode="json")))
        if newest is None or (device.alert_boot_id in (None, data.boot_id) and data.sequence > newest):
            device.alert_boot_id = data.boot_id
            observe(db, data.device_id, data.irrigation, timestamp)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            if db.scalar(select(Reading.id).where(*key)):
                return False
            raise
    return True


async def run():
    context = ssl.create_default_context(cafile=os.environ["MQTT_CA_FILE"])
    redis_url = os.environ.get("REDIS_URL")
    if redis_url:
        async with Redis.from_url(redis_url) as redis:
            await run_broker(context, redis)
    else:
        await run_broker(context, None)


async def run_broker(context, redis):
    retry = 1
    while True:
        try:
            async with aiomqtt.Client(
                hostname=os.environ["MQTT_HOST"], port=8883,
                username=os.environ["MQTT_WORKER_USERNAME"],
                password=os.environ["MQTT_WORKER_PASSWORD"],
                tls_context=context, max_queued_incoming_messages=512,
            ) as broker:
                await broker.subscribe("siqaya/v1/devices/+/telemetry", qos=1)
                await broker.subscribe("siqaya/v1/devices/+/demo-ack", qos=1)
                retry = 1
                logger.info("Subscribed to native telemetry")
                tasks = [asyncio.create_task(receive(broker, redis)), asyncio.create_task(dispatch(broker))]
                try:
                    await asyncio.gather(*tasks)
                finally:
                    for task in tasks:
                        task.cancel()
                    await asyncio.gather(*tasks, return_exceptions=True)
        except aiomqtt.MqttError:
            logger.warning("MQTT unavailable. Reconnecting in %s seconds", retry)
            await asyncio.sleep(retry)
            retry = min(retry * 2, 60)


def store_ack(topic, payload):
    with Session.begin() as db:
        acknowledge(db, topic, payload)


def next_command():
    with Session.begin() as db:
        return claim(db)


def published(command):
    with Session.begin() as db:
        db.execute(update(DemoCommand).where(
            DemoCommand.id == str(command.id), DemoCommand.status == "DELIVERY_UNCONFIRMED"
        ).values(status="DISPATCHED"))


async def receive(broker, redis):
    async for message in broker.messages:
        if message.retain or not isinstance(message.payload, bytes):
            continue
        try:
            topic = str(message.topic)
            if topic.endswith("/demo-ack"):
                await asyncio.to_thread(store_ack, topic, message.payload)
                continue
            stored = await asyncio.to_thread(ingest, topic, message.payload)
            if stored and redis is not None:
                await redis.publish(f"siqaya:reading:{topic.split('/')[3]}", "received")
        except ValueError:
            logger.warning("Rejected MQTT payload")
        except SQLAlchemyError:
            logger.error("MQTT database write failed")
        except RedisError:
            logger.warning("Telemetry was stored but live notification failed")


async def dispatch(broker):
    while True:
        try:
            command = await asyncio.to_thread(next_command)
            if command is not None:
                topic = f"siqaya/v1/devices/{command.device_id}/demo-command"
                await broker.publish(topic, command.model_dump_json(), qos=1, retain=False)
                await asyncio.to_thread(published, command)
        except SQLAlchemyError:
            logger.error("Demo command database write failed")
        await asyncio.sleep(1)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(run())
