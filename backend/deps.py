from fastapi import Depends, Header, HTTPException

from .db import get_connection
from .envelope import error
from .security import SUPPORTED_ROLES, ExpiredTokenError, InvalidTokenError, decode_access_token


class AuthException(HTTPException):
    """HTTPException subclass that carries a locked-envelope error code.

    main.py registers a handler that serialises this into the locked envelope
    instead of FastAPI's default {"detail": "..."} shape.
    """

    def __init__(self, status_code: int, error_code: str, message: str) -> None:
        self.error_code = error_code
        super().__init__(status_code=status_code, detail=message)


def _extract_bearer(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise AuthException(401, "UNAUTHORIZED", "Missing or invalid Authorization header")
    return authorization[len("Bearer "):]


async def get_current_user(
    authorization: str | None = Header(default=None),
) -> dict:
    """FastAPI dependency that extracts and validates a Bearer JWT.

    Returns a dict: {user_id: int, role: str, ds_id: str}.
    Raises AuthException (401 or 403) on any failure.

    Security guarantees:
    - Rejects missing, malformed, expired, wrong-secret, alg=none, and structurally
      incomplete tokens (decode_access_token validates required claims).
    - Verifies the subject user still exists in the database and that the token
      claims are consistent with the stored account state.
    - ds_id is NEVER taken from the request body — always from the verified token
      and confirmed against the database record.
    """
    token = _extract_bearer(authorization)

    try:
        claims = decode_access_token(token)
    except ExpiredTokenError:
        raise AuthException(401, "UNAUTHORIZED", "Token has expired")
    except InvalidTokenError:
        raise AuthException(401, "UNAUTHORIZED", "Token is invalid")

    try:
        sub_id = int(claims["sub"])
    except (ValueError, KeyError):
        raise AuthException(401, "UNAUTHORIZED", "Token is invalid")

    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, role, ds_id FROM users WHERE id = ?",
            (sub_id,),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        raise AuthException(401, "UNAUTHORIZED", "User account no longer exists")

    if row["role"] != claims["role"] or row["ds_id"] != claims["ds_id"]:
        raise AuthException(401, "UNAUTHORIZED", "Token claims do not match account state")

    return {"user_id": row["id"], "role": row["role"], "ds_id": row["ds_id"]}


def require_officer(user: dict = Depends(get_current_user)) -> dict:
    """Dependency that additionally requires the officer role."""
    if user["role"] != "officer":
        raise AuthException(403, "FORBIDDEN_ROLE", "This endpoint requires the officer role")
    return user


def require_farmer(user: dict = Depends(get_current_user)) -> dict:
    """Dependency that additionally requires the farmer role."""
    if user["role"] != "farmer":
        raise AuthException(403, "FORBIDDEN_ROLE", "This endpoint requires the farmer role")
    return user
