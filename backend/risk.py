"""Deterministic risk assessment: the only source of risk_pct, hazard and ETA.

Implements the Technical Lead's ratified prototype formula (DEV-012, version
``FORMULA_VERSION``). The result is a rule-based risk index, not a statistically
calibrated probability of a disaster, and heavy_rain is not a landslide model.

Statuses: ``computed`` (fresh, complete inputs), ``stale`` (only data older than
six hours exists), ``unavailable`` (a required input is missing or invalid) and
``simulated`` (labelled demo scenario). Unknown risk is never reported as zero
and never counted as green. Nothing here substitutes a missing measurement.

Open interpretation questions are carried on the assessment (``ambiguities``);
where one would change an automatic alert, ``auto_alert_blocked`` is set.
"""

from __future__ import annotations

import logging
import math
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from .constants import VALID_DS_IDS, risk_level_for

logger = logging.getLogger(__name__)

STATUS_UNAVAILABLE = "unavailable"
STATUS_STALE = "stale"
STATUS_SIMULATED = "simulated"
STATUS_COMPUTED = "computed"
STATUSES = frozenset({STATUS_UNAVAILABLE, STATUS_STALE, STATUS_SIMULATED, STATUS_COMPUTED})

FORMULA_VERSION = "nova_prototype_risk_v1"
RISK_BASIS = "prototype_rule_based_risk_index_not_a_calibrated_probability"
ENGINE_HAZARDS = ("flood", "heavy_rain", "drought")
# Divisions named by the Technical Lead's hill/slope heavy_rain rule.
HILL_SLOPE_DS = frozenset({"NUE-NUE", "NUE-WAL", "NUE-HAN", "NUE-KOT", "KAL-PAL"})
RED_PCT = 80
DRY_HOUR_MM = 0.2
FORECAST_HOURS = 72
PROB_HOURS = 48
# How long a failed assessment is reused, so an unreachable provider does not
# stall every dashboard request.
FAILURE_MEMO_S = 60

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
    reason: str | None = None
    inputs: dict | None = None
    scores: dict | None = None
    ambiguities: tuple[str, ...] = ()
    auto_alert_blocked: str | None = None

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

    def detail(self) -> dict:
        """Provenance and evidence published beside the five risk fields."""
        return {
            "risk_basis": RISK_BASIS,
            "formula_version": FORMULA_VERSION,
            "weather_source": self.source,
            "assessed_at": self.assessed_at,
            "reason": self.reason,
            "inputs": self.inputs,
            "scores": self.scores,
            "ambiguities": list(self.ambiguities),
            "auto_alert_blocked": self.auto_alert_blocked,
        }

    def as_dict(self) -> dict:
        return {
            "ds_id": self.ds_id,
            **self.as_fields(),
            "risk_source": self.source,
            "assessed_at": self.assessed_at,
            "is_simulated": self.status == STATUS_SIMULATED,
        }


def unknown(ds_id: str, status: str = STATUS_UNAVAILABLE, reason: str | None = None,
            source: str = "none") -> RiskAssessment:
    if ds_id not in VALID_DS_IDS:
        raise ValueError(f"unknown ds_id {ds_id!r}")
    return RiskAssessment(ds_id=ds_id, status=status, reason=reason, source=source)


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


# ---------------------------------------------------------------------------
# Formula (pure functions: no I/O, no clock)
# ---------------------------------------------------------------------------

def _measure(value: Any, field: str, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidRiskValue(f"{field} is missing or not a number")
    if not math.isfinite(value) or not 0 <= value <= high:
        raise InvalidRiskValue(f"{field} is outside 0-{high:g}")
    return float(value)


def _dry_run_length(rain: list[float]) -> int:
    count = 0
    for value in rain:
        if value >= DRY_HOUR_MM:
            break
        count += 1
    return count


def compute_inputs(hours: list[dict], monthly_avg_rain_mm: Any,
                   past_rain_mm: list[float] | None = None) -> dict:
    """The approved inputs from a contiguous series starting at the current hour.

    ``past_rain_mm`` is the contiguous hourly rain immediately before the first
    forecast hour, oldest first; it only extends a dry spell that is still
    running. Raises InvalidRiskValue rather than filling any gap.
    """
    if len(hours) < FORECAST_HOURS:
        raise InvalidRiskValue("forecast_coverage_below_72h")
    monthly = _measure(monthly_avg_rain_mm, "monthly_avg_rain_mm", 10000)
    window = hours[:FORECAST_HOURS]
    rain = [_measure(h.get("rain_mm"), "rain_mm", 500) for h in window]
    probs = [_measure(h.get("rain_prob_pct"), "rain_prob_pct", 100) for h in window[:PROB_HOURS]]
    winds = [h.get("wind_kmh") for h in window[:PROB_HOURS]]
    # Sums are rounded to the provider's precision so boundaries are exact.
    rain_24h_max = max(round(sum(rain[i:i + 24]), 3) for i in range(FORECAST_HOURS - 23))
    rain_72h_sum = round(sum(rain), 3)
    monthly_3day = (monthly / 30.0) * 3.0
    forecast_dry = _dry_run_length(rain)
    past = [_measure(v, "past rain_mm", 500) for v in (past_rain_mm or [])]
    past_dry = _dry_run_length(past[::-1]) if forecast_dry else 0
    return {
        "rain_24h_max": rain_24h_max,
        "rain_72h_sum": rain_72h_sum,
        "rain_prob_max": max(probs),
        # Approved input with no scoring weight: reported only.
        "wind_max": (max(_measure(w, "wind_kmh", 400) for w in winds)
                     if all(w is not None for w in winds) else None),
        "monthly_avg_rain_mm": round(monthly, 2),
        "monthly_3day_avg_mm": round(monthly_3day, 3),
        "ratio_vs_10y": rain_72h_sum / max(monthly_3day, 10.0),
        "forecast_dry_hours": forecast_dry,
        "dry_hours": forecast_dry + past_dry,
    }


def flood_score(rain_24h_max: float, ratio_vs_10y: float, rain_prob_max: float) -> int:
    rain_score = min(100, round((rain_24h_max / 120.0) * 100))
    anomaly_score = min(100, round((ratio_vs_10y / 3.0) * 100))
    return _clamp(round(0.55 * rain_score + 0.25 * anomaly_score + 0.20 * rain_prob_max))


def heavy_rain_score(rain_24h_max: float, rain_prob_max: float) -> int:
    return _clamp(round(0.65 * min(100, (rain_24h_max / 85.0) * 100) + 0.35 * rain_prob_max))


def drought_score(rain_72h_sum: float, rain_prob_max: float, dry_hours: int,
                  historical_dry_days: int | None = None) -> int:
    score = 0
    if rain_72h_sum < 5.0 and rain_prob_max < 25:
        score = min(85, round(40 + (dry_hours / 72.0) * 45))
    # Historical rule: 14+ consecutive dry days give at least 60. No approved
    # definition of a historical dry day exists, so the engine passes None.
    if historical_dry_days is not None and historical_dry_days >= 14:
        score = max(score, 60)
    return _clamp(score)


def _clamp(value: int) -> int:
    return max(0, min(100, value))


def select_hazard(ds_id: str, inputs: dict,
                  historical_dry_days: int | None = None) -> dict:
    """Maximum applicable score. heavy_rain is not applicable once flood is red."""
    prob = inputs["rain_prob_max"]
    flood = flood_score(inputs["rain_24h_max"], inputs["ratio_vs_10y"], prob)
    heavy = heavy_rain_score(inputs["rain_24h_max"], prob)
    drought = drought_score(inputs["rain_72h_sum"], prob, inputs["dry_hours"], historical_dry_days)
    candidates = {"flood": flood}
    if flood < RED_PCT:
        candidates["heavy_rain"] = heavy
    candidates["drought"] = drought
    top = max(candidates.values())
    winners = [h for h in ENGINE_HAZARDS if candidates.get(h) == top]
    hill_rule = ds_id in HILL_SLOPE_DS and inputs["rain_24h_max"] >= 50 and flood < RED_PCT
    hazard = "heavy_rain" if hill_rule and "heavy_rain" in winners else winners[0]

    ambiguities, blocked = [], None
    if hill_rule and hazard != "heavy_rain":
        ambiguities.append("heavy_rain_rule_precedence_over_maximum_score")
    if hazard == "heavy_rain" and ds_id not in HILL_SLOPE_DS:
        ambiguities.append("heavy_rain_applicability_outside_hill_divisions")
        if top >= RED_PCT:
            blocked = "heavy_rain_applicability_pending"
    if hazard == "drought" and top >= RED_PCT and drought_score(
            inputs["rain_72h_sum"], prob, inputs["forecast_dry_hours"]) < RED_PCT:
        ambiguities.append("drought_dry_hours_window")
        blocked = "drought_dry_hours_window_pending"
    if historical_dry_days is None:
        ambiguities.append("historical_dry_day_definition_not_approved")
    return {
        "hazard": hazard,
        "risk_pct": top,
        "scores": {"flood": flood, "heavy_rain": heavy, "drought": drought},
        "ambiguities": tuple(ambiguities),
        "auto_alert_blocked": blocked,
    }


def estimate_eta(hazard: str, risk_pct: int, hours: list[dict]) -> int | None:
    """Hours from the current hour to the first qualifying forecast hour.

    Qualifying: rain >= 5 mm in the hour or >= 20 mm in the six hours ending
    there. If the current hour already qualifies it is "already raining": six
    hours. Otherwise the first qualifying hour, else the peak hour, in 1-72. With
    no forecast rain at all there is no peak, so the ETA stays unknown.
    """
    if hazard == "drought":
        return 24 if risk_pct >= 70 else 48
    rain = [float(h["rain_mm"]) for h in hours[:FORECAST_HOURS]]
    for index, value in enumerate(rain):
        if value >= 5.0 or round(sum(rain[max(0, index - 5):index + 1]), 3) >= 20.0:
            return 6 if index == 0 else min(MAX_ETA_HOURS, max(1, index))
    peak = max(rain, default=0.0)
    if peak <= 0:
        return None
    return min(MAX_ETA_HOURS, max(1, rain.index(peak)))


def _past_rain(forecast: dict, hours: list[dict]) -> list[float]:
    """Rain for the unbroken hours ending just before the first forecast hour."""
    past = forecast.get("past_hours") or []
    if not past or not hours:
        return []
    expected = datetime.fromisoformat(hours[0]["time"])
    values: list[float] = []
    for entry in reversed(past):
        expected -= timedelta(hours=1)
        if datetime.fromisoformat(entry["time"]) != expected or entry.get("rain_mm") is None:
            break
        values.append(entry["rain_mm"])
    return values[::-1]


def _obtained_at(forecast: dict, age_s: float, now: datetime) -> datetime:
    """The snapshot's own timestamp. ``now - age`` drifts across a second boundary,
    which would give one forecast two identities and let it be alerted twice."""
    fetched = forecast.get("fetched_at_epoch")
    if fetched is not None:
        return datetime.fromtimestamp(fetched, tz=timezone.utc)
    generated = forecast.get("generated_at")
    if isinstance(generated, str):
        return datetime.fromisoformat(generated)
    return now - timedelta(seconds=age_s)


def assess_forecast(ds_id: str, forecast: dict, weather_source: str, age_s: float,
                    history: dict | None, now: datetime | None = None) -> RiskAssessment:
    """Assessment from one already-validated, re-anchored forecast."""
    now = now or datetime.now(tz=timezone.utc)
    if age_s < 0:
        return unknown(ds_id, STATUS_UNAVAILABLE, "weather_age_unknown", weather_source)
    if age_s > FRESHNESS_S:
        return unknown(ds_id, STATUS_STALE, "weather_older_than_six_hours", weather_source)
    monthly = (history or {}).get("monthly_avg_rain_mm")
    if monthly is None:
        return unknown(ds_id, STATUS_UNAVAILABLE, "ten_year_monthly_baseline_unavailable",
                       weather_source)
    hours = forecast.get("hourly_72h") or []
    try:
        inputs = compute_inputs(hours, monthly, _past_rain(forecast, hours))
        choice = select_hazard(ds_id, inputs)
        eta = estimate_eta(choice["hazard"], choice["risk_pct"], hours)
    except InvalidRiskValue as exc:
        return unknown(ds_id, STATUS_UNAVAILABLE, str(exc), weather_source)
    except (KeyError, TypeError, ValueError) as exc:
        return unknown(ds_id, STATUS_UNAVAILABLE, f"invalid_forecast ({type(exc).__name__})",
                       weather_source)
    return RiskAssessment(
        ds_id=ds_id,
        status=STATUS_COMPUTED,
        risk_pct=choice["risk_pct"],
        hazard=choice["hazard"],
        eta_hours=eta,
        source=weather_source,
        # When the data was obtained, so freshness follows the data.
        assessed_at=_utc_iso(_obtained_at(forecast, age_s, now)),
        inputs={**inputs, "ratio_vs_10y": round(inputs["ratio_vs_10y"], 3)},
        scores=choice["scores"],
        ambiguities=choice["ambiguities"],
        auto_alert_blocked=choice["auto_alert_blocked"],
    )


# ---------------------------------------------------------------------------
# Orchestration (weather_service imports this module, hence the local import)
# ---------------------------------------------------------------------------

_failures: dict[str, tuple[float, RiskAssessment]] = {}


def clear_memo() -> None:
    _failures.clear()


def assess(ds_id: str) -> RiskAssessment:
    """Current risk for one DS from live, cached or fresh fallback weather."""
    from . import weather_service

    if ds_id not in VALID_DS_IDS:
        raise ValueError(f"unknown ds_id {ds_id!r}")
    memo = _failures.get(ds_id)
    if memo and time.monotonic() - memo[0] < FAILURE_MEMO_S:
        return memo[1]
    try:
        forecast, source, age_s = weather_service.get_forecast(ds_id)
        history, _ = weather_service.get_history(ds_id, None)
        result = assess_forecast(ds_id, forecast, source, age_s, history)
    except weather_service.WeatherUnavailableError:
        stale = weather_service.has_expired_data(ds_id)
        result = unknown(
            ds_id,
            STATUS_STALE if stale else STATUS_UNAVAILABLE,
            "weather_older_than_six_hours" if stale else "no_weather_data",
        )
    except Exception:  # noqa: BLE001 - risk must never take a page down
        logger.exception("Risk assessment failed for %s", ds_id)
        result = unknown(ds_id, STATUS_UNAVAILABLE, "assessment_error")
    if result.status == STATUS_COMPUTED:
        _failures.pop(ds_id, None)
    else:
        _failures[ds_id] = (time.monotonic(), result)
    return result


def assess_all() -> dict[str, RiskAssessment]:
    ds_ids = sorted(VALID_DS_IDS)
    with ThreadPoolExecutor(max_workers=len(ds_ids), thread_name_prefix="nova-risk") as pool:
        return dict(zip(ds_ids, pool.map(assess, ds_ids)))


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
