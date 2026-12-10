import hashlib
import logging
import math
import re
import sqlite3

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import dashboard, risk, tasks, triage_service
from ..constants import MAX_DB_ID, SL_LAT_RANGE, SL_LON_RANGE
from ..db import get_connection
from ..deps import get_current_user, require_farmer, require_officer
from ..envelope import error, ok
from ..impact import compute_impact
from ..uploads import UploadRejected, read_image
from ..weather_service import ds_catalog

logger = logging.getLogger(__name__)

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
        # AI triage (decision support). Null unless assessment_status is 'completed';
        # 'reason' also explains an 'unavailable' assessment.
        "urgency": row["triage_urgency"],
        "reason": row["triage_reason"],
        "priority_score": row["triage_priority_score"],
    }


def _store_and_triage(user: dict, body: DamageReportRequest, photo: tuple) -> sqlite3.Row:
    """Commit the report, then triage it with no connection open.

    A failure after the commit never fails the request: the farmer's report is
    already stored, so the response reports whatever state was reached.
    """
    conn = get_connection()
    try:
        with conn:
            row_id: int = conn.execute(
                "INSERT INTO damage_reports "
                "(user_id, ds_id, description, crop_id, acres_affected, gn_name, "
                " lat, lon, photo_sha256, photo_mime, photo_bytes, assessment_status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (user["user_id"], user["ds_id"], body.description, body.crop_id,
                 body.acres_affected, body.gn_name, body.lat, body.lon,
                 *photo, triage_service.STATUS_PENDING),
            ).lastrowid  # type: ignore[assignment]
        row = conn.execute("SELECT * FROM damage_reports WHERE id = ?", (row_id,)).fetchone()
    finally:
        conn.close()

    outcome = triage_service.assess(
        description=body.description,
        crop_id=body.crop_id,
        acres_affected=body.acres_affected,
        ds_id=user["ds_id"],
    )
    try:
        return triage_service.record(row_id, outcome)
    except sqlite3.Error as exc:
        logger.warning("Could not store triage for report %s: %s", row_id, type(exc).__name__)
        return row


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
        except StarletteHTTPException:  # body-size limit: keep its 413
            raise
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

    # Blocking (database and AI): keep the event loop free.
    row = await run_in_threadpool(
        _store_and_triage, user, body, (photo_sha256, photo_mime, photo_bytes)
    )
    return JSONResponse(status_code=201, content=ok(_report_row_to_dict(row)))


# ---------------------------------------------------------------------------
# GET /api/officer/dashboard   (Officer JWT)
# ---------------------------------------------------------------------------

def mask_phone(phone: str | None) -> str:
    """Officers only ever see the last four digits of a farmer's phone number."""
    digits = re.sub(r"\D", "", phone or "")
    return "••••" + digits[-4:] if len(digits) >= 4 else "••••"


def _scoped_farmers_and_plots(conn: sqlite3.Connection, ds_id: str, is_demo: int) -> tuple[list, list]:
    """Farmers and plots of exactly one DS division and one identity class.

    Both filters come from the verified officer account, never from the request.
    Plots are joined to their owner so a plot is only listed when its farmer is
    in scope, and the plot's own ds_id must match as well.
    """
    farmer_rows = conn.execute(
        "SELECT id, name, phone, ds_id, created_at FROM users "
        "WHERE role = 'farmer' AND ds_id = ? AND is_demo = ? ORDER BY created_at DESC, id DESC",
        (ds_id, is_demo),
    ).fetchall()
    plot_rows = conn.execute(
        "SELECT p.id, p.user_id, p.name, p.crop_id, p.acres FROM plots p "
        "JOIN users u ON u.id = p.user_id "
        "WHERE u.role = 'farmer' AND u.ds_id = ? AND u.is_demo = ? AND p.ds_id = ? "
        "ORDER BY p.user_id, p.id",
        (ds_id, is_demo, ds_id),
    ).fetchall()

    plots = [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "name": r["name"],
            "crop_id": r["crop_id"],
            "acres": r["acres"],
            # Not stored by POST /api/plots yet; kept as explicit nulls.
            "season": None,
            "growth_stage": None,
            "irrigation_method": None,
            "gn_division_id": None,
        }
        for r in plot_rows
    ]
    by_farmer: dict[int, list] = {}
    for plot in plots:
        by_farmer.setdefault(plot["user_id"], []).append(plot)

    farmers = []
    for r in farmer_rows:
        own = by_farmer.get(r["id"], [])
        farmers.append({
            "id": r["id"],
            "name": r["name"],
            "phone_masked": mask_phone(r["phone"]),
            "ds_id": r["ds_id"],
            "registered_at": r["created_at"],
            "crops": sorted({p["crop_id"] for p in own}),
            "plot_count": len(own),
            "acres": round(sum(p["acres"] for p in own), 2),
        })
    return farmers, plots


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
        replies = dashboard.sms_replies(conn, user)
        farmers, plots = _scoped_farmers_and_plots(conn, ds_id, is_demo)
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
            "sms_replies": replies,
            "farmers": farmers,
            "plots": plots,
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
    if not 0 < report_id <= MAX_DB_ID:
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
                # No approved link between a report and a hazard.
                "hazard": None,
                # AI suggestion only; the slip still requires officer verification.
                "triage_priority": row["triage_urgency"],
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
    """A server-issued task id, as ``task_id`` or ``todo_id`` (QA-007 P0-A).

    ``plot_id`` is optional and only checked against the task. ``action`` and
    ``acres`` are declared so that sending them is an explicit error instead of a
    silently ignored value.
    """

    task_id: int | None = Field(default=None, gt=0, le=MAX_DB_ID, examples=[1],
                                description="Task id from GET /api/todos/{plot_id}")
    todo_id: int | None = Field(default=None, gt=0, le=MAX_DB_ID, description="Alias of task_id")
    plot_id: int | None = Field(default=None, gt=0, le=MAX_DB_ID,
                                description="Optional consistency check")
    action: str | None = None
    acres: float | None = None

    @property
    def identifier(self) -> int | None:
        return self.task_id if self.task_id is not None else self.todo_id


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
        "todo_id": task["id"],
        "task_date": task["task_date"],
        "repeat_policy": tasks.REPEAT_POLICY,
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
    supplied = [f for f in ("action", "acres") if getattr(body, f) is not None]
    task_id = body.identifier
    problem = None
    if task_id is None:
        problem = "task_id (or todo_id) from GET /api/todos/{plot_id} is required"
    elif body.todo_id not in (None, task_id):
        problem = "task_id and todo_id do not match"
    if supplied:
        return JSONResponse(
            status_code=422,
            content=error("VALIDATION_ERROR", _retired_fields_message(supplied)),
        )
    if problem:
        return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", problem))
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
            if bound is not None and bound["issued_task_id"] != task_id:
                return JSONResponse(
                    status_code=409,
                    content=error(
                        "BAD_REQUEST",
                        "Idempotency-Key has already been used for a different task",
                    ),
                )
        try:
            if body.plot_id is not None:
                owned = tasks.load(conn, user_id=user["user_id"], task_id=task_id)
                if owned["plot_id"] != body.plot_id:
                    return JSONResponse(
                        status_code=409,
                        content=error("BAD_REQUEST", "plot_id does not match this task"),
                    )
            row, newly = tasks.complete(
                conn,
                user_id=user["user_id"],
                task_id=task_id,
                idempotency_key=idempotency_key,
            )
        except tasks.TaskNotFound:
            return JSONResponse(status_code=404, content=error("NOT_FOUND", "Task not found"))
        except tasks.TaskExpired:
            return JSONResponse(
                status_code=409,
                content=error(
                    "BAD_REQUEST",
                    "This task belongs to an earlier day. Load today's tasks and complete those.",
                ),
            )
        except tasks.TaskNotIssuable:
            return JSONResponse(
                status_code=422,
                content=error(
                    "VALIDATION_ERROR",
                    "This task's action is no longer in the approved rule set",
                ),
            )
        except sqlite3.IntegrityError:
            # Lost a race on a unique index; the transaction was rolled back.
            return JSONResponse(
                status_code=409,
                content=error("BAD_REQUEST", "This credit or Idempotency-Key already exists"),
            )
        task = tasks.load(conn, user_id=user["user_id"], task_id=task_id)
    finally:
        conn.close()
    return JSONResponse(status_code=200, content=ok(_task_response(row, task, not newly)))
