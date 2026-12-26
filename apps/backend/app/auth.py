"""Who is calling? Every request is checked here, using the login token from Keycloak."""

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated, Any, Literal
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import tenant_session
from app.settings import settings

Role = Literal["dispatcher", "rider"]

bearer = HTTPBearer(auto_error=False)
login_keys = jwt.PyJWKClient(settings.login_keys_url, timeout=5)


@dataclass(frozen=True)
class User:
    login_id: UUID
    name: str
    role: Role
    tenant_id: UUID


def read_token(token: str) -> dict[str, Any]:
    """Check the signature, sender, audience and expiry time, then return the token's contents."""
    key = login_keys.get_signing_key_from_jwt(token)
    claims: dict[str, Any] = jwt.decode(
        token,
        key.key,
        algorithms=["RS256"],
        issuer=settings.login_issuer,
        audience="fleet-api",
        options={"require": ["exp", "iss", "aud", "sub"]},
    )
    return claims


def user_from_claims(claims: dict[str, Any]) -> User:
    """Company and role come only from the verified token, never from anything the caller sends."""
    companies = claims.get("company")
    if not isinstance(companies, dict) or len(companies) != 1:
        raise HTTPException(403, "Your login must belong to exactly one company.")
    roles = claims.get("realm_access", {}).get("roles", [])
    role: Role
    if "dispatcher" in roles:
        role = "dispatcher"
    elif "rider" in roles:
        role = "rider"
    else:
        raise HTTPException(403, "Your login has no role yet.")
    (company,) = companies.values()
    return User(
        login_id=UUID(claims["sub"]),
        name=claims.get("name", ""),
        role=role,
        tenant_id=UUID(company["id"]),
    )


def current_user(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> User:
    if credentials is None:
        raise HTTPException(401, "Please sign in.", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = read_token(credentials.credentials)
    except jwt.PyJWKClientConnectionError as error:
        raise HTTPException(503, "The login service is not reachable.") from error
    except jwt.PyJWTError as error:
        raise HTTPException(
            401,
            "Your login is not valid any more. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error
    user = user_from_claims(claims)
    request.state.tenant_id = user.tenant_id  # for the log line
    return user


def dispatcher_only(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != "dispatcher":
        raise HTTPException(403, "Only dispatchers can do this.")
    return user


def database(user: Annotated[User, Depends(current_user)]) -> Iterator[Session]:
    with tenant_session(user.tenant_id) as session:
        yield session


# Short names for the endpoints. "Db" already knows the caller's company.
# scope="function" saves the changes before the answer is sent, so "created" is never said too early.
CurrentUser = Annotated[User, Depends(current_user)]
Dispatcher = Annotated[User, Depends(dispatcher_only)]
Db = Annotated[Session, Depends(database, scope="function")]
