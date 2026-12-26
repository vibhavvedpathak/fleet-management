"""The message format of the trackers. The simulator sends the same format as a real one would."""

from datetime import datetime, timedelta
from typing import Annotated, Any

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

TOPIC = "fleet/+/+/telemetry"  # fleet/<fleet id>/<tracker id>/telemetry
MAX_BYTES = 8_000


class Reading(BaseModel):
    """One message. A value outside these limits is a broken tracker, so the message is refused."""

    vehicle_id: str
    time: AwareDatetime
    status: Annotated[str, StringConstraints(max_length=40)]
    lat: Annotated[float, Field(ge=-90, le=90)]
    lon: Annotated[float, Field(ge=-180, le=180)]
    speed_kmh: Annotated[float, Field(ge=0, le=300)]
    battery_pct: Annotated[float, Field(ge=0, le=100)]
    charge_power_kw: Annotated[float, Field(ge=0, le=1000)] = 0
    odometer_km: Annotated[float, Field(ge=0, allow_inf_nan=False)] | None = None
    outside_temp_c: Annotated[float, Field(ge=-60, le=70)] | None = None
    sensors: dict[str, Any] = {}


def read_message(topic: str, payload: bytes, now: datetime) -> Reading:
    """Turn a raw message into a Reading, or raise ValueError with the reason."""
    if len(payload) > MAX_BYTES:
        raise ValueError("message is too large")
    if b"\\u0000" in payload:
        raise ValueError("message has a character that PostgreSQL cannot store")
    reading = Reading.model_validate_json(payload)
    # The topic says who is sending, because the broker can limit each tracker to its own topic.
    if topic.split("/")[2] != reading.vehicle_id:
        raise ValueError("the message names another vehicle than its topic")
    if not now - timedelta(days=1) < reading.time < now + timedelta(minutes=5):
        raise ValueError("the time is more than a day old or in the future")
    return reading
