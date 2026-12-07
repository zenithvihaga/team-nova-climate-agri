"""Deterministic risk assessment boundary (WP-02).

WHAT IS APPROVED
----------------
* Colour bands: green < 40, yellow 40-79, red >= 80 (constants.risk_level_for).
* Automatic-alert threshold: red, i.e. risk_pct >= RISK_SMS_THRESHOLD (80).
* Weather freshness: the six-hour serving window already used for weather.

WHAT IS NOT APPROVED (blocker B-1)
----------------------------------
* The formula that turns weather into risk_pct.
* Hazard thresholds and the ETA methodology.

So this module never computes a risk value. ``assess()`` returns a
``formula_pending_approval`` assessment for every DS, and the only other source
of non-null values is an explicitly labelled demo simulation. When a formula is
approved it is implemented in ``assess()`` and must return an assessment with
status ``computed``; every consumer already treats the three statuses
differently, so nothing downstream has to change.

Unknown risk is never reported as zero and never counted as green.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from .constants import VALID_DS_IDS, risk_level_for

STATUS_PENDING = "formula_pending_approval"
STATUS_SIMULATED = "simulated"
STATUS_COMPUTED = "computed"
STATUSES = frozenset({STATUS_PENDING, STATUS_SIMULATED, STATUS_COMPUTED})

# Hazard vocabulary as it appears in M4's datasets: rescue_plans.json
# applies_to_hazards and flood_scenario.json ds_risks. Validation only; adding a
# hazard is a data decision, not a backend one.
HAZARDS = frozenset({"flood", "heavy_rain", "drought", "heat", "disease"})

# An ETA cannot be evidenced beyond the 72-hour forecast the backend serves.
MAX_ETA_HOURS = 72

# Same window as weather_service.STALE_TTL_S: the approved six-hour freshness
# policy. Duplicated as a number here to keep this module free of the HTTP layer.
FRESHNESS_S = 6 * 60 * 60
# Tolerated clock skew for an assessment timestamped slightly in the future.
MAX_FUTURE_SKEW_S = 60


class InvalidRiskValue(ValueError):
    """A risk value failed strict validation. Nothing is coerced or clamped."""


class RiskUnavailable(Exception):
    """No approved, fresh, computed risk exists for the requested use."""


def _strict_int(value: Any, field: str, low: int, high: int) -> int:
    # bool is an int subclass; True must not pass as 1.
    if isinstance(value, bool) or not isinstance(value, int):
        if isinstance(value, float) and math.isfinite(value) and value.is_integer():
            value = int(value)
        else:
            raise InvalidRiskValue(f"{field} must be an integer")
    if not low <= value <= high:
        raise InvalidRiskValue(f"{field} must be between {low} and {high}")
    return value


def validate_risk_values(risk_pct: Any, eta_hours: Any, hazard: Any) -> tuple[int, int, str]:
    """Return validated (risk_pct, eta_hours, hazard) or raise InvalidRiskValue.

    An integral float such as 92.0 is accepted as 92 because JSON does not
    distinguish them; 92.5, "92", True, NaN and out-of-range values are rejected.
    """
    pct = _strict_int(risk_pct, "risk_pct", 0, 100)
    eta = _strict_int(eta_hours, "eta_hours", 0, MAX_ETA_HOURS)
    if not isinstance(hazard, str) or hazard not in HAZARDS:
        raise InvalidRiskValue(f"hazard must be one of {sorted(HAZARDS)}")
    return pct, eta, hazard


def _utc_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_utc(text: str) -> datetime:
    return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


@dataclass(frozen=True)
class RiskAssessment:
    ds_id: str
    status: str
    risk_pct: int | None = None
    hazard: str | None = None
    eta_hours: int | None = None
    source: str = "none"
    assessed_at: str | None = None

    @property
    def risk_level(self) -> str | None:
        # Always derived from risk_pct through the approved bands, never stored
        # separately, so the two cannot disagree.
        return risk_level_for(self.risk_pct)

    @property
    def known(self) -> bool:
        return self.risk_pct is not None

    def as_fields(self) -> dict:
        """The five risk fields already published by weather and dashboard."""
        return {
            "risk_pct": self.risk_pct,
            "risk_level": self.risk_level,
            "hazard": self.hazard,
            "eta_hours": self.eta_hours,
            "risk_status": self.status,
        }

    def as_dict(self) -> dict:
        return {
            "ds_id": self.ds_id,
            **self.as_fields(),
            "risk_source": self.source,
            "assessed_at": self.assessed_at,
            "is_simulated": self.status == STATUS_SIMULATED,
        }


def pending(ds_id: str) -> RiskAssessment:
    if ds_id not in VALID_DS_IDS:
        raise ValueError(f"unknown ds_id {ds_id!r}")
    return RiskAssessment(ds_id=ds_id, status=STATUS_PENDING)


def simulated(
    ds_id: str,
    risk_pct: Any,
    eta_hours: Any,
    hazard: Any,
    *,
    scenario_id: str,
    at: datetime | None = None,
) -> RiskAssessment:
    """A demo-scenario value, validated exactly like a computed one would be."""
    if ds_id not in VALID_DS_IDS:
        raise InvalidRiskValue(f"unknown ds_id {ds_id!r}")
    pct, eta, haz = validate_risk_values(risk_pct, eta_hours, hazard)
    return RiskAssessment(
        ds_id=ds_id,
        status=STATUS_SIMULATED,
        risk_pct=pct,
        hazard=haz,
        eta_hours=eta,
        source=f"simulation:{scenario_id}",
        assessed_at=_utc_iso(at or datetime.now(tz=timezone.utc)),
    )


def assess(ds_id: str) -> RiskAssessment:
    """Current risk for one DS.

    No formula is approved (B-1), so this is always pending. It deliberately
    does not fetch weather: there is nothing to compute from it yet, and the
    dashboard calls this for all twelve divisions.
    """
    return pending(ds_id)


def assess_all() -> dict[str, RiskAssessment]:
    return {ds_id: assess(ds_id) for ds_id in sorted(VALID_DS_IDS)}


def is_fresh(assessment: RiskAssessment, now: datetime | None = None) -> bool:
    """True when the assessment is timestamped within the freshness window."""
    if assessment.assessed_at is None:
        return False
    try:
        at = _parse_utc(assessment.assessed_at)
    except ValueError:
        return False
    now = now or datetime.now(tz=timezone.utc)
    age = (now - at).total_seconds()
    return -MAX_FUTURE_SKEW_S <= age <= FRESHNESS_S


def summarize(assessments: dict[str, RiskAssessment] | list[RiskAssessment]) -> dict:
    """DS-level aggregation for the 12-DS map.

    ``unknown`` is its own bucket. A pending DS is not green, and the summary
    reports whether the picture is complete so a consumer cannot mistake
    "no known red" for "no red".
    """
    items = list(assessments.values()) if isinstance(assessments, dict) else list(assessments)
    by_level = {"red": 0, "yellow": 0, "green": 0, "unknown": 0}
    known = [a for a in items if a.known]
    for a in items:
        by_level[a.risk_level or "unknown"] += 1
    highest = max((a.risk_pct for a in known), default=None)
    return {
        "total": len(items),
        "by_level": by_level,
        "known_count": len(known),
        "all_known": len(known) == len(items) and bool(items),
        "max_risk_pct": highest,
        "highest_ds_ids": sorted(a.ds_id for a in known if a.risk_pct == highest),
        "statuses": sorted({a.status for a in items}),
    }


def explain_risk_inputs(
    assessment: RiskAssessment,
    crops: list[str],
    lang: str,
    now: datetime | None = None,
) -> dict:
    """Keyword arguments for nova_ai.explain_risk, or RiskUnavailable.

    explain_risk turns deterministic numbers into farmer-facing text; it must
    never be fed a pending, simulated or stale value. Simulated values are
    refused even in demo mode: the scenario already carries reviewed SMS text,
    and generated wording from invented numbers could be mistaken for a warning.
    """
    if assessment.status != STATUS_COMPUTED:
        raise RiskUnavailable(f"risk is {assessment.status}; explain_risk not called")
    if not assessment.known or assessment.hazard is None or assessment.eta_hours is None:
        raise RiskUnavailable("computed assessment is incomplete")
    if not is_fresh(assessment, now):
        raise RiskUnavailable("risk assessment is stale")
    if lang not in ("si", "ta", "en"):
        raise RiskUnavailable("unsupported language")
    return {
        "ds_id": assessment.ds_id,
        "risk_pct": assessment.risk_pct,
        "eta_hours": assessment.eta_hours,
        "hazard": assessment.hazard,
        "crops": list(crops),
        "lang": lang,
        "risk_level": assessment.risk_level,
    }
