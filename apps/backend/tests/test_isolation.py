"""P5: a company never sees or changes another company's data, even if our own code has a mistake."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import ProgrammingError

from app.db import engine, tenant_session
from tests.conftest import TENANT_A, TENANT_B, LoginMaker
from tests.test_cities import PUNE


def test_each_company_sees_only_its_own_cities(api: TestClient, login: LoginMaker) -> None:
    a, b = login(TENANT_A), login(TENANT_B)
    api.post("/cities", headers=a, json=PUNE)
    assert api.get("/cities", headers=b).json() == []
    # B can use the same name, and learns nothing about A from it.
    assert api.post("/cities", headers=b, json=PUNE).status_code == 201
    assert len(api.get("/cities", headers=a).json()) == 1
    assert len(api.get("/cities", headers=b).json()) == 1


def test_database_hides_other_companies_without_any_where(api: TestClient, login: LoginMaker) -> None:
    api.post("/cities", headers=login(TENANT_A), json=PUNE)
    with tenant_session(TENANT_B) as db:
        assert db.scalars(text("select name from tenants")).all() == ["Company B"]
        assert db.scalar(text("select count(*) from cities")) == 0
        changed = db.execute(text("update cities set name = 'stolen' returning id")).all()
        assert changed == []


def test_database_refuses_rows_for_another_company() -> None:
    insert = text("""
        insert into cities (tenant_id, name, time_zone, centre, rush_kmh, normal_kmh, rush_hours)
        values (:tenant, 'X', 'UTC', 'SRID=4326;POINT(0 0)', 1, 1, '[]')
    """)
    with pytest.raises(ProgrammingError, match="row-level security"), tenant_session(TENANT_A) as db:
        db.execute(insert, {"tenant": TENANT_B})


def test_the_company_is_forgotten_when_the_connection_is_reused() -> None:
    with tenant_session(TENANT_A) as db:
        first = db.scalar(text("select pg_backend_pid()"))
        assert db.scalar(text("select count(*) from tenants")) == 1
    with engine.connect() as reused:
        assert reused.scalar(text("select pg_backend_pid()")) == first  # really the same connection
        assert reused.scalar(text("select count(*) from tenants")) == 0


def test_app_role_has_no_special_rights() -> None:
    with engine.connect() as db:
        role = db.execute(
            text("select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user")
        ).one()
        assert tuple(role) == ("fleet_app", False, False)
        assert db.scalar(text("select count(*) from pg_tables where tableowner = current_user")) == 0


def test_every_table_is_protected(owner: Engine) -> None:
    """Fails as soon as somebody adds a table without row-level security."""
    with owner.connect() as db:
        unprotected = db.scalars(
            text("""
                select relname from pg_class
                where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
                  and pg_get_userbyid(relowner) = 'fleet_owner'
                  and relname <> 'alembic_version'
                  and not (relrowsecurity and relforcerowsecurity)
            """)
        ).all()
    assert unprotected == []
