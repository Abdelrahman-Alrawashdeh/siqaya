import asyncio
import os

from fastapi import WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import select

from .access import permissions
from .db import Device, Farm, LoginSession, Membership, Session, Zone, now

redis_url = os.environ.get("REDIS_URL")


def authorize(token_digest, org_id, device_id):
    with Session() as db:
        user_id = db.scalar(select(LoginSession.user_id).where(
            LoginSession.digest == token_digest, LoginSession.expires_at > now()
        ))
        return user_id is not None and "telemetry.read" in permissions(db, db.get(Membership, (user_id, org_id))) and db.scalar(
            select(Device.id).join(Zone).join(Farm).where(
                Device.id == device_id, Device.active.is_(True), Farm.org_id == org_id
            )
        ) is not None


async def stream(websocket: WebSocket, org_id: str, device_id: str, token_digest: str):
    origin = websocket.headers.get("origin")
    host = websocket.headers.get("host")
    configured_origin = os.environ.get("SIQAYA_WEB_ORIGIN")
    allowed_origins = {configured_origin} if configured_origin else {f"https://{host}", f"http://{host}"}
    if origin not in allowed_origins or not await asyncio.to_thread(
        authorize, token_digest, org_id, device_id
    ):
        await websocket.close(code=1008)
        return
    if not redis_url:
        await websocket.close(code=1013)
        return
    await websocket.accept()
    try:
        async with Redis.from_url(redis_url) as redis:
            async with redis.pubsub() as pubsub:
                await pubsub.subscribe(f"siqaya:reading:{device_id}")
                while True:
                    event = await pubsub.get_message(ignore_subscribe_messages=True, timeout=10)
                    if not await asyncio.to_thread(authorize, token_digest, org_id, device_id):
                        await websocket.close(code=1008)
                        return
                    # Data stays behind the authenticated REST endpoint.
                    await websocket.send_json({"type": "telemetry" if event else "ping"})
    except WebSocketDisconnect:
        return
    except RedisError:
        await websocket.close(code=1013)
