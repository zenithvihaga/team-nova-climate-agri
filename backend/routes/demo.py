"""Flood-simulation demo routes (Document 00 section 5). DEMO_MODE=1 only."""

import logging

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from .. import flood_simulation as sim
from ..config import settings
from ..db import get_connection
from ..deps import require_officer
from ..envelope import error, ok

logger = logging.getLogger(__name__)

router = APIRouter(tags=["demo"])

# Everything reset is allowed to leave untouched, stated in the response so the
# presenter -- and QA -- can see that resetting the demo erased nothing real.
PRESERVED_ON_RESET = [
    "users", "plots", "issued_tasks", "todo_log", "damage_reports", "sms_log",
]


def _demo_guard(officer: dict) -> JSONResponse | None:
    if not settings.demo_mode:
        return JSONResponse(
            status_code=503,
            content=error("SERVICE_UNAVAILABLE", "Simulation is available only in DEMO_MODE"),
        )
    if not officer["is_demo"]:
        # A production officer must never start, see or end a simulation, even on
        # a server that happens to run in demo mode.
        return JSONResponse(
            status_code=403,
            content=error("FORBIDDEN_ROLE", "Simulation is limited to demo officer identities"),
        )
    return None


@router.post("/api/demo/simulate-flood")
def simulate_flood(officer: dict = Depends(require_officer)) -> JSONResponse:
    """Demo officer only. Start (or return) the single active flood simulation.

    Idempotent. Sends nothing: each affected DS officer sends the returned
    prefilled alert through POST /api/alerts/send, which stays a dry run in
    DEMO_MODE. Simulated risk is shown only on demo officers' dashboards.
    """
    denied = _demo_guard(officer)
    if denied is not None:
        return denied
    try:
        scenario = sim.load_scenario()
    except sim.SimulationUnavailable as exc:
        logger.warning("Flood scenario unavailable: %s", exc)
        return JSONResponse(
            status_code=503,
            content=error("SERVICE_UNAVAILABLE", "Flood scenario is unavailable or failed validation"),
        )
    conn = get_connection()
    try:
        row, already = sim.start(conn, officer["user_id"], scenario)
    finally:
        conn.close()
    return JSONResponse(
        status_code=200,
        content=ok(sim.view(scenario, row, officer["ds_id"], already_active=already)),
    )


@router.post("/api/demo/reset")
def reset_demo(officer: dict = Depends(require_officer)) -> JSONResponse:
    """Demo officer only. End the active simulation. Idempotent and non-destructive.

    Only demo_simulations changes, and only by marking the active row ended.
    Accounts, impact credits, damage reports and SMS history are untouched, so
    an SMS cooldown started during the demo still applies.
    """
    denied = _demo_guard(officer)
    if denied is not None:
        return denied
    conn = get_connection()
    try:
        row = sim.end(conn, officer["user_id"])
    finally:
        conn.close()
    return JSONResponse(
        status_code=200,
        content=ok({
            "reset": row is not None,
            "simulation_id": row["id"] if row is not None else None,
            "ended_at": row["ended_at"] if row is not None else None,
            "already_reset": row is None,
            "preserved": PRESERVED_ON_RESET,
        }),
    )
