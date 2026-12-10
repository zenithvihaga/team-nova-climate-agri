"""Automatic risk alerts: deterministic eligibility, then the ordinary dispatch.

Trigger: a fresh ``computed`` assessment with risk_pct >= 80 (RISK_SMS_THRESHOLD
may raise the bar, never lower it) and no unresolved question that would change
the alert. Simulated, stale and unavailable risk never dispatches.

Dispatch reuses sms.dispatch, which owns jurisdiction, demo/production
isolation, the 30-minute DS cooldown, recipient eligibility and every real-send
gate. An automatic alert is attributed to the officer who claimed the DS; a DS
without an officer is skipped. The same weather snapshot is never sent twice.

Nothing runs unless asked: ``manage auto-alert-cycle --send`` runs one cycle and
AUTO_ALERTS_ENABLED=1 (default off) starts the loop in main.py.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

from . import risk, risk_alerts, sms
from .config import settings
from .db import get_connection

logger = logging.getLogger(__name__)

_cycle_lock = threading.Lock()


@dataclass(frozen=True)
class Decision:
    ds_id: str
    would_trigger: bool
    reason: str
    risk_pct: int | None
    risk_status: str

    def as_dict(self) -> dict:
        return {
            "ds_id": self.ds_id,
            "would_trigger": self.would_trigger,
            "reason": self.reason,
            "risk_pct": self.risk_pct,
            "risk_status": self.risk_status,
        }


def threshold_pct() -> int:
    return max(settings.risk_sms_threshold, risk.RED_PCT)


def evaluate(assessment: risk.RiskAssessment, now: datetime | None = None) -> Decision:
    """Decide for one DS. Order matters: the most fundamental refusal is reported."""
    def decided(would: bool, reason: str) -> Decision:
        return Decision(assessment.ds_id, would, reason, assessment.risk_pct, assessment.status)

    if assessment.status == risk.STATUS_SIMULATED:
        return decided(False, "simulated_risk_never_dispatches")
    if assessment.status == risk.STATUS_STALE:
        return decided(False, "risk_assessment_stale")
    if assessment.status != risk.STATUS_COMPUTED or not assessment.known:
        return decided(False, "risk_unavailable")
    if not risk.is_fresh(assessment, now):
        return decided(False, "risk_assessment_stale")
    if assessment.risk_pct < threshold_pct():
        return decided(False, "below_auto_alert_threshold")
    if assessment.auto_alert_blocked:
        return decided(False, assessment.auto_alert_blocked)
    if assessment.hazard not in risk.ENGINE_HAZARDS or (
            assessment.hazard != "drought" and assessment.eta_hours is None):
        return decided(False, "risk_incomplete")
    return decided(True, "eligible")


def _officers(conn: sqlite3.Connection, ds_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT u.id, u.is_demo FROM officer_claims c JOIN users u ON u.id = c.user_id "
        "WHERE c.ds_id = ? AND u.role = 'officer' AND u.ds_id = ? ORDER BY u.is_demo",
        (ds_id, ds_id),
    ).fetchall()
    return [
        {"user_id": r["id"], "ds_id": ds_id, "is_demo": bool(r["is_demo"])}
        for r in rows
        # Demo identities exist only in demo mode.
        if settings.demo_mode or not r["is_demo"]
    ]


def _dispatch(assessment: risk.RiskAssessment) -> list[dict]:
    lang = settings.auto_alert_lang
    try:
        text, info = risk_alerts.message(assessment, lang)
    except (risk.RiskUnavailable, sms.SmsValidationError) as exc:
        return [{"ds_id": assessment.ds_id, "outcome": "message_unavailable", "detail": str(exc)}]
    results = []
    conn = get_connection()
    try:
        officers = _officers(conn, assessment.ds_id)
        if not officers:
            return [{"ds_id": assessment.ds_id, "outcome": "no_officer_for_division"}]
        for officer in officers:
            base = {"ds_id": assessment.ds_id, "is_demo": officer["is_demo"]}
            key = (f"{assessment.ds_id}:{int(officer['is_demo'])}:"
                   f"{assessment.hazard}:{assessment.assessed_at}")
            if conn.execute("SELECT 1 FROM sms_log WHERE auto_event_key = ?", (key,)).fetchone():
                results.append({**base, "outcome": "already_alerted_for_this_forecast"})
                continue
            try:
                sent = sms.dispatch(conn, officer, text, info, lang, auto_event_key=key)
            except sms.CooldownActive:
                results.append({**base, "outcome": "cooldown_active"})
            except sms.ProviderNotConfigured:
                results.append({**base, "outcome": "provider_not_configured"})
            except sqlite3.IntegrityError:
                results.append({**base, "outcome": "already_alerted_for_this_forecast"})
            else:
                results.append({
                    **base,
                    "outcome": sent["status"],
                    "dispatch_id": sent["dispatch_id"],
                    "dry_run": sent["dry_run"],
                    "recipient_count": sent["recipient_count"],
                })
    finally:
        conn.close()
    return results


def run_cycle(
    assess_all: Callable[[], dict[str, risk.RiskAssessment]] = risk.assess_all,
    now: datetime | None = None,
    *,
    send: bool = False,
) -> dict:
    """Evaluate every DS once; dispatch only when ``send``. Overlaps are skipped."""
    if not _cycle_lock.acquire(blocking=False):
        return {"status": "skipped_overlap", "decisions": [], "dispatches": []}
    try:
        now = now or datetime.now(tz=timezone.utc)
        try:
            assessments = assess_all()
        except Exception as exc:  # noqa: BLE001 - a failed input source fails the cycle closed
            return {"status": "assessment_failed", "error": type(exc).__name__,
                    "decisions": [], "dispatches": []}
        decisions, dispatches = [], []
        for _, assessment in sorted(assessments.items()):
            decision = evaluate(assessment, now)
            decisions.append(decision.as_dict())
            if send and decision.would_trigger:
                try:
                    dispatches.extend(_dispatch(assessment))
                except Exception as exc:  # noqa: BLE001 - one DS must not stop the others
                    logger.exception("Automatic alert failed for %s", assessment.ds_id)
                    dispatches.append({"ds_id": assessment.ds_id, "outcome": "error",
                                       "detail": type(exc).__name__})
        return {
            "status": "evaluated",
            "evaluated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "threshold_pct": threshold_pct(),
            "decisions": decisions,
            "dispatches": dispatches,
        }
    finally:
        _cycle_lock.release()
