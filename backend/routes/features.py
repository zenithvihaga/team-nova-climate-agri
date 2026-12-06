import re
import sqlite3

from fastapi import APIRouter, Depends, Header
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from ..db import get_connection
from ..deps import require_farmer, require_officer
from ..envelope import error, ok
from ..impact import compute_impact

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
    }


@router.post("/api/damage-report", status_code=201)
def create_damage_report(
    body: DamageReportRequest,
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    """Farmer only. ds_id is always taken from the verified account, never the body."""
    conn = get_connection()
    try:
        with conn:
            row_id: int = conn.execute(
                "INSERT INTO damage_reports (user_id, ds_id, description, crop_id, acres_affected, gn_name) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (user["user_id"], user["ds_id"], body.description, body.crop_id,
                 body.acres_affected, body.gn_name),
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
        tasks = [
            dict(t)
            for t in conn.execute(
                "SELECT t.id, t.user_id, t.action, t.acres, t.completed_at FROM todo_log t "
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
    finally:
        conn.close()

    valid_acres = sum(t["acres"] for t in tasks if t["acres"] is not None and t["acres"] >= 0)
    excluded = sum(1 for t in tasks if t["acres"] is None or t["acres"] < 0)
    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": ds_id,
            "account_type": "demo" if is_demo else "production",
            "registered_farmers": registered_farmers,
            "damage_reports": reports,
            "completed_tasks": tasks,
            "total_acres_protected": round(valid_acres, 2),
            "total_impact": compute_impact(valid_acres),
            "excluded_invalid_tasks": excluded,
            "sms_history": sms_history,
            "risk_pct": None,
            "risk_status": "formula_pending_approval",
        }),
    )


# ---------------------------------------------------------------------------
# POST /api/todo-complete   (Farmer JWT)
# ---------------------------------------------------------------------------

class TodoCompleteRequest(BaseModel):
    action: str = Field(max_length=120, examples=["clear_drainage"])
    acres: float = Field(examples=[1.5])

    @field_validator("action")
    @classmethod
    def action_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("action must not be blank")
        return v.strip()

    @field_validator("acres")
    @classmethod
    def acres_range(cls, v: float) -> float:
        if not 0 <= v <= MAX_ACRES:
            raise ValueError(f"acres must be >= 0 and <= {MAX_ACRES}")
        return v


def _task_response(row: sqlite3.Row, already: bool) -> dict:
    return {
        "task_id": row["id"],
        "action": row["action"],
        "acres": row["acres"],
        "completed_at": row["completed_at"],
        "impact": compute_impact(row["acres"]),
        "already_completed": already,
    }


@router.post("/api/todo-complete")
def todo_complete(
    body: TodoCompleteRequest,
    user: dict = Depends(require_farmer),
    idempotency_key: str | None = Header(
        default=None,
        alias="Idempotency-Key",
        description="Optional client retry key. Same key + same farmer returns the original record.",
    ),
) -> JSONResponse:
    """Record one completed protective action (each call is a new occurrence).

    Recurring and multi-plot completions of the same action are legitimate, so
    there is no (user, action) uniqueness. Retries are de-duplicated only when
    the client sends the same Idempotency-Key header.
    """
    if idempotency_key is not None and not _IDEMPOTENCY_RE.match(idempotency_key):
        return JSONResponse(
            status_code=422,
            content=error("VALIDATION_ERROR", "Idempotency-Key must be 8-64 safe characters"),
        )

    conn = get_connection()
    try:
        if idempotency_key:
            existing = conn.execute(
                "SELECT * FROM todo_log WHERE user_id = ? AND idempotency_key = ?",
                (user["user_id"], idempotency_key),
            ).fetchone()
            if existing:
                return JSONResponse(status_code=200, content=ok(_task_response(existing, True)))
        try:
            with conn:
                row_id: int = conn.execute(
                    "INSERT INTO todo_log (user_id, ds_id, action, acres, idempotency_key) "
                    "VALUES (?, ?, ?, ?, ?)",
                    (user["user_id"], user["ds_id"], body.action, body.acres, idempotency_key),
                ).lastrowid  # type: ignore[assignment]
        except sqlite3.IntegrityError:
            # Concurrent retry with the same key won the race: return the original.
            existing = conn.execute(
                "SELECT * FROM todo_log WHERE user_id = ? AND idempotency_key = ?",
                (user["user_id"], idempotency_key),
            ).fetchone()
            if existing is None:
                raise
            return JSONResponse(status_code=200, content=ok(_task_response(existing, True)))
        row = conn.execute("SELECT * FROM todo_log WHERE id = ?", (row_id,)).fetchone()
    finally:
        conn.close()
    return JSONResponse(status_code=200, content=ok(_task_response(row, False)))
