from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_validator

from ..db import get_connection
from ..deps import require_farmer, require_officer
from ..envelope import error, ok

router = APIRouter(tags=["features"])

# ---------------------------------------------------------------------------
# Deterministic Impact Counter coefficients — from team CLAUDE.md (Rule 4)
# ---------------------------------------------------------------------------
_WATER_SAVED_L_PER_ACRE = 4000.0
_FERTILIZER_SAVED_KG_PER_ACRE = 15.0
_COST_SAVED_LKR_PER_ACRE = 4500.0
_ENERGY_SAVED_KWH_PER_ACRE = 2.5
# round(15*3 + 2.5*0.5, 1) = round(45 + 1.25, 1) = 46.2
_EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE = round(15 * 3 + 2.5 * 0.5, 1)
_IMPACT_NOTE = "Estimates based on approved per-acre coefficients (not measured values)"


def _compute_impact(acres: float) -> dict:
    return {
        "water_saved_l": round(acres * _WATER_SAVED_L_PER_ACRE, 2),
        "fertilizer_saved_kg": round(acres * _FERTILIZER_SAVED_KG_PER_ACRE, 2),
        "cost_saved_lkr": round(acres * _COST_SAVED_LKR_PER_ACRE, 2),
        "energy_saved_kwh": round(acres * _ENERGY_SAVED_KWH_PER_ACRE, 2),
        "emissions_avoided_kg_co2e": round(acres * _EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE, 2),
        "note": _IMPACT_NOTE,
    }


# ---------------------------------------------------------------------------
# POST /api/damage-report   (Farmer JWT)
# ---------------------------------------------------------------------------

class DamageReportRequest(BaseModel):
    description: str

    @field_validator("description")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("description must not be blank")
        return v.strip()


@router.post("/api/damage-report", status_code=201)
def create_damage_report(
    body: DamageReportRequest,
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    conn = get_connection()
    try:
        with conn:
            row_id: int = conn.execute(
                "INSERT INTO damage_reports (user_id, ds_id, description) VALUES (?, ?, ?)",
                (user["user_id"], user["ds_id"], body.description),
            ).lastrowid  # type: ignore[assignment]
        row = conn.execute(
            "SELECT id, ds_id, description, reported_at FROM damage_reports WHERE id = ?",
            (row_id,),
        ).fetchone()
    finally:
        conn.close()

    return JSONResponse(
        status_code=201,
        content=ok({
            "report_id": row["id"],
            "ds_id": row["ds_id"],
            "description": row["description"],
            "reported_at": row["reported_at"],
        }),
    )


# ---------------------------------------------------------------------------
# GET /api/officer/dashboard   (Officer JWT)
# ---------------------------------------------------------------------------

@router.get("/api/officer/dashboard")
def officer_dashboard(user: dict = Depends(require_officer)) -> JSONResponse:
    ds_id = user["ds_id"]
    conn = get_connection()
    try:
        reports = [
            dict(r)
            for r in conn.execute(
                "SELECT id, user_id, description, reported_at "
                "FROM damage_reports WHERE ds_id = ? ORDER BY reported_at DESC",
                (ds_id,),
            ).fetchall()
        ]
        tasks = [
            dict(t)
            for t in conn.execute(
                "SELECT id, user_id, action, acres, completed_at "
                "FROM todo_log WHERE ds_id = ? ORDER BY completed_at DESC",
                (ds_id,),
            ).fetchall()
        ]
    finally:
        conn.close()

    total_acres = sum(t["acres"] for t in tasks)
    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": ds_id,
            "damage_reports": reports,
            "completed_tasks": tasks,
            "total_impact": _compute_impact(total_acres),
        }),
    )


# ---------------------------------------------------------------------------
# POST /api/todo-complete   (Farmer JWT)
# ---------------------------------------------------------------------------

class TodoCompleteRequest(BaseModel):
    action: str
    acres: float

    @field_validator("action")
    @classmethod
    def action_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("action must not be blank")
        return v.strip()

    @field_validator("acres")
    @classmethod
    def acres_non_negative(cls, v: float) -> float:
        if v < 0:
            raise ValueError("acres must be >= 0")
        return v


@router.post("/api/todo-complete")
def todo_complete(
    body: TodoCompleteRequest,
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    conn = get_connection()
    try:
        # Check if this (user, action) combination was already completed — idempotent
        existing = conn.execute(
            "SELECT id, acres, completed_at FROM todo_log WHERE user_id = ? AND action = ?",
            (user["user_id"], body.action),
        ).fetchone()

        if existing:
            return JSONResponse(
                status_code=200,
                content=ok({
                    "task_id": existing["id"],
                    "action": body.action,
                    "acres": existing["acres"],
                    "impact": _compute_impact(existing["acres"]),
                    "already_completed": True,
                }),
            )

        with conn:
            row_id: int = conn.execute(
                "INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (?, ?, ?, ?)",
                (user["user_id"], user["ds_id"], body.action, body.acres),
            ).lastrowid  # type: ignore[assignment]
        row = conn.execute(
            "SELECT id, action, acres, completed_at FROM todo_log WHERE id = ?",
            (row_id,),
        ).fetchone()
    finally:
        conn.close()

    return JSONResponse(
        status_code=200,
        content=ok({
            "task_id": row["id"],
            "action": row["action"],
            "acres": row["acres"],
            "impact": _compute_impact(row["acres"]),
            "already_completed": False,
        }),
    )
