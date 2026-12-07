"""Deterministic Smart To-Do rule set.

SCOPE AND PROVENANCE
--------------------
There is no approved agricultural task catalogue in the repository, so this module
deliberately implements only the tasks whose trigger and benefit are already
approved elsewhere:

- The trigger is M1's deterministic Rain Guard condition
  (rain_prob_48h >= 60% OR rain_48h_mm >= 15mm), the same condition that governs
  spray clearance under CLAUDE.md Rule 4.
- The two actions are the ones named as the basis of the approved per-acre impact
  coefficients in data/impact_factors.json (M4, meta.version 1.1):
    * "Skipping one unnecessary irrigation cycle ahead of forecasted rain"
      -> water_l 4000, energy_kwh 2.5
    * "Deferring one top-dressing fertilizer/agrochemical application before
      >60% 48h heavy rain" -> fertilizer_kg 15, money_rs 4500

No other task is generated. When the Rain Guard is inactive, or when the forecast
is missing or incomplete, the task list is EMPTY and the reason is reported.
Filler tasks are never invented to populate the list.

Expanding this rule set requires an approved agronomic task specification
(coordination item: M4 / Technical Lead).
"""

from __future__ import annotations

RULESET_VERSION = "rain_guard_deferral_v1"
RULESET_BASIS = (
    "Trigger: M1 deterministic Rain Guard. Actions: the two deferral actions named "
    "as the basis of data/impact_factors.json v1.1 per-acre coefficients."
)

# action identifiers are stable snake_case keys stored in todo_log.action
ACTION_SKIP_IRRIGATION = "skip_irrigation"
ACTION_DEFER_FERTILIZER = "defer_fertilizer"

APPROVED_ACTIONS: frozenset[str] = frozenset({
    ACTION_SKIP_IRRIGATION,
    ACTION_DEFER_FERTILIZER,
})

_TITLES = {
    ACTION_SKIP_IRRIGATION: {
        "si": "ජල සම්පාදනය මඟ හරින්න",
        "ta": "நீர்ப்பாசனத்தைத் தவிர்க்கவும்",
        "en": "Skip the next irrigation cycle",
    },
    ACTION_DEFER_FERTILIZER: {
        "si": "පොහොර යෙදීම කල් දමන්න",
        "ta": "உர இடுதலைத் தாமதப்படுத்தவும்",
        "en": "Defer fertilizer / agrochemical application",
    },
}

_REASONS = {
    ACTION_SKIP_IRRIGATION: {
        "si": "ඉදිරි පැය 48 තුළ වැසි අපේක්ෂිත බැවින් ජල සම්පාදනය අවශ්‍ය නොවේ.",
        "ta": "அடுத்த 48 மணி நேரத்தில் மழை எதிர்பார்க்கப்படுவதால் நீர்ப்பாசனம் தேவையில்லை.",
        "en": "Rain is forecast within 48 hours, so irrigation is not needed.",
    },
    ACTION_DEFER_FERTILIZER: {
        "si": "අපේක්ෂිත වැසි නිසා පොහොර සේදී යා හැක; වැසියෙන් පසු යොදන්න.",
        "ta": "எதிர்பார்க்கப்படும் மழையால் உரம் அடித்துச் செல்லப்படும்; மழைக்குப் பின் இடவும்.",
        "en": "Forecast rain would wash fertilizer away; apply after the rain passes.",
    },
}

_SOURCES = {
    ACTION_SKIP_IRRIGATION: "data/impact_factors.json v1.1 (water_l, energy_kwh assumptions)",
    ACTION_DEFER_FERTILIZER: "data/impact_factors.json v1.1 (fertilizer_kg, money_rs assumptions)",
}


def generate_tasks(
    *,
    guard_active: bool,
    weather_known: bool,
    acres: float,
    lang: str = "si",
) -> list[dict]:
    """Return the approved task list for one plot.

    Empty when the forecast is unusable or the Rain Guard is inactive: in neither
    case is there an approved preventive action to recommend.
    """
    if not weather_known or not guard_active:
        return []
    lang = lang if lang in ("si", "ta", "en") else "si"
    return [
        {
            # The creditable identity is assigned by backend/tasks.issue when the
            # task is persisted; the rule set itself never mints an id.
            "action": action,
            "title": _TITLES[action][lang],
            "reason": _REASONS[action][lang],
            "acres": round(float(acres), 2),
            "trigger": "rain_guard_active",
            "basis": "model_estimate",
            "source": _SOURCES[action],
        }
        for action in (ACTION_SKIP_IRRIGATION, ACTION_DEFER_FERTILIZER)
    ]


def no_task_reason(*, weather_known: bool, guard_active: bool) -> str:
    """Machine-readable explanation for an empty task list."""
    if not weather_known:
        return "weather_unavailable_no_task_generated"
    if not guard_active:
        return "no_preventive_action_indicated"
    return "tasks_available"
