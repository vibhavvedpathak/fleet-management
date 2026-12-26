"""Vehicles, their newest state and all their readings."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

REPORT_COLUMNS = """
    time             timestamptz NOT NULL,
    tracker_status   text NOT NULL,
    lat              double precision NOT NULL,
    lon              double precision NOT NULL,
    speed_kmh        double precision NOT NULL,
    battery_pct      double precision NOT NULL,
    charge_power_kw  double precision NOT NULL,
    odometer_km      double precision,
    outside_temp_c   double precision,
    sensors          jsonb NOT NULL
"""


def upgrade() -> None:
    op.execute("""
        CREATE TABLE vehicles (
            id           uuid PRIMARY KEY DEFAULT uuidv7(),
            tenant_id    uuid NOT NULL DEFAULT current_tenant() REFERENCES tenants (id),
            city_id      uuid NOT NULL,
            name         text NOT NULL CHECK (btrim(name) <> ''),
            type         text NOT NULL,
            max_load_kg  double precision NOT NULL CHECK (max_load_kg > 0),
            battery_kwh  double precision NOT NULL CHECK (battery_kwh > 0),
            -- One tracker sits in one vehicle, across all companies.
            tracker_id   text UNIQUE,
            created_at   timestamptz NOT NULL DEFAULT now(),
            UNIQUE (tenant_id, id),
            -- Both columns together: the city must belong to the same company.
            FOREIGN KEY (tenant_id, city_id) REFERENCES cities (tenant_id, id)
        )
    """)
    op.execute("CREATE UNIQUE INDEX vehicles_name_per_tenant ON vehicles (tenant_id, lower(name))")

    op.execute(f"""
        CREATE TABLE vehicle_state (
            vehicle_id  uuid PRIMARY KEY,
            tenant_id   uuid NOT NULL DEFAULT current_tenant(),
            status      text NOT NULL,
            {REPORT_COLUMNS},
            FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id)
        )
    """)

    # One partition per day keeps the table fast, and an old day can later be removed at once.
    # The primary key also stops the same reading from being stored twice.
    op.execute(f"""
        CREATE TABLE vehicle_readings (
            vehicle_id  uuid NOT NULL,
            tenant_id   uuid NOT NULL DEFAULT current_tenant(),
            {REPORT_COLUMNS},
            PRIMARY KEY (vehicle_id, time),
            FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id)
        ) PARTITION BY RANGE (time)
    """)

    for table in ("vehicles", "vehicle_state", "vehicle_readings"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY own_company_only ON {table}
            USING (tenant_id = current_tenant())
            WITH CHECK (tenant_id = current_tenant())
        """)

    # A message only names its tracker. The worker must find the company behind it, so its role may
    # look at the vehicles of every company. It cannot change them, and everything it writes still
    # needs the right company.
    op.execute("CREATE POLICY worker_finds_company ON vehicles FOR SELECT TO fleet_worker USING (true)")

    op.execute("GRANT SELECT, INSERT, UPDATE ON vehicles TO fleet_app")
    op.execute("GRANT SELECT, DELETE ON vehicle_state TO fleet_app")
    op.execute("GRANT SELECT ON vehicle_readings TO fleet_app")
    op.execute("GRANT SELECT ON vehicles TO fleet_worker")
    op.execute("GRANT SELECT, INSERT, UPDATE ON vehicle_state TO fleet_worker")
    op.execute("GRANT SELECT, INSERT ON vehicle_readings TO fleet_worker")

    # Only the owner of a table can add a partition. SECURITY DEFINER lets the worker borrow that right
    # for this one job. Days are counted in UTC, whatever the time zone of the connection is.
    op.execute("""
        CREATE FUNCTION ensure_readings_partition(day date) RETURNS void
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
        DECLARE
            part text := 'vehicle_readings_' || to_char(day, 'YYYYMMDD');
        BEGIN
            IF day NOT BETWEEN current_date - 2 AND current_date + 2 THEN
                RAISE EXCEPTION 'no partition for %, it is too far from today', day;
            END IF;
            IF to_regclass(part) IS NOT NULL THEN
                RETURN;
            END IF;
            PERFORM pg_advisory_xact_lock(hashtext('ensure_readings_partition'));
            IF to_regclass(part) IS NULL THEN
                EXECUTE format('CREATE TABLE %I PARTITION OF vehicle_readings FOR VALUES FROM (%L) TO (%L)',
                               part, day::timestamptz, (day + 1)::timestamptz);
                EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', part);
                EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', part);
            END IF;
        END $$
    """)
    op.execute("REVOKE ALL ON FUNCTION ensure_readings_partition(date) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION ensure_readings_partition(date) TO fleet_worker")


def downgrade() -> None:
    op.execute("DROP FUNCTION ensure_readings_partition(date)")
    op.execute("DROP TABLE vehicle_readings")
    op.execute("DROP TABLE vehicle_state")
    op.execute("DROP TABLE vehicles")
