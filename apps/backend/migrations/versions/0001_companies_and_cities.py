"""Companies, their cities and the rules that keep companies apart."""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Returns the company that app/db.py set for this transaction, or NULL if none was set.
    # A comparison with NULL is never true, so a forgotten company means no rows, not all rows.
    op.execute("""
        CREATE FUNCTION current_tenant() RETURNS uuid
        LANGUAGE sql STABLE
        RETURN nullif(current_setting('app.tenant_id', true), '')::uuid
    """)

    op.execute("""
        CREATE TABLE tenants (
            id          uuid PRIMARY KEY,
            name        text NOT NULL CHECK (btrim(name) <> ''),
            created_at  timestamptz NOT NULL DEFAULT now()
        )
    """)

    op.execute("""
        CREATE TABLE cities (
            id          uuid PRIMARY KEY DEFAULT uuidv7(),
            tenant_id   uuid NOT NULL DEFAULT current_tenant() REFERENCES tenants (id),
            name        text NOT NULL CHECK (btrim(name) <> ''),
            time_zone   text NOT NULL,
            centre      geometry(Point, 4326) NOT NULL,
            rush_kmh    double precision NOT NULL CHECK (rush_kmh > 0),
            normal_kmh  double precision NOT NULL CHECK (normal_kmh >= rush_kmh),
            rush_hours  jsonb NOT NULL,
            active      boolean NOT NULL DEFAULT true,
            created_at  timestamptz NOT NULL DEFAULT now(),
            -- Later tables point to (tenant_id, id), so they can never use another company's city.
            UNIQUE (tenant_id, id)
        )
    """)
    # "Pune" and "pune" count as the same name, but only within one company.
    op.execute("CREATE UNIQUE INDEX cities_name_per_tenant ON cities (tenant_id, lower(name))")

    # Row-level security: PostgreSQL itself hides other companies' rows.
    # FORCE applies the rule to the owner of the table as well.
    for table, column in (("tenants", "id"), ("cities", "tenant_id")):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY own_company_only ON {table}
            USING ({column} = current_tenant())
            WITH CHECK ({column} = current_tenant())
        """)

    # The api can read its company and work with cities. It cannot create companies or delete cities.
    op.execute("GRANT SELECT ON tenants TO fleet_app")
    op.execute("GRANT SELECT, INSERT, UPDATE ON cities TO fleet_app")


def downgrade() -> None:
    op.execute("DROP TABLE cities")
    op.execute("DROP TABLE tenants")
    op.execute("DROP FUNCTION current_tenant()")
