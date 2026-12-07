import hashlib
import math
import re
import sqlite3

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from .. import dashboard, risk, tasks
from ..constants import SL_LAT_RANGE, SL_LON_RANGE
from ..db import get_connection
from ..deps import get_current_user, require_farmer, require_officer
from ..envelope import error, ok
from ..impact import compute_impact
from ..uploads import UploadRejected, read_image
from ..weather_service import ds_catalog

router = APIRouter(tags=["features"])

_CROP_ID_RE = re.compile(r"^[a-z][a-z_]{1,31}$")
_IDEMPOTENCY_RE = re.compile(r"^[A-Za-z0-9_.:-]{8,64}$")
MAX_ACRES = 1000.0


# ---------------------------------------------------------------------------
# POST /api/damage-report   (Farmer JWT)
# ---------------------------------------------------------------------------

class DamageReportRequest(BaseModel):
    description: str = Field(max_length=1000, examples=["Bund breached; paddy flooded at east corner."])
    # Optional fields aligned with data/mock/dashboard.json relief_queue (M4).
    crop_id: str | None = Field(default=None, examples=["paddy"])
    acres_affected: float | None = Field(default=None, examples=[2.5])
    gn_name: str | None = Field(default=None, max_length=80, examples=["Delmella"])
    # Additive SOS location. Optional, so existing clients are unaffected.
    lat: float | None = Field(default=None, examples=[6.6525])
    lon: float | None = Field(default=None, examples=[80.1776])

    @field_validator("description")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("description must not be blank")
        return v.strip()

    @field_validator("crop_id")
    @classmethod
    def crop_id_format(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip().lower()
        if not _CROP_ID_RE.match(v):
            raise ValueError("crop_id must be a lowercase snake_case identifier")
        return v

    @field_validator("acres_affected")
    @classmethod
    def acres_range(cls, v: float | None) -> float | None:
        if v is None:
            return v
        if not math.isfinite(v):
            raise ValueError("acres_affected must be a finite number")
        if not 0 < v <= MAX_ACRES:
            raise ValueError(f"acres_affected must be > 0 and <= {MAX_ACRES}")
        return v

    @field_validator("gn_name")
    @classmethod
    def gn_strip(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        return v or None

    @field_validator("lat")
    @classmethod
    def lat_in_sri_lanka(cls, v: float | None) -> float | None:
        if v is None:
            return v
        if not math.isfinite(v) or not SL_LAT_RANGE[0] <= v <= SL_LAT_RANGE[1]:
            raise ValueError(f"lat must be within Sri Lanka {SL_LAT_RANGE}")
        return v

    @field_validator("lon")
    @classmethod
    def lon_in_sri_lanka(cls, v: float | None) -> float | None:
        if v is None:
            return v
        if not math.isfinite(v) or not SL_LON_RANGE[0] <= v <= SL_LON_RANGE[1]:
            raise ValueError(f"lon must be within Sri Lanka {SL_LON_RANGE}")
        return v

    @model_validator(mode="after")
    def location_is_a_pair(self) -> "DamageReportRequest":
        # A half-supplied coordinate is a client error, not a usable location.
        if (self.lat is None) != (self.lon is None):
            raise ValueError("lat and lon must be supplied together")
        return self


def _report_row_to_dict(row: sqlite3.Row) -> dict:
    return {
        "report_id": row["id"],
        "ds_id": row["ds_id"],
        "description": row["description"],
        "crop_id": row["crop_id"],
        "acres_affected": row["acres_affected"],
        "gn_name": row["gn_name"],
        "status": row["status"],
        "reported_at": row["reported_at"],
        "lat": row["lat"],
        "lon": row["lon"],
        "has_photo": row["photo_sha256"] is not None,
        "photo_sha256": row["photo_sha256"],
        "assessment_status": row["assessment_status"],
    }


def _blank_to_none(value: object) -> str | None:
    """Treat an omitted or empty multipart field as absent."""
    if value is None:
        return None
    text = str(value).strip()
    return text or None


@router.post("/api/damage-report", status_code=201)
async def create_damage_report(
    request: Request,
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    """Submit a damage report. Farmer only.

    Accepts either a JSON body (the original contract, unchanged) or a form body
    (multipart/form-data, or urlencoded when no photo is attached) with the same
    field names plus an optional `photo`. Dispatch is by Content-Type, so existing
    JSON clients are unaffected.

    ds_id always comes from the verified account, never from the payload.
    Only photo metadata is retained; the image bytes are validated and discarded.
    """
    content_type = request.headers.get("content-type", "").lower()
    photo_sha256 = photo_mime = None
    photo_bytes: int | None = None

    is_form = content_type.startswith(
        ("multipart/form-data", "application/x-www-form-urlencoded")
    )
    if is_form:
        form = await request.form()
        raw: dict = {
            "description": _blank_to_none(form.get("description")) or "",
            "crop_id": _blank_to_none(form.get("crop_id")),
            "acres_affected": _blank_to_none(form.get("acres_affected")),
            "gn_name": _blank_to_none(form.get("gn_name")),
            "lat": _blank_to_none(form.get("lat")),
            "lon": _blank_to_none(form.get("lon")),
        }
        upload = form.get("photo")
        if upload is not None and hasattr(upload, "read"):
            try:
                data, photo_mime = await read_image(upload)  # type: ignore[arg-type]
            except UploadRejected as exc:
                return JSONResponse(status_code=400, content=error("BAD_REQUEST", str(exc)))
            photo_sha256 = hashlib.sha256(data).hexdigest()
            photo_bytes = len(data)
    else:
        try:
            raw = await request.json()
        except Exception:  # noqa: BLE001 - malformed or missing JSON body
            return JSONResponse(
                status_code=422,
                content=error("VALIDATION_ERROR", "Request validation failed: body"),
            )
        if not isinstance(raw, dict):
            return JSONResponse(
                status_code=422,
                content=error("VALIDATION_ERROR", "Request validation failed: body"),
            )

    try:
        body = DamageReportRequest.model_validate(raw)
    except ValidationError as exc:
        fields = sorted({".".join(str(p) for p in e.get("loc", ())) or "body" for e in exc.errors()})
        message = "Request validation failed"
        if fields:
            message += ": " + ", ".join(fields[:5])
        return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", message))

    conn = get_connection()
    try:
        with conn:
            row_id: int = conn.execute(
                "INSERT INTO damage_reports "
                "(user_id, ds_id, description, crop_id, acres_affected, gn_name, "
                " lat, lon, photo_sha256, photo_mime, photo_bytes) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (user["user_id"], user["ds_id"], body.description, body.crop_id,
                 body.acres_affected, body.gn_name, body.lat, body.lon,
                 photo_sha256, photo_mime, photo_bytes),
            ).lastrowid  # type: ignore[assignment]
        row = conn.execute("SELECT * FROM damage_reports WHERE id = ?", (row_id,)).fetchone()
    finally:
        conn.close()
    return JSONResponse(status_code=201, content=ok(_report_row_to_dict(row)))


# ---------------------------------------------------------------------------
# GET /api/officer/dashboard   (Officer JWT)
# ---------------------------------------------------------------------------

@router.get("/api/officer/dashboard")
def officer_dashboard(user: dict = Depends(require_officer)) -> JSONResponse:
    """Officer only. Everything is scoped to the officer's verified ds_id and identity class."""
    ds_id = user["ds_id"]
    is_demo = 1 if user["is_demo"] else 0
    conn = get_connection()
    try:
        reports = [
            {**_report_row_to_dict(r), "id": r["id"], "user_id": r["user_id"]}
            for r in conn.execute(
                "SELECT d.* FROM damage_reports d JOIN users u ON u.id = d.user_id "
                "WHERE d.ds_id = ? AND u.is_demo = ? ORDER BY d.reported_at DESC, d.id DESC",
                (ds_id, is_demo),
            ).fetchall()
        ]
        completed = [
            dict(t)
            for t in conn.execute(
                "SELECT t.id, t.user_id, t.action, t.acres, t.issued_task_id, "
                "t.completed_at FROM todo_log t "
                "JOIN users u ON u.id = t.user_id "
                "WHERE t.ds_id = ? AND u.is_demo = ? ORDER BY t.completed_at DESC, t.id DESC",
                (ds_id, is_demo),
            ).fetchall()
        ]
        registered_farmers = conn.execute(
            "SELECT COUNT(*) FROM users WHERE role = 'farmer' AND ds_id = ? AND is_demo = ?",
            (ds_id, is_demo),
        ).fetchone()[0]
        sms_history = [
            dict(s)
            for s in conn.execute(
                "SELECT id AS dispatch_id, message, lang, encoding, segments, recipient_count, "
                "sent_count, failed_count, status, dry_run, sent_at FROM sms_log "
                "WHERE ds_id = ? AND is_demo = ? ORDER BY sent_at DESC, id DESC LIMIT 20",
                (ds_id, is_demo),
            ).fetchall()
        ]
        # Additive Document 00 sections (data/mock/dashboard.json key names).
        map_view = dashboard.ds_markers(conn, user)
        queue = dashboard.relief_queue(conn, user)
        stats = dashboard.sms_stats(conn, user)
    finally:
        conn.close()

    valid_acres = sum(t["acres"] for t in completed if t["acres"] is not None and t["acres"] >= 0)
    excluded = sum(1 for t in completed if t["acres"] is None or t["acres"] < 0)
    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": ds_id,
            "account_type": "demo" if is_demo else "production",
            "registered_farmers": registered_farmers,
            "damage_reports": reports,
            "completed_tasks": completed,
            "total_acres_protected": round(valid_acres, 2),
            "total_impact": compute_impact(valid_acres),
            "excluded_invalid_tasks": excluded,
            "sms_history": sms_history,
            # risk_pct and risk_status keep their published meaning; risk_level,
            # hazard and eta_hours are added from the same single boundary that
            # serves GET /api/weather/{ds_id}, so the two never disagree.
            **risk.assess(ds_id).as_fields(),
            **map_view,
            "relief_queue": queue,
            "relief_queue_order": dashboard.QUEUE_ORDER,
            "impact_totals": dashboard.impact_totals(completed),
            "sms_stats": stats,
        }),
    )


# ---------------------------------------------------------------------------
# GET /api/damage-report/{report_id}   (owner farmer or same-DS officer)
# ---------------------------------------------------------------------------

@router.get("/api/damage-report/{report_id}")
def get_damage_report(report_id: int, user: dict = Depends(get_current_user)) -> JSONResponse:
    """One report plus its printable claim-slip fields (Document 00 section 5).

    Visible to the farmer who filed it and to an officer of the same DS and
    identity class. Anyone else gets the same 404 as a missing id, so report ids
    cannot be probed across divisions. The officer's claim code -- a credential
    -- is never part of the slip, unlike the mock fixture.
    """
    if report_id <= 0:
        return JSONResponse(status_code=404, content=error("NOT_FOUND", "Damage report not found"))
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT d.*, u.name AS farmer_name, u.is_demo AS reporter_is_demo "
            "FROM damage_reports d JOIN users u ON u.id = d.user_id WHERE d.id = ?",
            (report_id,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return JSONResponse(status_code=404, content=error("NOT_FOUND", "Damage report not found"))
    if user["role"] == "farmer":
        visible = row["user_id"] == user["user_id"]
    else:
        visible = (row["ds_id"] == user["ds_id"]
                   and bool(row["reporter_is_demo"]) == user["is_demo"])
    if not visible:
        return JSONResponse(status_code=404, content=error("NOT_FOUND", "Damage report not found"))

    catalog, _ = ds_catalog()
    ds = catalog.get(row["ds_id"], {})
    report = _report_row_to_dict(row)
    return JSONResponse(
        status_code=200,
        content=ok({
            **report,
            "claim_slip": {
                "report_id": row["id"],
                "farmer_name": row["farmer_name"],
                "ds_id": row["ds_id"],
                "ds_name_en": ds.get("name_en"),
                "ds_name_si": ds.get("name_si"),
                "ds_name_ta": ds.get("name_ta"),
                "gn_name": row["gn_name"],
                "crop_id": row["crop_id"],
                "acres_affected": row["acres_affected"],
                # No approved link between a report and a hazard, and no triage.
                "hazard": None,
                "triage_priority": None,
                "assessment_status": row["assessment_status"],
                "reported_at": row["reported_at"],
                "slip_status": "requires_officer_verification",
            },
        }),
    )


# ---------------------------------------------------------------------------
# POST /api/todo-complete   (Farmer JWT)
# ---------------------------------------------------------------------------

class TodoCompleteRequest(BaseModel):
    """Only a server-issued task id is accepted (QA-007 P0-A).

    ``action`` and ``acres`` used to be client-supplied and were credited as
    given; they are now rejected rather than ignored, so a caller still sending
    the old body gets a clear error instead of silently losing the values it
    believes it submitted.
    """

    task_id: int = Field(examples=[1], description="Task id from GET /api/todos/{plot_id}")
    # Retired fields, declared only so that still sending them is an explicit
    # error instead of a silently ignored value.
    action: str | None = None
    acres: float | None = None
    plot_id: int | None = None

    @field_validator("task_id")
    @classmethod
    def task_id_positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("task_id must be a positive integer")
        return v


def _retired_fields_message(fields: list[str]) -> str:
    return (
        "Completion now requires task_id from GET /api/todos/{plot_id}. "
        "The action and the credited acreage are derived from the issued task "
        "and the plot record, so " + ", ".join(fields) +
        " cannot be supplied by the client."
    )


def _task_response(row: sqlite3.Row, task: sqlite3.Row, already: bool) -> dict:
    return {
        "task_id": task["id"],
        "todo_log_id": row["id"],
        "action": row["action"],
        "acres": row["acres"],
        "acres_source": "plot_record",
        "plot_id": row["plot_id"],
        "completed_at": row["completed_at"],
        "impact": compute_impact(row["acres"]),
        "impact_basis": "model_estimate",
        "already_completed": already,
        "repeat_policy": tasks.REPEAT_POLICY_STATUS,
    }


@router.post("/api/todo-complete")
def todo_complete(
    body: TodoCompleteRequest,
    user: dict = Depends(require_farmer),
    idempotency_key: str | None = Header(
        default=None,
        alias="Idempotency-Key",
        description="Optional client retry key, scoped to one issued task.",
    ),
) -> JSONResponse:
    """Credit one task that this backend issued to this farmer.

    Impact credit is server-authoritative: the action comes from the issued task
    and the acreage from the plot record. A forged or repeated submission cannot
    increase any total -- the issued task moves from 'open' to 'completed' in a
    conditional UPDATE and a unique index guarantees one credited row per task.
    """
    supplied = [f for f in ("action", "acres", "plot_id") if getattr(body, f) is not None]
    if supplied:
        return JSONResponse(
            status_code=422,
            content=error("VALIDATION_ERROR", _retired_fields_message(supplied)),
        )
    if idempotency_key is not None and not _IDEMPOTENCY_RE.match(idempotency_key):
        return JSONResponse(
            status_code=422,
            content=error("VALIDATION_ERROR", "Idempotency-Key must be 8-64 safe characters"),
        )

    conn = get_connection()
    try:
        # A key already bound to a different task is a client error, not a licence
        # to replay someone else's credited row.
        if idempotency_key:
            bound = conn.execute(
                "SELECT issued_task_id FROM todo_log WHERE user_id = ? AND idempotency_key = ?",
                (user["user_id"], idempotency_key),
            ).fetchone()
            if bound is not None and bound["issued_task_id"] != body.task_id:
                return JSONResponse(
                    status_code=409,
                    content=error(
                        "BAD_REQUEST",
                        "Idempotency-Key has already been used for a different task",
                    ),
                )
        try:
            row, newly = tasks.complete(
                conn,
                user_id=user["user_id"],
                task_id=body.task_id,
                idempotency_key=idempotency_key,
            )
        except tasks.TaskNotFound:
            return JSONResponse(status_code=404, content=error("NOT_FOUND", "Task not found"))
        except tasks.TaskNotIssuable:
            return JSONResponse(
                status_code=422,
                content=error(
                    "VALIDATION_ERROR",
                    "This task's action is no longer in the approved rule set",
                ),
            )
        task = tasks.load(conn, user_id=user["user_id"], task_id=body.task_id)
    finally:
        conn.close()
    return JSONResponse(status_code=200, content=ok(_task_response(row, task, not newly)))
