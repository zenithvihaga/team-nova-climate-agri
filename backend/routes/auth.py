import re
import sqlite3

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_validator

from ..constants import VALID_DS_IDS
from ..db import get_connection
from ..envelope import error, ok
from ..security import ExpiredTokenError, InvalidTokenError, create_access_token, hash_password, verify_password  # noqa: F401

router = APIRouter(prefix="/api/auth", tags=["auth"])

_CLAIM_CODE_RE = re.compile(r"^AGRI-([A-Z]{3})-([A-Z]{3})-2026$")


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


@router.post("/officer-claim", status_code=201)
def officer_claim(body: OfficerClaimRequest) -> JSONResponse:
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

    # Identical response for wrong phone and wrong password — do not reveal existence
    if row is None or not verify_password(body.password, row["pw_hash"]):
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
