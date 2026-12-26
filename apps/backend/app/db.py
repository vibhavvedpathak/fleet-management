"""Database connection. Every query about a company runs inside `tenant_session`."""

from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.settings import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)
new_session = sessionmaker(engine)


class Base(DeclarativeBase):
    """Parent of all table classes."""


def set_tenant(session: Session, tenant_id: UUID) -> None:
    """Tell PostgreSQL which company this transaction belongs to.

    The last argument (true) is the same as SET LOCAL: PostgreSQL forgets the value when the
    transaction ends, so the next request that reuses this connection cannot inherit it.
    """
    session.execute(text("select set_config('app.tenant_id', :tenant, true)"), {"tenant": str(tenant_id)})


@contextmanager
def tenant_session(tenant_id: UUID, sessions: sessionmaker[Session] = new_session) -> Iterator[Session]:
    """One transaction for one company. It saves at the end, or undoes everything after an error."""
    with sessions.begin() as session:
        set_tenant(session, tenant_id)
        yield session
