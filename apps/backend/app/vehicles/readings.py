"""Saving a batch of readings. The worker calls this about once per second."""

import logging
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC
from typing import Any
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, sessionmaker

from app.db import new_session, tenant_session
from app.domain.vehicle_types import VEHICLE_TYPES
from app.integrations.tracker_messages import Reading
from app.vehicles.models import Vehicle, VehicleReading, VehicleState
from app.vehicles.schemas import VehicleOut
from app.vehicles.service import load_vehicles

log = logging.getLogger("readings")


def save_readings(
    readings: Sequence[Reading], sessions: sessionmaker[Session] = new_session
) -> dict[UUID, list[VehicleOut]]:
    """Store the readings and return the vehicles whose newest state changed, for each company.

    Safe to run twice with the same readings: the second time changes nothing.
    """
    with sessions.begin() as db:
        # Which company does each tracker belong to? Only the registered vehicle decides that.
        query = select(Vehicle.tracker_id, Vehicle.id, Vehicle.tenant_id, Vehicle.type).where(
            Vehicle.tracker_id.in_({r.vehicle_id for r in readings})
        )
        owners = {row.tracker_id: (row.id, row.tenant_id, row.type) for row in db.execute(query)}
        for day in {r.time.astimezone(UTC).date() for r in readings}:
            db.execute(text("select ensure_readings_partition(:day)"), {"day": day})

    if unknown := {r.vehicle_id for r in readings} - owners.keys():
        log.warning("ignored readings of %d unregistered trackers, such as %s", len(unknown), min(unknown))

    rows: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    kinds: dict[UUID, str] = {}
    for reading in readings:
        if reading.vehicle_id in owners:
            vehicle_id, tenant_id, kind = owners[reading.vehicle_id]
            kinds[vehicle_id] = kind
            values = reading.model_dump(exclude={"vehicle_id", "status"})
            rows[tenant_id].append(values | {"vehicle_id": vehicle_id, "tracker_status": reading.status})

    changed: dict[UUID, list[VehicleOut]] = {}
    for tenant_id, company_rows in rows.items():
        with tenant_session(tenant_id, sessions) as db:
            db.execute(insert(VehicleReading).values(company_rows).on_conflict_do_nothing())

            newest = {row["vehicle_id"]: row for row in sorted(company_rows, key=lambda row: row["time"])}
            states = [
                row | {"status": VEHICLE_TYPES[kinds[vehicle_id]].status(row["tracker_status"])}
                for vehicle_id, row in newest.items()
            ]
            upsert = insert(VehicleState).values(states)
            upsert = upsert.on_conflict_do_update(
                index_elements=[VehicleState.vehicle_id],
                set_={name: upsert.excluded[name] for name in states[0] if name != "vehicle_id"},
                # A late message must not replace a newer state.
                where=upsert.excluded.time > VehicleState.time,
            )
            ids = db.scalars(upsert.returning(VehicleState.vehicle_id)).all()
            if ids:
                changed[tenant_id] = load_vehicles(db, tenant_id, ids)
    return changed
