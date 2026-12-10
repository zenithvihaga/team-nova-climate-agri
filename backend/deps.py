"""Authentication and authorisation dependencies.

All token failures return the same 401 envelope ("Authentication required") so
clients cannot distinguish expired, forged, malformed or revoked tokens.
Role, DS and demo status are always re-read from the database.
"""

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .db import get_connection
from .security import ExpiredTokenError, InvalidTokenError, decode_access_token

AUTH_FAILURE_MESSAGE = "Authentication required"

# auto_error=False so missing credentials produce our locked envelope, not FastAPI's.
bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="BearerAuth",
    description="JWT from POST /api/auth/login or /api/auth/officer-claim",
)


class AuthException(HTTPException):
    """HTTPException subclass that carries a locked-envelope error code."""

    def __init__(self, status_code: int, error_code: str, message: str) -> None:
        self.error_code = error_code
        super().__init__(status_code=status_code, detail=message)


def _unauthorized() -> AuthException:
    return AuthException(401, "UNAUTHORIZED", AUTH_FAILURE_MESSAGE)


def identity_allowed(is_demo: int | bool) -> bool:
    """Demo identities are valid only while DEMO_MODE=1."""
    return settings.demo_mode or not bool(is_demo)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    """Validate the Bearer JWT and return {user_id, role, ds_id, is_demo}.

    ds_id is never taken from the request body; it comes from the verified token
    and must match the database record.
    """
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()

    try:
        claims = decode_access_token(credentials.credentials)
    except (ExpiredTokenError, InvalidTokenError):
        raise _unauthorized() from None

    sub_id = int(claims["sub"])  # format validated in decode_access_token

    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, role, ds_id, is_demo FROM users WHERE id = ?",
            (sub_id,),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        raise _unauthorized()
    if row["role"] != claims["role"] or row["ds_id"] != claims["ds_id"]:
        raise _unauthorized()
    if not identity_allowed(row["is_demo"]):
        raise _unauthorized()

    return {
        "user_id": row["id"],
        "role": row["role"],
        "ds_id": row["ds_id"],
        "is_demo": bool(row["is_demo"]),
    }


def require_officer(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "officer":
        raise AuthException(403, "FORBIDDEN_ROLE", "This endpoint requires the officer role")
    return user


def require_farmer(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "farmer":
        raise AuthException(403, "FORBIDDEN_ROLE", "This endpoint requires the farmer role")
    return user
