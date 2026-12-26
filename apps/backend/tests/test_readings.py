"""C2, C4: messages of trackers are checked, stored once, and reach the right company."""

import json
import os
import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from app.db import tenant_session
from app.domain.vehicle_types import VEHICLE_TYPES
from app.integrations.tracker_messages import Reading, read_message
from app.vehicles.readings import save_readings
from tests.conftest import TENANT_A, TENANT_B, TEST_DB, LoginMaker
from tests.test_vehicles import add_city, form

NOW = datetime.now(UTC).replace(microsecond=0)


def message(tracker: str = "t-a", **changes: Any) -> dict[str, Any]:
    return {
        "vehicle_id": tracker,
        "time": NOW.isoformat(),
        "status": "riding",
        "lat": 19.1,
        "lon": 72.9,
        "speed_kmh": 18,
        "battery_pct": 64.5,
        "sensors": {"load_kg": 3.5, "battery_temp_c": 31},
    } | changes


def reading(tracker: str = "t-a", **changes: Any) -> Reading:
    return Reading.model_validate(message(tracker, **changes))


@pytest.fixture
def worker() -> Iterator[sessionmaker[Session]]:
    """Connects with the worker's own role, so its limits are tested too."""
    password = os.getenv("FLEET_WORKER_PASSWORD", "local-only-worker")
    engine = create_engine(f"postgresql+psycopg://fleet_worker:{password}@{TEST_DB}")
    yield sessionmaker(engine)
    engine.dispose()


@pytest.fixture
def two_bikes(api: TestClient, login: LoginMaker) -> None:
    """Company A has a bike with tracker t-a, company B one with t-b."""
    for tenant, tracker in ((TENANT_A, "t-a"), (TENANT_B, "t-b")):
        me = login(tenant)
        answer = api.post("/vehicles", headers=me, json=form(add_city(api, me), tracker_id=tracker))
        assert answer.status_code == 201


@pytest.mark.usefixtures("two_bikes")
def test_a_batch_reaches_the_right_companies(
    api: TestClient, login: LoginMaker, worker: sessionmaker[Session]
) -> None:
    changed = save_readings([reading("t-a"), reading("t-b", battery_pct=20)], worker)
    assert {tenant: [v.tracker_id for v in vehicles] for tenant, vehicles in changed.items()} == {
        TENANT_A: ["t-a"],
        TENANT_B: ["t-b"],
    }
    (vehicle,) = api.get("/vehicles", headers=login(TENANT_A)).json()["vehicles"]
    assert vehicle["status"] == "in_delivery"
    assert vehicle["live"]["battery_pct"] == 64.5
    assert vehicle["live"]["facts"] == [
        {"label": "Load", "value": "3.5 kg"},
        {"label": "Battery temperature", "value": "31 °C"},
    ]


@pytest.mark.usefixtures("two_bikes")
def test_repeated_and_late_messages(worker: sessionmaker[Session]) -> None:
    newest = reading(status="waiting")
    late = reading(time=(NOW - timedelta(minutes=5)).isoformat(), status="riding")
    assert list(save_readings([newest], worker)) == [TENANT_A]
    assert save_readings([newest], worker) == {}  # the same message again changes nothing
    assert save_readings([late], worker) == {}  # a late one is stored, but the newest state stays
    with tenant_session(TENANT_A) as db:
        assert db.scalar(text("select status from vehicle_state")) == "idle"
        assert db.scalar(text("select count(*) from vehicle_readings")) == 2


@pytest.mark.usefixtures("two_bikes")
def test_unregistered_trackers_are_ignored(worker: sessionmaker[Session]) -> None:
    assert list(save_readings([reading("nobody"), reading("t-a")], worker)) == [TENANT_A]


@pytest.mark.usefixtures("two_bikes")
def test_the_day_of_a_reading_is_counted_in_utc(worker: sessionmaker[Session]) -> None:
    """Both sides of midnight, written in Mumbai time, must find their partition."""
    midnight = NOW.replace(hour=0, minute=0, second=0)
    mumbai = timezone(timedelta(hours=5, minutes=30))
    times = [midnight - timedelta(seconds=1), midnight]
    save_readings([reading(time=t.astimezone(mumbai).isoformat()) for t in times], worker)
    with tenant_session(TENANT_A) as db:
        assert db.scalar(text("select count(distinct tableoid) from vehicle_readings")) == 2


@pytest.mark.usefixtures("two_bikes")
def test_a_new_tracker_forgets_the_old_position(
    api: TestClient, login: LoginMaker, worker: sessionmaker[Session]
) -> None:
    me = login()
    save_readings([reading()], worker)
    (vehicle,) = api.get("/vehicles", headers=me).json()["vehicles"]
    same = {key: vehicle[key] for key in form("")}
    kept = api.put(f"/vehicles/{vehicle['id']}", headers=me, json=same | {"name": "Renamed"}).json()
    assert kept["live"] is not None
    moved = api.put(f"/vehicles/{vehicle['id']}", headers=me, json=same | {"tracker_id": "t-new"}).json()
    assert (moved["live"], moved["status"]) == (None, "unknown")


@pytest.mark.usefixtures("two_bikes")
def test_the_worker_role_can_look_up_companies_but_nothing_more(worker: sessionmaker[Session]) -> None:
    with worker.begin() as db:  # no company set
        assert db.scalar(text("select count(*) from vehicles")) == 2
    save_readings([reading()], worker)
    with worker.begin() as db:
        assert db.scalar(text("select count(*) from vehicle_state")) == 0
    with pytest.raises(ProgrammingError, match="permission denied"), worker.begin() as db:
        db.execute(text("update vehicles set name = 'x'"))
    with pytest.raises(ProgrammingError, match="too far from today"), worker.begin() as db:
        db.execute(text("select ensure_readings_partition('2020-01-01')"))


@pytest.mark.usefixtures("two_bikes")
def test_other_companies_readings_stay_hidden(worker: sessionmaker[Session], owner: Engine) -> None:
    save_readings([reading()], worker)
    with tenant_session(TENANT_B) as db:
        assert db.scalar(text("select count(*) from vehicle_state")) == 0
        assert db.scalar(text("select count(*) from vehicle_readings")) == 0
    with owner.connect() as db:
        part = db.scalar(text("select relname from pg_class where relname ~ '^vehicle_readings_2' limit 1"))
    # Going around the main table does not help either.
    with pytest.raises(ProgrammingError, match="permission denied"), tenant_session(TENANT_B) as db:
        db.execute(text(f"select * from {part}"))  # noqa: S608 (the name comes from PostgreSQL)


@pytest.mark.parametrize(
    ("changes", "reason"),
    [
        ({"lat": 200}, "lat"),
        ({"battery_pct": 101}, "battery_pct"),
        ({"battery_pct": "NaN"}, "battery_pct"),
        ({"time": "2026-12-26T10:00:00"}, "time"),
        ({"time": (NOW + timedelta(hours=1)).isoformat()}, "in the future"),
        ({"time": (NOW - timedelta(days=2)).isoformat()}, "more than a day old"),
        ({"vehicle_id": "t-b"}, "another vehicle"),
        ({"sensors": {"note": "\0"}}, "cannot store"),
        ({"sensors": {"note": "x" * 9000}}, "too large"),
    ],
)
def test_bad_messages_are_refused(changes: dict[str, Any], reason: str) -> None:
    payload = json.dumps(message() | changes).encode()
    with pytest.raises(ValueError, match=reason):
        read_message("fleet/f/t-a/telemetry", payload, NOW)


def test_good_and_broken_json() -> None:
    assert read_message("fleet/f/t-a/telemetry", json.dumps(message()).encode(), NOW).vehicle_id == "t-a"
    with pytest.raises(ValueError, match="JSON"):
        read_message("fleet/f/t-a/telemetry", b"{oops", NOW)


@pytest.mark.parametrize("kind", VEHICLE_TYPES)
def test_we_know_every_status_word_of_the_simulator(kind: str) -> None:
    source = Path(f"../simulator/public/sim/types/{kind}.js").read_text(encoding="utf-8")
    words = set(re.findall(r"this\.status = '(\w+)'", source)) | set(
        re.findall(r"goTo\([^\n]*?, '(\w+)'\)", source)
    )
    assert len(words) >= 6
    assert words == set(VEHICLE_TYPES[kind].statuses)
