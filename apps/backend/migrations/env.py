"""Alembic starts here. Migrations run as fleet_owner, the role that owns the tables."""

from alembic import context
from sqlalchemy import create_engine

from app.settings import settings

# The tests pass their own database address. Otherwise the normal one is used.
url = context.config.attributes.get("url", settings.owner_database_url)

with create_engine(url).connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
