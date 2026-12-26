"""The api program. Start it with: uvicorn app.api_main:app"""

import logging
import time
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute
from sqlalchemy import text

from app.companies.routes import router as companies_router
from app.db import engine
from app.live import router as live_router
from app.settings import settings
from app.vehicles.routes import router as vehicles_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("api")


def function_name(route: APIRoute) -> str:
    return route.name  # gives the generated TypeScript client short names


app = FastAPI(title="Fleet platform API", version="0.1.0", generate_unique_id_function=function_name)


@app.middleware("http")
async def log_request(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    """One line per request with the company, but no names, tokens or other personal data."""
    start = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        tenant = getattr(request.state, "tenant_id", "-")
        took_ms = (time.perf_counter() - start) * 1000
        if request.url.path != "/health":
            log.info(
                "%s %s status=%s ms=%.0f tenant=%s", request.method, request.url.path, status, took_ms, tenant
            )


# Browsers only let our own web page call this api.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.web_origin],
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(companies_router)
app.include_router(vehicles_router)
app.include_router(live_router)


@app.get("/health", include_in_schema=False)
def health() -> dict[str, str]:
    """Docker asks this to see if the api is alive and can reach the database."""
    with engine.connect() as connection:
        connection.execute(text("select 1"))
    return {"status": "ok"}
