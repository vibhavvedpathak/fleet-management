"""Live updates reach the dashboards of one company only. These tests use the real Redis."""

import time
from collections.abc import Iterator
from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient
from starlette.testclient import WebSocketTestSession
from starlette.websockets import WebSocketDisconnect

from tests.conftest import TENANT_A, TENANT_B, Login, LoginMaker
from tests.test_vehicles import add_city, form


@contextmanager
def dashboard(api: TestClient, login: Login) -> Iterator[WebSocketTestSession]:
    with api.websocket_connect("/live") as socket:
        socket.send_json({"token": login["Authorization"].removeprefix("Bearer ")})
        assert socket.receive_json() == {"ready": True}
        yield socket


def test_a_change_reaches_only_its_own_company(api: TestClient, login: LoginMaker) -> None:
    a, b = login(TENANT_A), login(TENANT_B)
    city_a, city_b = add_city(api, a), add_city(api, b)
    with dashboard(api, a) as screen_a, dashboard(api, b) as screen_b:
        api.post("/vehicles", headers=a, json=form(city_a, name="Bike of A"))
        api.post("/vehicles", headers=b, json=form(city_b, name="Bike of B"))
        # The first message on each screen is its own. A leak would show the other one first or second.
        assert [v["name"] for v in screen_a.receive_json()["vehicles"]] == ["Bike of A"]
        assert [v["name"] for v in screen_b.receive_json()["vehicles"]] == ["Bike of B"]


def test_bad_logins_and_riders_get_nothing(api: TestClient, login: LoginMaker) -> None:
    rider = login(role="rider")["Authorization"].removeprefix("Bearer ")
    expired = login(exp=int(time.time()) - 5)["Authorization"].removeprefix("Bearer ")
    for first_message, code in (
        ('{"token": "nonsense"}', 4401),
        ("hello", 4401),
        (f'{{"token": "{expired}"}}', 4401),
        (f'{{"token": "{rider}"}}', 4403),
    ):
        with api.websocket_connect("/live") as socket:
            socket.send_text(first_message)
            with pytest.raises(WebSocketDisconnect) as closed:
                socket.receive_json()
            assert closed.value.code == code


def test_the_connection_ends_when_the_login_expires(api: TestClient, login: LoginMaker) -> None:
    with dashboard(api, login(exp=int(time.time()) + 2)) as socket:
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
        assert closed.value.code == 4401
