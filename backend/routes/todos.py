"""GET /api/todos/{plot_id} and GET /api/impact/me (Farmer JWT).

Task generation is fully deterministic: the trigger is the approved Rain Guard
condition and the only actions are the approved deferral actions (see
backend/todo_rules.py). No AI is involved and no task is invented.

Plot ownership is enforced on every read: a plot belonging to another farmer is
reported as not found, so plot ids cannot be probed across accounts.
"""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from .. import rain_guard, todo_rules
from .. import tasks as tasks_service
from ..constants import MAX_DB_ID
from ..db import get_connection
from ..deps import require_farmer
from ..envelope import error, ok
from ..impact import compute_impact

router = APIRouter(tags=["todos"])


def _not_found() -> JSONResponse:
    return JSONResponse(status_code=404, content=error("NOT_FOUND", "Plot not found"))


def _owned_plot(user_id: int, plot_id: int) -> dict | None:
    """Return the plot only when it belongs to this farmer."""
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM plots WHERE id = ? AND user_id = ?", (plot_id, user_id)
        ).fetchone()
    finally:
        conn.close()
    return dict(row) if row else None


@router.get("/api/todos/{plot_id}")
def plot_todos(
    plot_id: int,
    lang: Literal["si", "ta", "en"] = Query("si"),
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    """Deterministic task list for one of the farmer's own plots.

    A plain ``def``: the weather evaluation and the task writes both block, and a
    write waiting for the database lock must not stall the event loop.
    """
    plot = _owned_plot(user["user_id"], plot_id) if 0 < plot_id <= MAX_DB_ID else None
    if plot is None:
        return _not_found()

    # The same shared comparison governs POST /api/plant-doctor, so the two
    # cannot drift apart.
    guard = rain_guard.evaluate(user["ds_id"])
    weather_known = guard.weather_known
    # Evidence is required here: a missing forecast must not manufacture a task.
    guard_active = guard.active_with_evidence

    generated = todo_rules.generate_tasks(
        guard_active=guard_active,
        weather_known=weather_known,
        acres=plot["acres"],
        lang=lang,
    )
    # Persist each generated task so completion has a server-issued identity to
    # verify against (QA-007 P0-A). Issuing is idempotent: repeating this request
    # re-reads the same rows instead of minting new creditable tasks.
    issued = []
    conn = get_connection()
    try:
        with conn:
            for task in generated:
                row = tasks_service.issue(
                    conn,
                    user_id=user["user_id"],
                    plot_id=plot["id"],
                    ds_id=plot["ds_id"],
                    action=task["action"],
                )
                issued.append({
                    **task,
                    "task_id": row["id"],
                    "todo_id": row["id"],
                    "task_date": row["task_date"],
                    "status": row["status"],
                    "completed_at": row["completed_at"],
                    "completed": row["status"] == "completed",
                })
    finally:
        conn.close()

    open_tasks = [t for t in issued if not t["completed"]]
    return JSONResponse(
        status_code=200,
        content=ok({
            "plot_id": plot["id"],
            "plot_name": plot["name"],
            "crop_id": plot["crop_id"],
            "acres": plot["acres"],
            "ds_id": plot["ds_id"],
            "tasks": issued,
            "task_count": len(issued),
            "open_task_count": len(open_tasks),
            "status": todo_rules.no_task_reason(
                weather_known=weather_known, guard_active=guard_active
            ),
            "rain_guard": guard.as_dict(active=guard_active),
            "ruleset_version": todo_rules.RULESET_VERSION,
            "ruleset_basis": todo_rules.RULESET_BASIS,
            # Only still-open tasks can earn credit today.
            "potential_impact_if_completed": (
                compute_impact(plot["acres"]) if open_tasks else None
            ),
            "impact_basis": "model_estimate",
            "repeat_policy": tasks_service.REPEAT_POLICY,
            "task_date": tasks_service.utc_date(),
            "task_date_timezone": "UTC",
            "lang": lang,
        }),
    )


@router.get("/api/impact/me")
def my_impact(user: dict = Depends(require_farmer)) -> JSONResponse:
    """Aggregate the farmer's own recorded impact from stored completions.

    Only rows with a usable, non-negative acreage contribute. Historical rows with
    a negative acreage are preserved in the database but excluded from totals and
    counted separately, so the aggregate is never silently wrong.
    """
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, action, acres, plot_id, issued_task_id, completed_at FROM todo_log "
            "WHERE user_id = ? ORDER BY completed_at DESC, id DESC",
            (user["user_id"],),
        ).fetchall()
        plot_count = conn.execute(
            "SELECT COUNT(*) FROM plots WHERE user_id = ?", (user["user_id"],)
        ).fetchone()[0]
    finally:
        conn.close()

    valid = [r for r in rows if r["acres"] is not None and r["acres"] >= 0]
    excluded = len(rows) - len(valid)
    total_acres = sum(r["acres"] for r in valid)

    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": user["ds_id"],
            "completed_task_count": len(valid),
            "excluded_invalid_tasks": excluded,
            # Credit provenance. Rows written before migration 012 carry no
            # issued task; they are preserved and still counted (history is never
            # rewritten), but they are reported separately so a consumer can tell
            # server-verified credit from legacy credit.
            "server_issued_task_count": sum(1 for r in valid if r["issued_task_id"] is not None),
            "legacy_task_count": sum(1 for r in valid if r["issued_task_id"] is None),
            "plot_count": plot_count,
            "total_acres_protected": round(total_acres, 2),
            "total_impact": compute_impact(total_acres),
            "impact_basis": "model_estimate",
            "recent_completions": [
                {
                    "todo_log_id": r["id"],
                    "task_id": r["issued_task_id"],
                    "action": r["action"],
                    "acres": r["acres"],
                    "plot_id": r["plot_id"],
                    "completed_at": r["completed_at"],
                }
                for r in rows[:20]
            ],
        }),
    )
