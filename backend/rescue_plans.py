"""72-hour rescue-plan dataset validation, matching and language selection (WP-07).

PUBLICATION IS BLOCKED (B-4, QA007-C07)
---------------------------------------
data/rescue_plans.json is team-written guidance with meta.review_status
"needs_expert_review", and meta.assumed_keys marks its field set as proposed.
Emergency guidance that no expert has reviewed must not be served as an
approved recommendation, so this module has no public route. It is used
internally -- the flood simulation checks that the plan ids it references exist
and fit the scenario -- and it reports ``publishable`` so that the day the
review lands, the gate is one explicit value rather than a code hunt.

Validation is strict and whole-file: one malformed plan rejects the dataset,
because a partially valid emergency dataset is worse than an absent one.
"""

from __future__ import annotations

import re
from typing import Any

from .catalog import valid_crops
from .datasets import DatasetUnavailable, load_json, meta_of
from .risk import HAZARDS, MAX_ETA_HOURS
from .sms import validate_message

DATASET = "rescue_plans.json"
LANGS = ("si", "ta", "en")
# The token M4 will use to mark expert sign-off is not defined yet; "approved"
# is the only value accepted until it is (coordination QA007-C07).
PUBLISHABLE_REVIEW_STATUSES = frozenset({"approved"})
_PLAN_ID_RE = re.compile(r"^rp_[a-z][a-z0-9_]{1,40}$")
# Worst case for template rendering: the longest numbers the SMS can carry.
_WORST_CASE = {"risk_pct": 100, "eta_hours": MAX_ETA_HOURS}


def _text(value: Any, where: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise DatasetUnavailable(f"{where} must be non-empty text")
    return value.strip()


def _int(value: Any, where: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise DatasetUnavailable(f"{where} must be an integer in [{low}, {high}]")
    return value


def _validate_plan(plan: Any, index: int, crops: frozenset[str]) -> dict:
    where = f"plans[{index}]"
    if not isinstance(plan, dict):
        raise DatasetUnavailable(f"{where} must be an object")
    plan_id = plan.get("plan_id")
    if not isinstance(plan_id, str) or not _PLAN_ID_RE.match(plan_id):
        raise DatasetUnavailable(f"{where}.plan_id is invalid")
    hazard = plan.get("hazard")
    if hazard not in HAZARDS:
        raise DatasetUnavailable(f"{where}.hazard {hazard!r} is not a known hazard")
    applies = plan.get("applies_to_hazards")
    if (not isinstance(applies, list) or not applies
            or any(h not in HAZARDS for h in applies) or hazard not in applies):
        raise DatasetUnavailable(f"{where}.applies_to_hazards must list known hazards incl. hazard")
    crop_ids = plan.get("crop_ids")
    if not isinstance(crop_ids, list) or not crop_ids or any(c not in crops for c in crop_ids):
        raise DatasetUnavailable(f"{where}.crop_ids must list catalog crops")
    disease_ids = plan.get("disease_ids", [])
    if not isinstance(disease_ids, list) or any(not isinstance(d, str) for d in disease_ids):
        raise DatasetUnavailable(f"{where}.disease_ids must be a list of identifiers")

    trigger = plan.get("trigger")
    if not isinstance(trigger, dict) or not isinstance(trigger.get("auto_sms"), bool):
        raise DatasetUnavailable(f"{where}.trigger must carry a boolean auto_sms")
    _int(trigger.get("min_risk_pct"), f"{where}.trigger.min_risk_pct", 0, 100)
    _int(trigger.get("max_eta_hours"), f"{where}.trigger.max_eta_hours", 0, MAX_ETA_HOURS)

    for lang in LANGS:
        _text(plan.get(f"title_{lang}"), f"{where}.title_{lang}")
    _validate_timeline(plan.get("timeline"), where)
    _validate_alerts(plan.get("fallback_alert"), where)
    return plan


def _validate_timeline(timeline: Any, where: str) -> None:
    if not isinstance(timeline, list) or not timeline:
        raise DatasetUnavailable(f"{where}.timeline must be a non-empty list")
    offsets = []
    for step_index, step in enumerate(timeline):
        step_where = f"{where}.timeline[{step_index}]"
        if not isinstance(step, dict):
            raise DatasetUnavailable(f"{step_where} must be an object")
        _text(step.get("phase"), f"{step_where}.phase")
        offsets.append(_int(step.get("offset_hours"), f"{step_where}.offset_hours",
                            -MAX_ETA_HOURS, MAX_ETA_HOURS))
        for lang in LANGS:
            _text(step.get(f"text_{lang}"), f"{step_where}.text_{lang}")
    if offsets != sorted(offsets):
        raise DatasetUnavailable(f"{where}.timeline must be in chronological order")


def _validate_alerts(alerts: Any, where: str) -> None:
    if not isinstance(alerts, dict):
        raise DatasetUnavailable(f"{where}.fallback_alert must be an object")
    for lang in LANGS:
        alert = alerts.get(lang)
        alert_where = f"{where}.fallback_alert.{lang}"
        if not isinstance(alert, dict):
            raise DatasetUnavailable(f"{alert_where} must be an object")
        _text(alert.get("headline"), f"{alert_where}.headline")
        steps = alert.get("action_steps")
        if not isinstance(steps, list) or len(steps) != 3:
            raise DatasetUnavailable(f"{alert_where}.action_steps must hold exactly 3 steps")
        for s_index, step in enumerate(steps):
            _text(step, f"{alert_where}.action_steps[{s_index}]")
        template = _text(alert.get("sms_template"), f"{alert_where}.sms_template")
        try:
            # M4's rule (meta.fallback_alert_shape) renders every template with
            # risk_pct and eta_hours; a template may omit either -- a disease has
            # no arrival time -- but an unknown placeholder fails to render. The
            # rendered text must then pass the same rules POST /api/alerts/send
            # enforces, at the worst-case length.
            validate_message(template.format(**_WORST_CASE))
        except (KeyError, IndexError, ValueError) as exc:
            # SmsValidationError is a ValueError; str.format raises the others.
            raise DatasetUnavailable(f"{alert_where}.sms_template is not sendable: {exc}") from exc


def load_plans() -> tuple[list[dict], dict]:
    """Return (validated plans, review metadata). Raises DatasetUnavailable."""
    document = load_json(DATASET)
    plans = document.get("plans") if isinstance(document, dict) else None
    if not isinstance(plans, list) or not plans:
        raise DatasetUnavailable("rescue_plans.json must contain a non-empty plans list")
    crops, _ = valid_crops()
    validated = [_validate_plan(p, i, crops) for i, p in enumerate(plans)]
    ids = [p["plan_id"] for p in validated]
    if len(ids) != len(set(ids)):
        raise DatasetUnavailable("rescue_plans.json has duplicate plan_id values")
    meta = meta_of(document)
    review_status = meta.get("review_status")
    return validated, {
        "dataset": f"data/{DATASET}",
        "version": meta.get("version"),
        "review_status": review_status,
        "publishable": review_status in PUBLISHABLE_REVIEW_STATUSES,
        "keys_status": "proposed" if meta.get("assumed_keys") else "unspecified",
    }


def match(plans: list[dict], hazard: str, crop_id: str) -> list[dict]:
    """Plans that apply to ``hazard`` for ``crop_id``; primary-hazard plans first."""
    if hazard not in HAZARDS:
        raise ValueError(f"unknown hazard {hazard!r}")
    hits = [p for p in plans if hazard in p["applies_to_hazards"] and crop_id in p["crop_ids"]]
    return sorted(hits, key=lambda p: (p["hazard"] != hazard, p["plan_id"]))


def localize(plan: dict, lang: str) -> dict:
    """One language of a plan. No silent fallback to another language."""
    if lang not in LANGS:
        raise ValueError(f"unsupported language {lang!r}")
    return {
        "plan_id": plan["plan_id"],
        "hazard": plan["hazard"],
        "title": plan[f"title_{lang}"],
        "timeline": [
            {"phase": s["phase"], "offset_hours": s["offset_hours"], "text": s[f"text_{lang}"]}
            for s in plan["timeline"]
        ],
        "alert": dict(plan["fallback_alert"][lang]),
        "lang": lang,
    }
