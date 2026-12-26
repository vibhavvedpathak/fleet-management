"""Shared test setup.

The tests use the real PostgreSQL, because row-level security only exists there. They use their own
database, "fleet_test", so they never touch the demo data. Logins are signed with a key made here,
so Keycloak does not have to run. The browser test in e2e/ covers the real login.
"""

import os

TEST_DB = os.getenv("TEST_DB_ADDRESS", "127.0.0.1:5433/fleet_test")
OWNER_URL = (
    f"postgresql+psycopg://fleet_owner:{os.getenv('FLEET_OWNER_PASSWORD', 'local-only-owner')}@{TEST_DB}"
)
# This must happen before the app is imported, because the app connects with these settings.
os.environ["DATABASE_URL"] = (
    f"postgresql+psycopg://fleet_app:{os.getenv('FLEET_APP_PASSWORD', 'local-only-app')}@{TEST_DB}"
)
os.environ["OWNER_DATABASE_URL"] = OWNER_URL

import time  # noqa: E402
from collections.abc import Callable, Iterator  # noqa: E402
from types import SimpleNamespace  # noqa: E402
from typing import Any  # noqa: E402
from uuid import UUID, uuid4  # noqa: E402

import jwt  # noqa: E402
import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import rsa  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import Engine, create_engine, text  # noqa: E402

from app import auth  # noqa: E402
from app.api_main import app  # noqa: E402
from app.settings import settings  # noqa: E402

TENANT_A = UUID("00000000-0000-4000-8000-00000000000a")
TENANT_B = UUID("00000000-0000-4000-8000-00000000000b")

OUR_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)

type Login = dict[str, str]
type LoginMaker = Callable[..., Login]


@pytest.fixture(scope="session")
def owner() -> Iterator[Engine]:
    """The test database with fresh tables, as the role that owns them."""
    assert TEST_DB.endswith("_test"), "the tests empty the tables, so they only run on a test database"
    config = Config("alembic.ini")
    config.attributes["url"] = OWNER_URL
    command.downgrade(config, "base")  # also proves that the migrations can be undone
    command.upgrade(config, "head")
    engine = create_engine(OWNER_URL)
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def two_companies(owner: Engine) -> None:
    """Every test starts with two companies and no other rows."""
    with owner.begin() as db:
        db.execute(text("truncate tenants cascade"))
        for tenant, name in ((TENANT_A, "Company A"), (TENANT_B, "Company B")):
            db.execute(text("select set_config('app.tenant_id', :id, true)"), {"id": str(tenant)})
            db.execute(
                text("insert into tenants (id, name) values (:id, :name)"), {"id": tenant, "name": name}
            )


@pytest.fixture
def login(monkeypatch: pytest.MonkeyPatch) -> LoginMaker:
    """Make the header of a signed-in user. Any part of the token can be changed to test bad ones."""
    monkeypatch.setattr(
        auth.login_keys, "get_signing_key_from_jwt", lambda _: SimpleNamespace(key=OUR_KEY.public_key())
    )

    def make(tenant: UUID = TENANT_A, role: str = "dispatcher", key: Any = OUR_KEY, **changes: Any) -> Login:
        claims = {
            "iss": settings.login_issuer,
            "aud": ["fleet-api", "account"],
            "sub": str(uuid4()),
            "exp": int(time.time()) + 60,
            "name": "Test Person",
            "realm_access": {"roles": ["offline_access", role]},
            "company": {"some-company": {"id": str(tenant)}},
        } | changes
        return {"Authorization": f"Bearer {jwt.encode(claims, key, algorithm='RS256')}"}

    return make


@pytest.fixture
def api() -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client
