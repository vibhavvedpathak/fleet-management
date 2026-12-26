"""Settings come from environment variables. The defaults fit the local Docker setup only."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    # fleet_app may read and write rows, but row-level security always applies to it.
    database_url: str = os.getenv(
        "DATABASE_URL", "postgresql+psycopg://fleet_app:local-only-app@127.0.0.1:5433/fleet"
    )
    # fleet_owner owns the tables. Only migrations and the demo data use it.
    owner_database_url: str = os.getenv(
        "OWNER_DATABASE_URL", "postgresql+psycopg://fleet_owner:local-only-owner@127.0.0.1:5433/fleet"
    )
    # The address the browser sees. It is written inside every token.
    login_issuer: str = os.getenv("LOGIN_ISSUER", "http://localhost:8080/realms/fleet")
    # Where the api fetches the public keys. Inside Docker this is a different address.
    login_keys_url: str = os.getenv(
        "LOGIN_KEYS_URL", "http://localhost:8080/realms/fleet/protocol/openid-connect/certs"
    )
    redis_url: str = os.getenv("REDIS_URL", "redis://127.0.0.1:6380")
    mqtt_host: str = os.getenv("MQTT_HOST", "127.0.0.1")
    mqtt_port: int = int(os.getenv("MQTT_PORT", "1883"))
    web_origin: str = os.getenv("WEB_ORIGIN", "http://localhost:3000")


settings = Settings()
