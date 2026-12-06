import bcrypt
import jwt
from datetime import datetime, timezone, timedelta

from .config import settings
from .constants import VALID_DS_IDS

MAX_PASSWORD_BYTES = 72
TOKEN_EXPIRE_HOURS = 24
SUPPORTED_ROLES: frozenset[str] = frozenset({"officer", "farmer"})

# Pre-generated dummy hash used for constant-time login comparison when the phone
# is not found. Prevents timing-based user enumeration (D3 fix).
# Generated with: bcrypt.hashpw(b'__nova_dummy_sentinel__', bcrypt.gensalt())
_DUMMY_HASH = "$2b$12$REA7gwbC7TV043QuDS0oAeopJkqspJCkmOZNQ7EmCkRMuvvY8gz8O"


class ExpiredTokenError(Exception):
    pass


class InvalidTokenError(Exception):
    pass


def hash_password(plain: str) -> str:
    encoded = plain.encode("utf-8")
    if len(encoded) > MAX_PASSWORD_BYTES:
        raise ValueError(
            f"Password must not exceed {MAX_PASSWORD_BYTES} bytes when UTF-8 encoded"
        )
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
    """Run bcrypt verify against a dummy hash to equalize timing for unknown users.

    Always returns None (result discarded). Call this when the user is not found
    in the database before returning the same 401 that a wrong-password returns.
    """
    verify_password(plain, _DUMMY_HASH)


def create_access_token(payload: dict) -> str:
    data = dict(payload)
    data["exp"] = datetime.now(tz=timezone.utc) + timedelta(hours=TOKEN_EXPIRE_HOURS)
    return jwt.encode(data, settings.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT. Raises ExpiredTokenError or InvalidTokenError.

    Validates: signature, expiry, and required claims sub/role/ds_id with correct types.
    """
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.ExpiredSignatureError as exc:
        raise ExpiredTokenError("Token has expired") from exc
    except jwt.InvalidTokenError as exc:
        raise InvalidTokenError("Token is invalid") from exc

    # D4 — validate required claims
    sub = claims.get("sub")
    role = claims.get("role")
    ds_id = claims.get("ds_id")

    if not isinstance(sub, str) or not sub:
        raise InvalidTokenError("Token missing required claim: sub")
    if role not in SUPPORTED_ROLES:
        raise InvalidTokenError("Token has invalid or missing role claim")
    if ds_id not in VALID_DS_IDS:
        raise InvalidTokenError("Token has invalid or missing ds_id claim")

    return claims
