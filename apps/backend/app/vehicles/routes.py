"""Endpoints for vehicles. Only dispatchers use them."""

from datetime import UTC, datetime
from uuid import UUID

import psycopg.errors
from fastapi import APIRouter, BackgroundTasks, HTTPException
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import Db, Dispatcher
from app.domain.vehicle_types import VEHICLE_TYPES
from app.live import publish_vehicles
from app.vehicles.models import Vehicle, VehicleState
from app.vehicles.schemas import VehicleForm, VehicleList, VehicleOut, VehicleTypeOut
from app.vehicles.service import NO_SIGNAL_AFTER_S, load_vehicles

router = APIRouter()


@router.get("/vehicle-types")
def list_vehicle_types(_: Dispatcher) -> list[VehicleTypeOut]:
    return [VehicleTypeOut(id=t.id, label=t.label) for t in VEHICLE_TYPES.values()]


@router.get("/vehicles")
def list_vehicles(user: Dispatcher, db: Db) -> VehicleList:
    return VehicleList(
        server_time=datetime.now(UTC),
        no_signal_after_s=NO_SIGNAL_AFTER_S,
        vehicles=load_vehicles(db, user.tenant_id),
    )


def save(db: Session, form: VehicleForm) -> None:
    """Send the change to PostgreSQL and turn its refusals into clear messages."""
    try:
        db.flush()
    except IntegrityError as error:
        cause = error.orig
        if isinstance(cause, psycopg.errors.UniqueViolation):
            if cause.diag.constraint_name == "vehicles_tracker_id_key":
                raise HTTPException(409, "This tracker is already used by another vehicle.") from error
            raise HTTPException(409, f"You already have a vehicle called {form.name}.") from error
        if isinstance(cause, psycopg.errors.ForeignKeyViolation):
            raise HTTPException(404, "This city does not exist.") from error
        raise


@router.post("/vehicles", status_code=201)
def add_vehicle(user: Dispatcher, db: Db, form: VehicleForm, later: BackgroundTasks) -> VehicleOut:
    vehicle = Vehicle(**form.model_dump())
    db.add(vehicle)
    save(db, form)
    (out,) = load_vehicles(db, user.tenant_id, [vehicle.id])
    later.add_task(publish_vehicles, user.tenant_id, [out])  # runs after the change is saved
    return out


@router.put("/vehicles/{vehicle_id}")
def change_vehicle(
    user: Dispatcher, db: Db, vehicle_id: UUID, form: VehicleForm, later: BackgroundTasks
) -> VehicleOut:
    # Another company's vehicle is hidden by row-level security, so it is "not found" as well.
    vehicle = db.get(Vehicle, vehicle_id, with_for_update=True)
    if vehicle is None:
        raise HTTPException(404, "This vehicle does not exist.")
    if vehicle.tracker_id != form.tracker_id:
        # The last position came from the old tracker, so it says nothing about the new one.
        db.execute(delete(VehicleState).where(VehicleState.vehicle_id == vehicle_id))
    for field, value in form.model_dump().items():
        setattr(vehicle, field, value)
    save(db, form)
    (out,) = load_vehicles(db, user.tenant_id, [vehicle_id])
    later.add_task(publish_vehicles, user.tenant_id, [out])
    return out
