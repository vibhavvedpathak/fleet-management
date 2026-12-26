"""Endpoints for the signed-in user, their company and its cities."""

import psycopg.errors
from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.auth import CurrentUser, Db, Dispatcher
from app.companies.models import City, Tenant, point
from app.companies.schemas import CityOut, Company, Me, NewCity

router = APIRouter()


@router.get("/me")
def me(user: CurrentUser, db: Db) -> Me:
    # No "where" is needed: row-level security shows this login only its own company.
    company = db.scalar(select(Tenant))
    if company is None:
        raise HTTPException(403, "Your company is not set up yet.")
    return Me(name=user.name, role=user.role, company=Company.model_validate(company))


@router.get("/cities")
def list_cities(_: Dispatcher, db: Db) -> list[CityOut]:
    cities = db.scalars(select(City).order_by(City.created_at, City.name))
    return [CityOut.model_validate(city) for city in cities]


@router.post("/cities", status_code=201)
def add_city(_: Dispatcher, db: Db, new: NewCity) -> CityOut:
    city = City(centre=point(new.lat, new.lon), **new.model_dump(exclude={"lat", "lon"}))
    db.add(city)
    try:
        db.flush()  # sends the INSERT now, so a duplicate name shows up here
    except IntegrityError as error:
        if isinstance(error.orig, psycopg.errors.UniqueViolation):
            raise HTTPException(409, f"You already have a city called {new.name}.") from error
        raise
    db.refresh(city)
    return CityOut.model_validate(city)
