"""Officer claim and login.

Officer provisioning modes (QA-005B):
- Public pattern codes (AGRI-{DISTRICT}-{DS}-2026) are predictable, so they only
  ever create DEMO officers (is_demo=1), and only while DEMO_MODE=1.
- Production officers can only be created from a random, single-use, expiring,
  DS-bound invitation (NOVA-INV-...), and only while OFFICER_INVITES_ENABLED=1
  (pending team approval of the contract change).
- With neither enabled, provisioning is locked (503 SERVICE_UNAVAILABLE).
"""

import logging
import re
import sqlite3

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, StrictBool

from ..config import settings
from ..constants import VALID_DS_IDS
from ..db import get_connection
from ..deps import AUTH_FAILURE_MESSAGE, get_current_user, identity_allowed
from ..envelope import error, ok
from ..invites import consume_invite, looks_like_invite, peek_invite_ds
from ..phone import InvalidPhoneNumber, normalize, try_normalize
from ..ratelimit import claim_ip_limiter, login_ip_limiter, login_phone_failure_limiter
from ..security import create_access_token, dummy_verify, hash_password, verify_password

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])

_CLAIM_CODE_RE = re.compile(r"^AGRI-([A-Z]{3})-([A-Z]{3})-2026$")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def _canonical_phone(v: str) -> str:
    """Validate and canonicalise one Sri Lankan mobile number.

    Replaces the old 9-15 digit regex, which accepted fixed lines and foreign
    numbers and stored whatever rendering the client sent -- so one mobile could
    register three times as 0771234567, +94771234567 and 94771234567
    (QA-007 P1-D). All auth paths now store and look up the canonical form, which
    makes the existing UNIQUE(phone) index a real identity constraint.
    """
    try:
        return normalize(v)
    except InvalidPhoneNumber as exc:
        raise ValueError(str(exc)) from exc

_INVALID_CODE = "Invalid or expired officer claim code"
_INVALID_CREDENTIALS = "Invalid credentials"


def _client_ip(request: Request) -> str:
    """Rate-limit key for the caller.

    Behind a reverse proxy every request arrives from the proxy's address, which
    would put all users in one bucket. With TRUST_PROXY_HEADERS=1 the LAST
    X-Forwarded-For entry is used: the proxy appends it, whereas earlier entries
    are whatever the client sent. All header lines are joined first, because a
    client can send its own line ahead of the proxy's.
    """
    if settings.trust_proxy_headers:
        lines = request.headers.getlist("x-forwarded-for")
        forwarded = ",".join(lines).split(",")[-1].strip()
        if forwarded:
            return forwarded
    return request.client.host if request.client else "unknown"


def _rate_limited() -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content=error("RATE_LIMITED", "Too many attempts. Please wait and try again."),
    )


def _bad_code() -> JSONResponse:
    return JSONResponse(status_code=400, content=error("BAD_REQUEST", _INVALID_CODE))


def _locked(message: str) -> JSONResponse:
    return JSONResponse(status_code=503, content=error("SERVICE_UNAVAILABLE", message))


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------

class OfficerClaimRequest(BaseModel):
    phone: str = Field(max_length=20, examples=["+94770000101"])
    password: str = Field(max_length=128, examples=["OfficerPass#2026"])
    claim_code: str = Field(max_length=128, examples=["AGRI-KAL-BUL-2026"])

    @field_validator("phone", "password", "claim_code")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("field must not be blank")
        return v

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str) -> str:
        return _canonical_phone(v)


class LoginRequest(BaseModel):
    phone: str = Field(max_length=20, examples=["+94700000001"])
    password: str = Field(max_length=128, examples=["NovaDemo#2026"])


class FarmerRegisterRequest(BaseModel):
    """Self-service farmer registration.

    ds_id is accepted here because the caller has no account yet, so there is no
    verified record to read it from. It is validated against the pilot scope. Once
    the account exists, every other endpoint derives ds_id from the JWT/DB record
    and ignores any client-supplied value (CLAUDE.md Rule 3).
    """

    phone: str = Field(max_length=20, examples=["+94700000001"])
    password: str = Field(max_length=128, examples=["NovaFarmer#2026"])
    ds_id: str = Field(max_length=16, examples=["KAL-BUL"])
    name: str | None = Field(default=None, max_length=80, examples=["K. Perera"])

    # Explicit opt-in only: a real JSON boolean, default no consent.
    sms_consent: StrictBool = False

    @field_validator("phone", "password", "ds_id")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("field must not be blank")
        return v

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str) -> str:
        return _canonical_phone(v)

    @field_validator("ds_id")
    @classmethod
    def ds_in_scope(cls, v: str) -> str:
        v = v.strip().upper()
        if v not in VALID_DS_IDS:
            raise ValueError("ds_id is not in the pilot scope")
        return v

    @field_validator("name")
    @classmethod
    def name_strip(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = _CONTROL_RE.sub("", v).strip()
        return v or None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/officer-claim", status_code=201)
def officer_claim(body: OfficerClaimRequest, request: Request) -> JSONResponse:
    if claim_ip_limiter.hit(_client_ip(request)):
        return _rate_limited()

    code = body.claim_code.strip()
    if looks_like_invite(code):
        if not settings.officer_invites_enabled:
            return _locked("Invitation-based officer provisioning is not enabled.")
        is_demo, provenance = 0, "invite"
        ds_id = None  # resolved from the invitation inside the transaction
    else:
        if not settings.demo_mode:
            return _locked(
                "Officer provisioning requires an administrator-issued invitation. "
                "Contact the system administrator."
            )
        m = _CLAIM_CODE_RE.match(code)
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
        is_demo, provenance = 1, "demo_claim"

    try:
        pw_hash = hash_password(body.password)
    except ValueError as exc:
        return JSONResponse(status_code=400, content=error("BAD_REQUEST", str(exc)))

    conn = get_connection()
    try:
        try:
            with conn:
                if is_demo == 0:
                    ds_id = peek_invite_ds(conn, code)
                    if ds_id is None:
                        return _bad_code()
                existing = conn.execute(
                    "SELECT 1 FROM officer_claims WHERE ds_id = ? AND is_demo = ?",
                    (ds_id, is_demo),
                ).fetchone()
                if existing:
                    return JSONResponse(
                        status_code=403,
                        content=error("DS_ALREADY_CLAIMED", "This DS division has already been claimed"),
                    )
                user_id: int = conn.execute(
                    "INSERT INTO users (phone, role, ds_id, pw_hash, is_demo, provenance) "
                    "VALUES (?, 'officer', ?, ?, ?, ?)",
                    (body.phone, ds_id, pw_hash, is_demo, provenance),
                ).lastrowid  # type: ignore[assignment]
                if is_demo == 0:
                    consumed_ds = consume_invite(conn, code, user_id)
                    if consumed_ds != ds_id:
                        raise _InviteRace()
                conn.execute(
                    "INSERT INTO officer_claims (ds_id, user_id, is_demo) VALUES (?, ?, ?)",
                    (ds_id, user_id, is_demo),
                )
        except _InviteRace:
            return _bad_code()
        except sqlite3.IntegrityError as exc:
            if "officer_claims" in str(exc):
                return JSONResponse(
                    status_code=403,
                    content=error("DS_ALREADY_CLAIMED", "This DS division has already been claimed"),
                )
            # Duplicate phone. Status kept at 409 pending contract-owner decision.
            return JSONResponse(
                status_code=409,
                content=error("BAD_REQUEST", "Phone number is already registered"),
            )
    finally:
        conn.close()

    token = create_access_token({"sub": str(user_id), "role": "officer", "ds_id": ds_id})
    return JSONResponse(
        status_code=201,
        content=ok({
            "token": token,
            "role": "officer",
            "ds_id": ds_id,
            "account_type": "demo" if is_demo else "production",
        }),
    )


class _InviteRace(Exception):
    """Invite was consumed concurrently between peek and consume."""


@router.post("/farmer-register", status_code=201)
def farmer_register(body: FarmerRegisterRequest, request: Request) -> JSONResponse:
    """Register a farmer account for a pilot DS division.

    Self-registration is unverified: there is no OTP or officer approval step yet,
    so it can only ever create DEMO identities (is_demo=1), and only while
    DEMO_MODE=1 -- the same fail-closed rule that governs public officer claim
    codes. A production farmer path requires the verified-registration contract
    (blocker B-2 / gap G-8) and is deliberately not implemented here.
    """
    if claim_ip_limiter.hit(_client_ip(request)):
        return _rate_limited()

    if not settings.demo_mode:
        return _locked(
            "Farmer self-registration requires verified registration, which is not "
            "enabled. Contact your Agriculture Instructor."
        )

    try:
        pw_hash = hash_password(body.password)
    except ValueError as exc:
        return JSONResponse(status_code=400, content=error("BAD_REQUEST", str(exc)))

    conn = get_connection()
    try:
        try:
            with conn:
                # Consent is recorded as given. It is not proof of ownership, so
                # phone_verified_at is never set here.
                user_id: int = conn.execute(
                    "INSERT INTO users (phone, role, ds_id, pw_hash, is_demo, provenance, name, "
                    "sms_consent_at) VALUES (?, 'farmer', ?, ?, 1, 'self_registered_unverified', ?, "
                    "CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END)",
                    (body.phone, body.ds_id, pw_hash, body.name, body.sms_consent),
                ).lastrowid  # type: ignore[assignment]
        except sqlite3.IntegrityError:
            # Phone is UNIQUE. Status kept at 409 to match officer-claim behaviour.
            return JSONResponse(
                status_code=409,
                content=error("BAD_REQUEST", "Phone number is already registered"),
            )
    finally:
        conn.close()

    token = create_access_token({"sub": str(user_id), "role": "farmer", "ds_id": body.ds_id})
    return JSONResponse(
        status_code=201,
        content=ok({
            "token": token,
            "role": "farmer",
            "ds_id": body.ds_id,
            "account_type": "demo",
            "name": body.name,
            "verification_status": "unverified",
            "sms_consent": body.sms_consent,
            "phone_verified": False,
            "note": (
                "Demo identity. Verified farmer registration is pending the "
                "production registration contract."
            ),
        }),
    )


@router.post("/login")
def login(body: LoginRequest, request: Request) -> JSONResponse:
    if login_ip_limiter.hit(_client_ip(request)):
        return _rate_limited()
    # Look up by the canonical number, so every accepted rendering of one mobile
    # reaches the same account instead of appearing to be an unknown one.
    canonical = try_normalize(body.phone)
    phone_key = canonical or body.phone.strip()
    if login_phone_failure_limiter.is_limited(phone_key):
        return _rate_limited()

    row = None
    if canonical is not None:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT id, pw_hash, role, ds_id, is_demo, name FROM users WHERE phone = ?",
                (canonical,),
            ).fetchone()
        finally:
            conn.close()

    # An unparseable number is answered exactly like an unknown account: the
    # response must not disclose which numbers could exist.
    if row is None:
        dummy_verify(body.password)
        login_phone_failure_limiter.hit(phone_key)
        return JSONResponse(status_code=401, content=error("UNAUTHORIZED", _INVALID_CREDENTIALS))

    password_ok = verify_password(body.password, row["pw_hash"])
    if not password_ok or not identity_allowed(row["is_demo"]):
        login_phone_failure_limiter.hit(phone_key)
        return JSONResponse(status_code=401, content=error("UNAUTHORIZED", _INVALID_CREDENTIALS))

    login_phone_failure_limiter.reset(phone_key)
    token = create_access_token({"sub": str(row["id"]), "role": row["role"], "ds_id": row["ds_id"]})
    return JSONResponse(
        status_code=200,
        content=ok({
            "token": token,
            "role": row["role"],
            "ds_id": row["ds_id"],
            "account_type": "demo" if row["is_demo"] else "production",
            "name": row["name"],
        }),
    )


@router.get("/me")
def me(user: dict = Depends(get_current_user)) -> JSONResponse:
    """Return the signed-in user's own identity, read from the verified JWT and DB row."""
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT role, ds_id, is_demo, name FROM users WHERE id = ?",
            (user["user_id"],),
        ).fetchone()
    finally:
        conn.close()
    # get_current_user already proved the row exists; guard against a concurrent delete.
    if row is None:
        return JSONResponse(status_code=401, content=error("UNAUTHORIZED", AUTH_FAILURE_MESSAGE))
    return JSONResponse(
        status_code=200,
        content=ok({
            "role": row["role"],
            "ds_id": row["ds_id"],
            "account_type": "demo" if row["is_demo"] else "production",
            "name": row["name"],
        }),
    )
