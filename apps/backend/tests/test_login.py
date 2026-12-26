"""Only a valid login gets in, and the company and role come from the login alone."""

import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import OTHER_KEY, TENANT_A, TENANT_B, LoginMaker


def test_me_shows_name_role_and_company(api: TestClient, login: LoginMaker) -> None:
    answer = api.get("/me", headers=login(TENANT_B, "rider"))
    assert answer.status_code == 200
    assert answer.json() == {
        "name": "Test Person",
        "role": "rider",
        "company": {"id": str(TENANT_B), "name": "Company B"},
    }


@pytest.mark.parametrize("path", ["/me", "/cities"])
def test_no_login_is_refused(api: TestClient, path: str) -> None:
    assert api.get(path).status_code == 401


@pytest.mark.parametrize(
    "changes",
    [
        pytest.param({"exp": int(time.time()) - 5}, id="expired"),
        pytest.param({"iss": "http://evil.example/realms/fleet"}, id="wrong sender"),
        pytest.param({"aud": "another-app"}, id="made for another app"),
        pytest.param({"key": OTHER_KEY}, id="signed with a wrong key"),
    ],
)
def test_bad_tokens_are_refused(api: TestClient, login: LoginMaker, changes: dict[str, Any]) -> None:
    assert api.get("/me", headers=login(**changes)).status_code == 401


def test_nonsense_token_is_refused(api: TestClient) -> None:
    assert api.get("/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401


@pytest.mark.parametrize(
    "changes",
    [
        pytest.param({"company": {}}, id="no company"),
        pytest.param(
            {"company": {"a": {"id": str(TENANT_A)}, "b": {"id": str(TENANT_B)}}}, id="two companies"
        ),
        pytest.param({"realm_access": {"roles": ["offline_access"]}}, id="no role"),
        pytest.param(
            {"company": {"c": {"id": "00000000-0000-4000-8000-00000000000c"}}}, id="unknown company"
        ),
    ],
)
def test_logins_without_one_company_and_a_role_are_refused(
    api: TestClient, login: LoginMaker, changes: dict[str, Any]
) -> None:
    assert api.get("/me", headers=login(**changes)).status_code == 403


def test_riders_cannot_use_dispatcher_endpoints(api: TestClient, login: LoginMaker) -> None:
    rider = login(role="rider")
    assert api.get("/cities", headers=rider).status_code == 403
    assert api.post("/cities", headers=rider, json={}).status_code == 403


def test_only_our_web_page_may_call_from_a_browser(api: TestClient) -> None:
    def allowed(origin: str) -> str | None:
        answer = api.get("/health", headers={"Origin": origin})
        value: str | None = answer.headers.get("access-control-allow-origin")
        return value

    assert allowed("http://localhost:3000") == "http://localhost:3000"
    assert allowed("http://evil.example") is None
