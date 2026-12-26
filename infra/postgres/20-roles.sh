#!/bin/bash
# Runs once, when the database volume is created. PostGIS is already installed at this point.
#   fleet_owner  owns the tables and runs migrations
#   fleet_app    used by the api. It owns nothing and cannot skip row-level security.
#   fleet_worker used by the worker. Same limits, but it may look up which company a tracker belongs to.
set -euo pipefail

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v owner_password="$FLEET_OWNER_PASSWORD" -v app_password="$FLEET_APP_PASSWORD" -v worker_password="$FLEET_WORKER_PASSWORD" <<'SQL'
CREATE ROLE fleet_owner LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'owner_password';
CREATE ROLE fleet_app    LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'app_password';
CREATE ROLE fleet_worker LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'worker_password';
ALTER DATABASE fleet OWNER TO fleet_owner;
CREATE DATABASE fleet_test OWNER fleet_owner TEMPLATE template_postgis; -- for the automated tests
SQL
