"""C8: a company adds a city by itself, and mistakes are explained."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import LoginMaker

PUNE: dict[str, Any] = {
    "name": "Pune",
    "time_zone": "Asia/Kolkata",
    "lat": 18.52,
    "lon": 73.856,
    "rush_kmh": 16,
    "normal_kmh": 22,
    "rush_hours": [[17, 21], [8, 11]],
}


def test_add_a_city_and_see_it_in_the_list(api: TestClient, login: LoginMaker) -> None:
    me = login()
    added = api.post("/cities", headers=me, json=PUNE)
    assert added.status_code == 201
    city = added.json()
    assert city == PUNE | {"id": city["id"], "active": True, "rush_hours": [[8, 11], [17, 21]]}
    assert api.get("/cities", headers=me).json() == [city]


def test_the_same_name_twice_is_refused(api: TestClient, login: LoginMaker) -> None:
    me = login()
    assert api.post("/cities", headers=me, json=PUNE).status_code == 201
    again = api.post("/cities", headers=me, json=PUNE | {"name": " pune "})
    assert again.status_code == 409
    assert again.json()["detail"] == "You already have a city called pune."
    assert len(api.get("/cities", headers=me).json()) == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"name": "  "}, "at least 1 character"),
        ({"time_zone": "India"}, "Unknown time zone"),
        ({"lat": 118}, "less than or equal to 90"),
        ({"rush_kmh": 0}, "greater than 0"),
        ({"rush_kmh": 30}, "cannot be higher than the normal speed"),
        ({"rush_hours": [[11, 8]]}, "must start before it ends"),
        ({"rush_hours": [[8, 12], [11, 14]]}, "must not overlap"),
        ({"tenant_id": "00000000-0000-4000-8000-00000000000b"}, "Extra inputs are not permitted"),
    ],
)
def test_mistakes_are_explained(
    api: TestClient, login: LoginMaker, change: dict[str, Any], message: str
) -> None:
    answer = api.post("/cities", headers=login(), json=PUNE | change)
    assert answer.status_code == 422
    assert message in answer.text
