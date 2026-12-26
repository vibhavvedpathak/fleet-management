"""Reading vehicles from the database. The api and the worker both use this, so they always agree."""

from collections.abc import Collection
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.vehicle_types import VEHICLE_TYPES
from app.vehicles.models import Vehicle, VehicleState
from app.vehicles.schemas import Fact, Live, VehicleOut

# A vehicle normally reports every 60 seconds. After three missed readings we say "no signal".
NO_SIGNAL_AFTER_S = 180


def to_out(vehicle: Vehicle, state: VehicleState | None) -> VehicleOut:
    kind = VEHICLE_TYPES[vehicle.type]
    live = None
    if state is not None:
        live = Live(
            time=state.time,
            lat=state.lat,
            lon=state.lon,
            speed_kmh=state.speed_kmh,
            battery_pct=state.battery_pct,
            charging=state.charge_power_kw > 0,
            facts=[Fact(label=label, value=value) for label, value in kind.facts(state.sensors)],
        )
    return VehicleOut(
        id=vehicle.id,
        city_id=vehicle.city_id,
        name=vehicle.name,
        type=vehicle.type,
        type_label=kind.label,
        max_load_kg=vehicle.max_load_kg,
        battery_kwh=vehicle.battery_kwh,
        tracker_id=vehicle.tracker_id,
        status=state.status if state else "unknown",
        live=live,
    )


def load_vehicles(db: Session, tenant_id: UUID, ids: Collection[UUID] | None = None) -> list[VehicleOut]:
    """The vehicles of one company with their newest reading. `ids` limits it to some of them.

    Row-level security already hides other companies from the api. The company is named here as well,
    because the worker's role can see the vehicles of all companies.
    """
    query = (
        select(Vehicle, VehicleState)
        .outerjoin(VehicleState, VehicleState.vehicle_id == Vehicle.id)
        .where(Vehicle.tenant_id == tenant_id)
        .order_by(Vehicle.name)
    )
    if ids is not None:
        query = query.where(Vehicle.id.in_(ids))
    return [to_out(vehicle, state) for vehicle, state in db.execute(query)]
