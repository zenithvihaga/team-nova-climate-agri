"""One place that turns a DS forecast into the deterministic Rain Guard verdict.

Both the Plant Doctor route and the Smart To-Do route needed the same twenty
lines: fetch the DS forecast, aggregate 48 hours of rain, decide whether the
evidence is complete, read M1's thresholds, and compare. Two copies of a
safety-critical comparison can drift apart, so the evaluation lives here and the
routes only choose which verdict they need.

The two verdicts are deliberately different, and naming them makes the difference
visible instead of implicit:

* ``active_or_unknown`` -- fail-closed. Used where the consequence of being wrong
  is a farmer spraying before rain: no usable forecast counts as "guarded".
* ``active_with_evidence`` -- requires real evidence. Used where the consequence
  is recommending work: a missing forecast must not manufacture a task.

Nothing here estimates risk, hazard or ETA; no approved formula exists.
"""

from __future__ import annotations

from dataclasses import dataclass

from . import ai_adapter
from .weather_service import WeatherUnavailableError, get_forecast, rain_totals

#: Used only when nova_ai cannot report its own thresholds. Identical to M1's
#: deterministic Rain Guard constants and to CLAUDE.md Rule 4.
FALLBACK_THRESHOLDS = {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0}

REQUIRED_HOURS = 48


@dataclass(frozen=True)
class RainGuard:
    """The deterministic Rain Guard inputs and verdict for one DS division."""

    rain_prob_48h_pct: int | None
    rain_48h_mm: float | None
    weather_source: str
    thresholds: dict
    thresholds_source: str

    @property
    def weather_known(self) -> bool:
        """True only when 48 contiguous hours of complete evidence were served."""
        return self.rain_prob_48h_pct is not None

    @property
    def active_with_evidence(self) -> bool:
        """Guard tripped by actual forecast evidence."""
        if not self.weather_known:
            return False
        return (
            self.rain_prob_48h_pct >= self.thresholds["rain_prob_pct_gte"]
            or self.rain_48h_mm >= self.thresholds["rain_mm_48h_gte"]
        )

    @property
    def active_or_unknown(self) -> bool:
        """Fail-closed verdict: unknown weather is treated as guarded."""
        return not self.weather_known or self.active_with_evidence

    def as_dict(self, *, active: bool) -> dict:
        """The ``rain_guard`` block shared by the API responses."""
        return {
            "active": active,
            "rain_prob_48h_pct": self.rain_prob_48h_pct,
            "rain_48h_mm": self.rain_48h_mm,
            "weather_source": self.weather_source,
            "thresholds": self.thresholds,
            "thresholds_source": self.thresholds_source,
            "required_hours": REQUIRED_HOURS,
        }


def _thresholds() -> tuple[dict, str]:
    reported = ai_adapter.rain_guard_thresholds()
    if reported:
        return reported, "nova_ai"
    return FALLBACK_THRESHOLDS, "backend_constant"


def evaluate(ds_id: str) -> RainGuard:
    """Fetch and aggregate the DS forecast. Blocking: call via run_in_threadpool.

    Incomplete evidence -- fewer than 48 hours after serving-time re-anchoring, a
    missing probability, or any gap in the window -- is reported as such rather
    than averaged over, so a partial forecast can never clear spraying.
    """
    weather_source = "unavailable"
    rain_prob: int | None = None
    rain_mm: float | None = None
    try:
        forecast, weather_source, _age = get_forecast(ds_id)
        totals = rain_totals(forecast.get("hourly_72h", []), REQUIRED_HOURS)
        if (
            totals["hours"] >= REQUIRED_HOURS
            and totals["max_rain_prob_pct"] is not None
            and totals["missing_values"] == 0
        ):
            rain_prob = int(round(totals["max_rain_prob_pct"]))
            rain_mm = float(totals["rain_mm"])
        else:
            weather_source = "incomplete"
    except WeatherUnavailableError:
        weather_source = "unavailable"

    thresholds, source = _thresholds()
    return RainGuard(
        rain_prob_48h_pct=rain_prob,
        rain_48h_mm=rain_mm,
        weather_source=weather_source,
        thresholds=thresholds,
        thresholds_source=source,
    )
