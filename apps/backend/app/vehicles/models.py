"""Tables for vehicles and what their trackers report."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import FetchedValue, Float, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.domain.vehicle_types import VehicleStatus


class Vehicle(Base):
    """The facts a dispatcher enters. tracker_id is empty until a tracker is built in."""

    __tablename__ = "vehicles"

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=FetchedValue())
    tenant_id: Mapped[UUID] = mapped_column(server_default=FetchedValue())
    city_id: Mapped[UUID]
    name: Mapped[str]
    type: Mapped[str]
    max_load_kg: Mapped[float] = mapped_column(Float)
    battery_kwh: Mapped[float] = mapped_column(Float)
    tracker_id: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=FetchedValue())


class Report:
    """The columns that a stored reading and the latest state have in common."""

    time: Mapped[datetime]
    tracker_status: Mapped[str]
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    speed_kmh: Mapped[float] = mapped_column(Float)
    battery_pct: Mapped[float] = mapped_column(Float)
    charge_power_kw: Mapped[float] = mapped_column(Float)
    odometer_km: Mapped[float | None] = mapped_column(Float)
    outside_temp_c: Mapped[float | None] = mapped_column(Float)
    sensors: Mapped[dict[str, Any]] = mapped_column(JSONB)


class VehicleState(Report, Base):
    """The newest reading of each vehicle: one row per vehicle."""

    __tablename__ = "vehicle_state"

    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), primary_key=True)
    tenant_id: Mapped[UUID] = mapped_column(server_default=FetchedValue())
    status: Mapped[VehicleStatus]


class VehicleReading(Report, Base):
    """All readings. PostgreSQL keeps each day in its own part of this table (a partition)."""

    __tablename__ = "vehicle_readings"

    vehicle_id: Mapped[UUID] = mapped_column(primary_key=True)
    time: Mapped[datetime] = mapped_column(primary_key=True)
    tenant_id: Mapped[UUID] = mapped_column(server_default=FetchedValue())
