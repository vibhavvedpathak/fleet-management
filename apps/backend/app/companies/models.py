"""Tables for companies and their cities. The migration in migrations/versions creates them."""

from datetime import datetime
from uuid import UUID

from geoalchemy2 import Geometry
from sqlalchemy import FetchedValue, Float, ForeignKey, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, column_property, mapped_column

from app.db import Base


class Tenant(Base):
    """A company that uses the platform. Its id is the organization id in Keycloak."""

    __tablename__ = "tenants"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    name: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=FetchedValue())


class City(Base):
    """A city a company works in (C8). A city is a row, never code."""

    __tablename__ = "cities"

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=FetchedValue())
    # PostgreSQL fills this in from the signed-in company, so our code cannot choose a wrong one.
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), server_default=FetchedValue())
    name: Mapped[str]
    time_zone: Mapped[str]
    centre: Mapped[str] = mapped_column(Geometry("POINT", srid=4326), deferred=True)
    rush_kmh: Mapped[float] = mapped_column(Float)
    normal_kmh: Mapped[float] = mapped_column(Float)
    rush_hours: Mapped[list[list[int]]] = mapped_column(JSONB)
    active: Mapped[bool] = mapped_column(server_default=FetchedValue())
    created_at: Mapped[datetime] = mapped_column(server_default=FetchedValue())

    # PostGIS stores a point as (x, y), which means (longitude, latitude).
    lat: Mapped[float] = column_property(func.ST_Y(centre, type_=Float))
    lon: Mapped[float] = column_property(func.ST_X(centre, type_=Float))


def point(lat: float, lon: float) -> str:
    """A map position in the text form that PostGIS understands."""
    return f"SRID=4326;POINT({lon} {lat})"
