"""Live updates: worker or api -> Redis -> every open dashboard of that company.

Redis only passes messages on. The truth is in PostgreSQL, so a lost message is never lost data:
the dashboard loads the full list again whenever it reconnects.
"""

import asyncio
import logging
import time
from collections.abc import Sequence
from uuid import UUID

import jwt
import redis
import redis.asyncio
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ValidationError

from app.auth import read_token, user_from_claims
from app.settings import settings
from app.vehicles.schemas import VehicleOut

log = logging.getLogger("live")
router = APIRouter()
publisher = redis.Redis.from_url(settings.redis_url, socket_timeout=2, socket_connect_timeout=2)

SIGN_IN_AGAIN = 4401  # our own closing codes; the dashboard knows them
NOT_ALLOWED = 4403


class VehiclesChanged(BaseModel):
    vehicles: Sequence[VehicleOut]


class Hello(BaseModel):
    token: str


def channel(tenant_id: UUID) -> str:
    return f"tenant:{tenant_id}:vehicles"


def publish_vehicles(tenant_id: UUID, vehicles: Sequence[VehicleOut]) -> None:
    try:
        publisher.publish(channel(tenant_id), VehiclesChanged(vehicles=vehicles).model_dump_json())
    except redis.RedisError as error:
        # The change itself is already saved, so do not fail because of this.
        log.warning("live update not sent tenant=%s: %s", tenant_id, error)


async def forward(socket: WebSocket, messages: redis.asyncio.client.PubSub) -> None:
    async for message in messages.listen():
        if message["type"] == "message":
            await socket.send_text(message["data"].decode())


async def wait_for_goodbye(socket: WebSocket) -> None:
    """The dashboard sends nothing after its hello, so this only ends when it disconnects."""
    while (await socket.receive())["type"] != "websocket.disconnect":
        pass


@router.websocket("/live")
async def live(socket: WebSocket) -> None:
    await socket.accept()
    # Browsers cannot send a login header here, and a token in the address would end up in logs.
    # So the token is the first message.
    try:
        hello = Hello.model_validate_json(await asyncio.wait_for(socket.receive_text(), timeout=10))
        claims = await asyncio.to_thread(read_token, hello.token)
        user = user_from_claims(claims)
    except WebSocketDisconnect:
        return
    except TimeoutError, KeyError, ValidationError, jwt.PyJWTError, HTTPException:
        await socket.close(SIGN_IN_AGAIN)
        return
    if user.role != "dispatcher":
        await socket.close(NOT_ALLOWED)
        return

    connection = redis.asyncio.Redis.from_url(settings.redis_url)
    try:
        async with connection.pubsub() as messages:
            await messages.subscribe(channel(user.tenant_id))
            await socket.send_text('{"ready": true}')  # now the dashboard loads the full list, without a gap
            tasks = [
                asyncio.create_task(forward(socket, messages)),
                asyncio.create_task(wait_for_goodbye(socket)),
            ]
            # Stop when either ends, or when the login expires. The dashboard then returns with a new token.
            done, open_tasks = await asyncio.wait(
                tasks, timeout=max(0, claims["exp"] - time.time()), return_when=asyncio.FIRST_COMPLETED
            )
            for task in open_tasks:
                task.cancel()
            await asyncio.gather(*open_tasks, return_exceptions=True)
            if not done:
                await socket.close(SIGN_IN_AGAIN)
            elif tasks[0] in done and (error := tasks[0].exception()):
                raise error
    except redis.RedisError as error:
        log.warning("live connection ended tenant=%s: %s", user.tenant_id, error)
        await socket.close(1011)
    except WebSocketDisconnect:
        pass
    finally:
        await connection.aclose()
