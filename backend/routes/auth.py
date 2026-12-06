import hmac
import json
import logging
import re
import sqlite3
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_validator

from ..constants import VALID_DS_IDS
from ..config import settings
from ..db import get_connection
from ..envelope import error, ok
from ..security import (  # noqa: F401
    ExpiredTokenError,
    InvalidTokenError,
    create_access_token,
    dummy_verify,
    hash_password,
    verify_password,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])

_CLAIM_CODE_RE = re.compile(r"^AGRI-([A-Z]{3})-([A-Z]{3})-2026$")


# ---------------------------------------------------------------------------
# D1 — Officer claim codes loaded from secret source at module load
# ---------------------------------------------------------------------------

def _load_claim_codes(nova_data_dir: str) -> dict[str, str] | None:
    """Load officer claim codes from data/officer_codes.json if it exists."""
    codes_path = Path(nova_data_dir) / "officer_codes.json"
    if not codes_path.exists():
        return None
    try:
        with open(codes_path, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            logger.error("officer_codes.json must be a JSON object mapping ds_id to code")
            return None
        return {str(k): str(v) for k, v in data.items()}
    except Exception as exc:  # noqa: BLE001
        logger.error("Failed to load officer_codes.json: %s", exc)
        return None


_CLAIM_CODES: dict[str, str] | None = _load_claim_codes(settings.nova_data_dir)

if _CLAIM_CODES is not None:
    _CODES_MODE = "secret"
elif settings.demo_mode:
    _CODES_MODE = "demo"
    logger.warning(
        "DEMO MODE active: officer claim codes are not verified against a secret source. "
        "data/officer_codes.json was not found. This configuration is UNSAFE for production."
    )
else:
    _CODES_MODE = "locked"
    logger.error(
        "Officer provisioning is LOCKED: data/officer_codes.json not found and DEMO_MODE is 0. "
        "Create data/officer_codes.json or set DEMO_MODE=1 to allow officer registration."
    )


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------

class OfficerClaimRequest(BaseModel):
    phone: str
    password: str
    claim_code: str

    @field_validator("phone", "password", "claim_code")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("field must not be blank")
        return v


class LoginRequest(BaseModel):
    phone: str
    password: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/officer-claim", status_code=201)
def officer_claim(body: OfficerClaimRequest) -> JSONResponse:
    if _CODES_MODE == "locked":
        return JSONResponse(
            status_code=503,
            content=error(
                "SERVICE_UNAVAILABLE",
                "Officer provisioning requires administrator-issued claim codes. "
                "Contact the system administrator.",
            ),
        )

    m = _CLAIM_CODE_RE.match(body.claim_code)
    if not m:
        return JSONResponse(
            status_code=400,
            content=error("BAD_REQUEST", "Invalid officer claim code format"),
        )

    ds_id = f"{m.group(1)}-{m.group(2)}"
    if ds_id not in VALID_DS_IDS:
        return JSONResponse(
            status_code=400,
            content=error("BAD_REQUEST", "DS division is not in the pilot scope"),
        )

    # D1 — verify against secret source with constant-time comparison
    if _CODES_MODE == "secret":
        expected = _CLAIM_CODES.get(ds_id)  # type: ignore[union-attr]
        if expected is None:
            return JSONResponse(
                status_code=400,
                content=error("BAD_REQUEST", "No claim code has been issued for this DS division"),
            )
        if not hmac.compare_digest(body.claim_code, expected):
            return JSONResponse(
                status_code=400,
                content=error("BAD_REQUEST", "Invalid officer claim code"),
            )

    try:
        pw_hash = hash_password(body.password)
    except ValueError as exc:
        return JSONResponse(
            status_code=400,
            content=error("BAD_REQUEST", str(exc)),
        )

    conn = get_connection()
    try:
        try:
            with conn:
                user_id: int = conn.execute(
                    "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'officer', ?, ?)",
                    (body.phone, ds_id, pw_hash),
                ).lastrowid  # type: ignore[assignment]
                conn.execute(
                    "INSERT INTO officer_claims (ds_id, user_id) VALUES (?, ?)",
                    (ds_id, user_id),
                )
        except sqlite3.IntegrityError as exc:
            msg = str(exc)
            if "officer_claims.ds_id" in msg:
                return JSONResponse(
                    status_code=403,
                    content=error("DS_ALREADY_CLAIMED", "This DS division has already been claimed"),
                )
            return JSONResponse(
                status_code=409,
                content=error("BAD_REQUEST", "Phone number is already registered"),
            )

        token = create_access_token({"sub": str(user_id), "role": "officer", "ds_id": ds_id})
        return JSONResponse(
            status_code=201,
            content=ok({"token": token, "role": "officer", "ds_id": ds_id}),
        )
    finally:
        conn.close()


@router.post("/login")
def login(body: LoginRequest) -> JSONResponse:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, pw_hash, role, ds_id FROM users WHERE phone = ?",
            (body.phone,),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        # D3 — run bcrypt verify on dummy hash so timing matches the known-user path
        dummy_verify(body.password)
        return JSONResponse(
            status_code=401,
            content=error("UNAUTHORIZED", "Invalid credentials"),
        )

    if not verify_password(body.password, row["pw_hash"]):
        return JSONResponse(
            status_code=401,
            content=error("UNAUTHORIZED", "Invalid credentials"),
        )

    token = create_access_token({
        "sub": str(row["id"]),
        "role": row["role"],
        "ds_id": row["ds_id"],
    })
    return JSONResponse(
        status_code=200,
        content=ok({"token": token, "role": row["role"], "ds_id": row["ds_id"]}),
    )
