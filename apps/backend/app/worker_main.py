"""The worker program. Start it with: python -m app.worker_main

It reads vehicle messages from Mosquitto, saves them in batches and announces what changed.
"""

import asyncio
import logging
from datetime import UTC, datetime
from pathlib import Path

import aiomqtt
from sqlalchemy.exc import InterfaceError, OperationalError

from app.integrations.tracker_messages import TOPIC, Reading, read_message
from app.live import publish_vehicles
from app.settings import settings
from app.vehicles.readings import save_readings

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("worker")

ALIVE = Path("/tmp/worker-alive")  # noqa: S108 (Docker checks how old this file is)
MAX_BATCH = 1_000
MAX_PAUSE_S = 30


def save_and_announce(batch: list[Reading]) -> None:
    for tenant_id, vehicles in save_readings(batch).items():
        publish_vehicles(tenant_id, vehicles)
        log.info("saved tenant=%s vehicles=%d", tenant_id, len(vehicles))


async def save_loop(queue: asyncio.Queue[Reading]) -> None:
    """Collect readings for a second, then save them together. That is much cheaper than one by one."""
    while True:
        batch = [await queue.get()]
        await asyncio.sleep(1)
        while len(batch) < MAX_BATCH and not queue.empty():
            batch.append(queue.get_nowait())
        pause = 1
        while True:
            try:
                await asyncio.to_thread(save_and_announce, batch)
                break
            except OperationalError, InterfaceError:  # the database is away, so keep the batch and wait
                log.warning("database not reachable, trying %d readings again in %d s", len(batch), pause)
                await asyncio.sleep(pause)
                pause = min(pause * 2, MAX_PAUSE_S)
            except Exception:  # trying again would fail in the same way and block everything after it
                log.exception("lost a batch of %d readings", len(batch))
                break


async def read_loop(queue: asyncio.Queue[Reading]) -> None:
    pause = 1
    while True:
        try:
            # With a fixed name and clean_session=False, Mosquitto keeps messages for us during a restart.
            async with aiomqtt.Client(
                settings.mqtt_host, settings.mqtt_port, identifier="fleet-worker", clean_session=False
            ) as client:
                await client.subscribe(TOPIC, qos=1)
                log.info("connected to mosquitto")
                pause = 1
                async for message in client.messages:
                    if not isinstance(message.payload, bytes):
                        continue
                    try:
                        reading = read_message(str(message.topic), message.payload, datetime.now(UTC))
                    except ValueError as error:
                        log.warning("refused a message on %s: %s", message.topic, str(error).splitlines()[0])
                        continue
                    await queue.put(reading)
        except aiomqtt.MqttError as error:
            log.warning("mosquitto not reachable (%s), trying again in %d s", error, pause)
            await asyncio.sleep(pause)
            pause = min(pause * 2, MAX_PAUSE_S)


async def alive_loop() -> None:
    while True:
        ALIVE.touch()
        await asyncio.sleep(5)


async def main() -> None:
    queue: asyncio.Queue[Reading] = asyncio.Queue(maxsize=20_000)
    async with asyncio.TaskGroup() as tasks:
        tasks.create_task(read_loop(queue))
        tasks.create_task(save_loop(queue))
        tasks.create_task(alive_loop())


if __name__ == "__main__":
    asyncio.run(main())
