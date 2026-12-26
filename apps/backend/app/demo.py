"""Fill the database with the demo companies. Safe to run again: existing rows stay as they are.

Companies come from the Keycloak setup file, cities from the simulator's data files and vehicles from
the running simulator, so each fact is written down only once.
"""

import json
import os
from collections import Counter
from pathlib import Path
from statistics import mean
from typing import Any
from urllib.request import urlopen
from uuid import UUID

from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.companies.models import City, Tenant, point
from app.db import set_tenant
from app.domain.vehicle_types import VEHICLE_TYPES
from app.settings import settings
from app.vehicles.models import Vehicle

# The defaults work from the apps/backend folder. Docker sets both variables.
REALM_FILE = Path(os.getenv("DEMO_REALM_FILE", "../../infra/keycloak/realm-fleet.json"))
SIMULATOR_DATA = Path(os.getenv("DEMO_SIMULATOR_DATA", "../simulator/public/sim/data"))
SIMULATOR_URL = os.getenv("DEMO_SIMULATOR_URL", "http://127.0.0.1:4000")


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def city_row(city: dict[str, Any]) -> dict[str, Any]:
    """Turn one city of the simulator into a row. The map centre is the middle of its delivery areas."""
    areas = [area for zone in city["zones"].values() for area in zone["areas"]]
    return {
        "name": city["name"],
        "time_zone": city["timeZone"],
        "centre": point(round(mean(a["lat"] for a in areas), 4), round(mean(a["lon"] for a in areas), 4)),
        "rush_kmh": city["traffic"]["rushKmh"],
        "normal_kmh": city["traffic"]["normalKmh"],
        "rush_hours": city["traffic"]["rushHours"],
    }


def load_demo(session: Session) -> None:
    fleets = {fleet["id"]: fleet for fleet in read_json(SIMULATOR_DATA / "fleets.json")}
    cities = read_json(SIMULATOR_DATA / "cities.json")
    with urlopen(f"{SIMULATOR_URL}/api/vehicles", timeout=20) as answer:  # noqa: S310 (our own simulator)
        vehicles = json.load(answer)
    for company in read_json(REALM_FILE)["organizations"]:
        # The owner role must name the company too, because row-level security is forced for everyone.
        set_tenant(session, UUID(company["id"]))
        session.execute(
            insert(Tenant).values(id=company["id"], name=company["name"]).on_conflict_do_nothing()
        )
        demo_fleets = company["attributes"]["demo_fleets"]
        for city_id in sorted({fleets[f]["city"] for f in demo_fleets}):
            session.execute(insert(City).values(**city_row(cities[city_id])).on_conflict_do_nothing())
        city_ids = {name: id for name, id in session.execute(select(City.name, City.id))}
        numbers: Counter[str] = Counter()  # "E-bike 1", "E-bike 2" and so on, for each company
        for vehicle in vehicles:
            if vehicle["fleet_id"] not in demo_fleets:
                continue
            numbers[vehicle["type"]] += 1
            row = {
                "city_id": city_ids[vehicle["city"]],
                "name": f"{VEHICLE_TYPES[vehicle['type']].label} {numbers[vehicle['type']]}",
                "type": vehicle["type"],
                "max_load_kg": vehicle["max_load_kg"],
                "battery_kwh": vehicle["battery_kwh"],
                "tracker_id": vehicle["vehicle_id"],
            }
            session.execute(insert(Vehicle).values(**row).on_conflict_do_nothing())
        print(f"Demo company ready: {company['name']}")


if __name__ == "__main__":
    with Session(create_engine(settings.owner_database_url)) as session, session.begin():
        load_demo(session)
