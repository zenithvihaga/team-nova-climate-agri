"""AI damage-report triage: call M1's nova_ai.triage, validate, persist.

Triage is decision support for the officer, never a relief allocation, and it is
never allowed to cost a farmer their report: the report is committed first
(assessment_status 'pending'), the AI is called with no database connection open,
and any failure ends in an explicit 'unavailable' state with no urgency level.

A nova_ai fallback result (is_fallback=true: nobody read the report) is also
'unavailable'. Its placeholder MEDIUM is not stored as if it were an assessment.
"""

from __future__ import annotations

import logging
import re
import sqlite3
from dataclasses import dataclass

from . import ai_adapter
from .db import get_connection

logger = logging.getLogger(__name__)

STATUS_PENDING = "pending"
STATUS_COMPLETED = "completed"
STATUS_UNAVAILABLE = "unavailable"

URGENCY_LEVELS = ("HIGH", "MEDIUM", "LOW")
MAX_PRIORITY_SCORE = 100
MAX_REASON = 400
UNAVAILABLE_REASON = "Automatic triage unavailable; needs manual officer review."
# Officer-facing text; the offline cache is recorded with the same language.
TRIAGE_LANG = "en"

_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True)
class Outcome:
    status: str
    urgency: str | None
    reason: str
    priority_score: int | None


_UNAVAILABLE = Outcome(STATUS_UNAVAILABLE, None, UNAVAILABLE_REASON, None)


def _validated(raw: object) -> Outcome:
    """Accept a well-typed TriageResult only. Nothing is coerced or clamped."""
    if not isinstance(raw, dict):
        raise ValueError("result is not an object")
    is_fallback = raw.get("is_fallback")
    if not isinstance(is_fallback, bool):
        raise ValueError("is_fallback must be a boolean")
    if is_fallback:
        return _UNAVAILABLE
    urgency = raw.get("urgency")
    if not isinstance(urgency, str) or urgency not in URGENCY_LEVELS:
        raise ValueError("urgency must be HIGH, MEDIUM or LOW")
    score = raw.get("priority_score")
    if isinstance(score, bool) or not isinstance(score, int) or not 0 <= score <= MAX_PRIORITY_SCORE:
        raise ValueError("priority_score must be an integer from 0 to 100")
    reason = raw.get("reason")
    if not isinstance(reason, str):
        raise ValueError("reason must be a string")
    reason = _CONTROL_RE.sub(" ", reason).strip()[:MAX_REASON]
    if not reason:
        raise ValueError("reason must not be blank")
    return Outcome(STATUS_COMPLETED, urgency, reason, score)


def assess(*, description: str, crop_id: str | None, acres_affected: float | None, ds_id: str) -> Outcome:
    """Triage one report. Never raises. ds_id must come from the verified account."""
    try:
        raw = ai_adapter.triage({
            "description": description,
            "crop_id": crop_id,
            "acres_affected": acres_affected,
            "ds_id": ds_id,
            "lang": TRIAGE_LANG,
        })
        return _validated(raw)
    except Exception as exc:  # noqa: BLE001 - the report must survive any AI failure
        # Type only: messages may quote the farmer's description.
        logger.warning("Damage triage unavailable: %s", type(exc).__name__)
        return _UNAVAILABLE


def record(report_id: int, outcome: Outcome) -> sqlite3.Row:
    """Store the outcome on a still-pending report and return the stored row."""
    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "UPDATE damage_reports SET assessment_status = ?, triage_urgency = ?, "
                "triage_reason = ?, triage_priority_score = ?, "
                "triaged_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') "
                "WHERE id = ? AND assessment_status = ?",
                (outcome.status, outcome.urgency, outcome.reason, outcome.priority_score,
                 report_id, STATUS_PENDING),
            )
        return conn.execute("SELECT * FROM damage_reports WHERE id = ?", (report_id,)).fetchone()
    finally:
        conn.close()
