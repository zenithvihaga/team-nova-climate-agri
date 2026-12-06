"""Password hashing and JWT handling.

JWT validation is strict: signature (HS256 only), issuer, expiry, issued-at and
the required claims sub/role/ds_id are all mandatory, and every claim is
type-checked before any membership test or database lookup.
"""

import re
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings
from .constants import VALID_DS_IDS

MAX_PASSWORD_BYTES = 72
MIN_PASSWORD_CHARS = 8
TOKEN_EXPIRE_HOURS = 24
TOKEN_ISSUER = "team-nova-api"
TOKEN_ALGORITHM = "HS256"
MAX_TOKEN_CHARS = 4096
CLOCK_LEEWAY_S = 30
SUPPORTED_ROLES: frozenset[str] = frozenset({"officer", "farmer"})

_SUB_RE = re.compile(r"^[1-9][0-9]{0,17}$")

# Pre-generated dummy hash used for constant-time login comparison when the phone
# is not found. Prevents timing-based user enumeration.
_DUMMY_HASH = "$2b$12$REA7gwbC7TV043QuDS0oAeopJkqspJCkmOZNQ7EmCkRMuvvY8gz8O"


class ExpiredTokenError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


def hash_password(plain: str) -> str:
    if not isinstance(plain, str):
        raise ValueError("Password must be a string")
    encoded = plain.encode("utf-8")
    if len(encoded) > MAX_PASSWORD_BYTES:
        raise ValueError(
            f"Password must not exceed {MAX_PASSWORD_BYTES} bytes when UTF-8 encoded"
        )
    if len(plain) < MIN_PASSWORD_CHARS:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_CHARS} characters")
    return bcrypt.hashpw(encoded, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        encoded = plain.encode("utf-8")
        if len(encoded) > MAX_PASSWORD_BYTES:
            return False
        return bcrypt.checkpw(encoded, hashed.encode("utf-8"))
    except Exception:
        return False


def dummy_verify(plain: str) -> None:
    """Run bcrypt against a dummy hash to equalise timing for unknown users."""
    verify_password(plain, _DUMMY_HASH)


def create_access_token(payload: dict) -> str:
    now = datetime.now(tz=timezone.utc)
    data = {
        "sub": str(payload["sub"]),
        "role": payload["role"],
        "ds_id": payload["ds_id"],
        "iss": TOKEN_ISSUER,
        "iat": now,
        "exp": now + timedelta(hours=TOKEN_EXPIRE_HOURS),
    }
    return jwt.encode(data, settings.jwt_secret, algorithm=TOKEN_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT. Raises ExpiredTokenError or InvalidTokenError."""
    if not isinstance(token, str) or not token or len(token) > MAX_TOKEN_CHARS:
        raise InvalidTokenError("Token is invalid")
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[TOKEN_ALGORITHM],
            issuer=TOKEN_ISSUER,
            leeway=CLOCK_LEEWAY_S,
            options={
                "require": ["exp", "iat", "iss", "sub", "role", "ds_id"],
                "verify_signature": True,
                "verify_exp": True,
                "verify_iat": True,
                "verify_iss": True,
            },
        )
    except jwt.ExpiredSignatureError as exc:
        raise ExpiredTokenError("Token has expired") from exc
    except (jwt.InvalidTokenError, TypeError, ValueError) as exc:
        raise InvalidTokenError("Token is invalid") from exc

    if not isinstance(claims, dict):
        raise InvalidTokenError("Token is invalid")

    sub = claims.get("sub")
    role = claims.get("role")
    ds_id = claims.get("ds_id")
    exp = claims.get("exp")
    iat = claims.get("iat")

    # Type checks first: unhashable or non-string values must never reach `in`.
    if not isinstance(sub, str) or not _SUB_RE.match(sub):
        raise InvalidTokenError("Token is invalid")
    if not isinstance(role, str) or role not in SUPPORTED_ROLES:
        raise InvalidTokenError("Token is invalid")
    if not isinstance(ds_id, str) or ds_id not in VALID_DS_IDS:
        raise InvalidTokenError("Token is invalid")
    for numeric in (exp, iat):
        if isinstance(numeric, bool) or not isinstance(numeric, (int, float)):
            raise InvalidTokenError("Token is invalid")
    if exp - iat > TOKEN_EXPIRE_HOURS * 3600 + CLOCK_LEEWAY_S:
        raise InvalidTokenError("Token is invalid")

    return claims
