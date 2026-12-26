"""What the api accepts and returns for vehicles."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.companies.schemas import Name
from app.domain.vehicle_types import VEHICLE_TYPES, VehicleStatus

TrackerId = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[A-Za-z0-9_-]+$")
]


class VehicleForm(BaseModel):
    """The form for a new vehicle, and also for changing one."""

    model_config = ConfigDict(extra="forbid")

    city_id: UUID
    name: Name
    type: str
    max_load_kg: Annotated[float, Field(gt=0, le=50_000)]
    battery_kwh: Annotated[float, Field(gt=0, le=2_000)]
    tracker_id: TrackerId | None

    @field_validator("type")
    @classmethod
    def known_type(cls, value: str) -> str:
        if value not in VEHICLE_TYPES:
            raise ValueError(f"Choose one of: {', '.join(VEHICLE_TYPES)}.")
        return value


class VehicleTypeOut(BaseModel):
    id: str
    label: str


class Fact(BaseModel):
    label: str
    value: str


class Live(BaseModel):
    """The newest reading of a vehicle."""

    time: datetime
    lat: float
    lon: float
    speed_kmh: float
    battery_pct: float
    charging: bool
    facts: list[Fact]


class VehicleOut(BaseModel):
    id: UUID
    city_id: UUID
    name: str
    type: str
    type_label: str
    max_load_kg: float
    battery_kwh: float
    tracker_id: str | None
    status: VehicleStatus
    live: Live | None  # empty if the vehicle never reported anything


class VehicleList(BaseModel):
    server_time: datetime
    no_signal_after_s: int
    vehicles: list[VehicleOut]
