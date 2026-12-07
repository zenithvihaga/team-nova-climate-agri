"""Automatic risk-alert evaluation (WP-05A). Evaluation only -- never dispatch.

Approved: automatic SMS triggers on red risk (risk_pct >= RISK_SMS_THRESHOLD,
default 80; README "Auto-triggers on Red alerts (>=80%)").

Not approved, so automatic DISPATCH is disabled by construction:
* the risk formula (B-1) -- no assessment is ever ``computed``;
* the source of automatic alert wording (explain_risk output, or rescue-plan
  templates that are still needs_expert_review);
* which identity an automatic dispatch is attributed to (sms_log.officer_id).

This module answers "would DS X be alerted now, and if not, why not?" for every
division, which is what an operator or QA needs while those decisions are
pending. It has no code path that sends, queues or schedules a message. When the
decisions land, an authorised dispatch step reuses sms.dispatch -- which already
owns jurisdiction, identity class, cooldown, duplicate prevention and recipient
eligibility -- rather than re-implementing any of them here.

No in-process scheduler is started. On Cloud Run instances scale to zero and
run in parallel, so an in-process timer would neither fire reliably nor run
exactly once; the intended trigger is an external scheduler calling one
authenticated endpoint, guarded by the DS cooldown (see backend/docs/DEPLOYMENT.md).
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

from . import risk
from .config import settings

# One switch, off, with the reason in its name. Flipping it is not enough on its
# own: there is deliberately no dispatch code behind it yet.
AUTO_DISPATCH_AUTHORIZED = False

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
            "dispatch": False,
            "reason": self.reason,
            "risk_pct": self.risk_pct,
            "risk_status": self.risk_status,
        }


def evaluate(assessment: risk.RiskAssessment, now: datetime | None = None) -> Decision:
    """Decide for one DS. Order matters: the most fundamental refusal is reported."""
    def decided(would: bool, reason: str) -> Decision:
        return Decision(assessment.ds_id, would, reason, assessment.risk_pct, assessment.status)

    if assessment.status == risk.STATUS_SIMULATED:
        return decided(False, "simulated_risk_never_dispatches")
    if assessment.status == risk.STATUS_PENDING:
        return decided(False, "risk_formula_pending_approval")
    if assessment.status != risk.STATUS_COMPUTED or not assessment.known:
        return decided(False, "risk_unknown")
    if not risk.is_fresh(assessment, now):
        return decided(False, "risk_assessment_stale")
    if assessment.risk_pct < settings.risk_sms_threshold:
        return decided(False, "below_auto_alert_threshold")
    if not AUTO_DISPATCH_AUTHORIZED:
        return decided(True, "auto_dispatch_not_authorized")
    # Unreachable while AUTO_DISPATCH_AUTHORIZED is False; kept explicit so that
    # authorising it without adding the dispatch step fails loudly in tests.
    raise NotImplementedError("automatic dispatch step has not been implemented")


def run_cycle(
    assess_all: Callable[[], dict[str, risk.RiskAssessment]] = risk.assess_all,
    now: datetime | None = None,
) -> dict:
    """Evaluate every DS once. Overlapping cycles are skipped, never queued."""
    if not _cycle_lock.acquire(blocking=False):
        return {"status": "skipped_overlap", "decisions": [], "dispatched": 0}
    try:
        now = now or datetime.now(tz=timezone.utc)
        try:
            assessments = assess_all()
        except Exception as exc:  # noqa: BLE001 - a failed input source fails the cycle closed
            return {"status": "assessment_failed", "error": type(exc).__name__,
                    "decisions": [], "dispatched": 0}
        decisions = [evaluate(a, now).as_dict() for _, a in sorted(assessments.items())]
        return {
            "status": "evaluated",
            "evaluated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "threshold_pct": settings.risk_sms_threshold,
            "auto_dispatch_authorized": AUTO_DISPATCH_AUTHORIZED,
            "decisions": decisions,
            "dispatched": 0,
        }
    finally:
        _cycle_lock.release()
