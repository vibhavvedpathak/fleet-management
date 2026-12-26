"""What the api accepts and returns. Pydantic checks every value before our code runs."""

from typing import Annotated
from uuid import UUID
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.auth import Role

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
SpeedKmh = Annotated[float, Field(gt=0, le=120)]
Hour = Annotated[int, Field(ge=0, le=24)]


class Company(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str


class Me(BaseModel):
    name: str
    role: Role
    company: Company


class NewCity(BaseModel):
    model_config = ConfigDict(extra="forbid")  # an unknown field, such as tenant_id, is an error

    name: Name
    time_zone: str
    lat: Annotated[float, Field(ge=-90, le=90)]
    lon: Annotated[float, Field(ge=-180, le=180)]
    rush_kmh: SpeedKmh
    normal_kmh: SpeedKmh
    rush_hours: Annotated[list[tuple[Hour, Hour]], Field(max_length=4)]

    @field_validator("time_zone")
    @classmethod
    def known_time_zone(cls, value: str) -> str:
        if value not in available_timezones():
            raise ValueError("Unknown time zone. Use a name such as Asia/Kolkata.")
        return value

    @field_validator("rush_hours")
    @classmethod
    def hours_in_order(cls, value: list[tuple[int, int]]) -> list[tuple[int, int]]:
        value = sorted(value)
        if any(start >= end for start, end in value):
            raise ValueError("Each rush hour must start before it ends.")
        if any(first[1] > second[0] for first, second in zip(value, value[1:], strict=False)):
            raise ValueError("Rush hours must not overlap.")
        return value

    @model_validator(mode="after")
    def rush_is_slower(self) -> NewCity:
        if self.rush_kmh > self.normal_kmh:
            raise ValueError("Rush-hour speed cannot be higher than the normal speed.")
        return self


class CityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    time_zone: str
    lat: float
    lon: float
    rush_kmh: float
    normal_kmh: float
    rush_hours: list[tuple[int, int]]
    active: bool
