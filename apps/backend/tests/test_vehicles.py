"""C2, C6: vehicles are added and changed with a form, and each company sees only its own (P5)."""

from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from tests.conftest import TENANT_A, TENANT_B, Login, LoginMaker
from tests.test_cities import PUNE


def add_city(api: TestClient, login: Login) -> str:
    city_id: str = api.post("/cities", headers=login, json=PUNE).json()["id"]
    return city_id


def form(city_id: str, **changes: Any) -> dict[str, Any]:
    return {
        "city_id": city_id,
        "name": "Bike 1",
        "type": "ebike",
        "max_load_kg": 15,
        "battery_kwh": 0.85,
        "tracker_id": None,
    } | changes


def test_a_new_vehicle_without_tracker_has_no_live_data(api: TestClient, login: LoginMaker) -> None:
    me = login()
    city_id = add_city(api, me)
    added = api.post("/vehicles", headers=me, json=form(city_id))
    assert added.status_code == 201
    vehicle = added.json()
    assert (vehicle["type_label"], vehicle["status"], vehicle["live"]) == ("E-bike", "unknown", None)
    listed = api.get("/vehicles", headers=me).json()
    assert listed["vehicles"] == [vehicle]
    assert listed["no_signal_after_s"] == 180


def test_change_a_vehicle(api: TestClient, login: LoginMaker) -> None:
    me = login()
    city_id = add_city(api, me)
    vehicle = api.post("/vehicles", headers=me, json=form(city_id)).json()
    changed = api.put(
        f"/vehicles/{vehicle['id']}", headers=me, json=form(city_id, name="Bike 7", max_load_kg=12)
    )
    assert changed.status_code == 200
    assert changed.json() == vehicle | {"name": "Bike 7", "max_load_kg": 12}


@pytest.mark.parametrize(
    ("change", "status", "message"),
    [
        ({"type": "spaceship"}, 422, "Choose one of: ebike, reefer."),
        ({"name": " "}, 422, "at least 1 character"),
        ({"max_load_kg": 0}, 422, "greater than 0"),
        ({"tracker_id": "a/b"}, 422, "pattern"),
        ({"name": "Bike 2", "city_id": str(uuid4())}, 404, "This city does not exist."),
        ({"name": "BIKE 1"}, 409, "You already have a vehicle called BIKE 1."),
        ({"name": "Bike 2", "tracker_id": "t-1"}, 409, "This tracker is already used by another vehicle."),
        ({"tenant_id": str(TENANT_B)}, 422, "Extra inputs are not permitted"),
    ],
)
def test_mistakes_are_explained(
    api: TestClient, login: LoginMaker, change: dict[str, Any], status: int, message: str
) -> None:
    me = login()
    city_id = add_city(api, me)
    assert api.post("/vehicles", headers=me, json=form(city_id, tracker_id="t-1")).status_code == 201
    answer = api.post("/vehicles", headers=me, json=form(city_id) | change)
    assert answer.status_code == status
    assert message in answer.text


def test_other_companies_cannot_see_change_or_borrow_anything(api: TestClient, login: LoginMaker) -> None:
    a, b = login(TENANT_A), login(TENANT_B)
    city_a, city_b = add_city(api, a), add_city(api, b)
    vehicle = api.post("/vehicles", headers=a, json=form(city_a)).json()

    assert api.get("/vehicles", headers=b).json()["vehicles"] == []
    stolen = api.put(f"/vehicles/{vehicle['id']}", headers=b, json=form(city_b, name="Stolen"))
    assert stolen.status_code == 404
    # B cannot put a vehicle into A's city either. The database refuses it.
    assert api.post("/vehicles", headers=b, json=form(city_a)).status_code == 404
    assert api.get("/vehicles", headers=a).json()["vehicles"] == [vehicle]


@pytest.mark.parametrize(
    ("method", "path"), [("GET", "/vehicles"), ("GET", "/vehicle-types"), ("POST", "/vehicles")]
)
def test_only_dispatchers(api: TestClient, login: LoginMaker, method: str, path: str) -> None:
    assert api.request(method, path).status_code == 401
    assert api.request(method, path, headers=login(role="rider"), json={}).status_code == 403
