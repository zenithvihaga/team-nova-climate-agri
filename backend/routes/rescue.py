"""GET /api/rescue-plan/{ds_id} -- 72-hour rescue plans (any signed-in user).

The content is M4's data/rescue_plans.json, approved by the Technical Lead as
illustrative prototype guidance. That is not expert agricultural certification,
and the response says so beside the dataset's own review_status.

Callers see only their own division. SMS templates and "reply 2" wording are
never served: two-way SMS is a labelled simulation.
"""

import logging
import re
from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse

from .. import ai_adapter, flood_simulation, rescue_plans, risk, risk_alerts
from ..catalog import valid_crops
from ..config import settings
from ..constants import VALID_DS_IDS
from ..datasets import DatasetUnavailable
from ..db import get_connection
from ..deps import get_current_user
from ..envelope import error, ok

logger = logging.getLogger(__name__)

router = APIRouter(tags=["rescue"])

_REPLY_RE = re.compile(
    r"(?i)\s*\([^()]*(?:reply 2|2 ලෙස පිළිතුරු|2 என பதிலளி)[^()]*\)"
    r"|\s*Reply 1\s*=[^.]*$"
)

NOTICE = {
    "si": "මෙය ආදර්ශ (prototype) මාර්ගෝපදේශයකි. ක්‍රියා කිරීමට පෙර ඔබේ ප්‍රදේශයේ කෘෂිකර්ම උපදේශකගෙන් විමසන්න.",
    "ta": "இது மாதிரி (prototype) வழிகாட்டல். செயல்படுவதற்கு முன் உங்கள் பகுதி விவசாயப் போதனாசிரியரிடம் கேளுங்கள்.",
    "en": "Illustrative prototype guidance. Ask your local Agriculture Instructor before acting.",
}


def _clean(text: str) -> str:
    return _REPLY_RE.sub("", text).strip()


def _plan_view(plan: dict, lang: str) -> dict:
    view = rescue_plans.localize(plan, lang)
    alert = view["alert"]
    view["alert"] = {
        "headline": _clean(alert["headline"]),
        "action_steps": [_clean(s) for s in alert["action_steps"]],
    }
    view["timeline"] = [{**step, "text": _clean(step["text"])} for step in view["timeline"]]
    view["applies_to_hazards"] = list(plan["applies_to_hazards"])
    view["crop_ids"] = list(plan["crop_ids"])
    return view


def _provenance(is_fallback: bool) -> str:
    """Only what the execution path proves: auto mode cannot tell cache from live."""
    if is_fallback:
        return "fallback_template"
    return {"cache": "recorded_cache", "live": "live_model"}.get(
        settings.ai_mode, "live_or_recorded_not_distinguished"
    )


def _risk_alert(assessment: risk.RiskAssessment, crops: list[str], lang: str) -> dict | None:
    """Plain-language explanation of a computed yellow or red risk."""
    if assessment.status != risk.STATUS_COMPUTED or assessment.risk_level == "green":
        return None
    try:
        result = ai_adapter.explain_risk(risk.explain_risk_inputs(assessment, crops, lang))
        return {
            "headline": _clean(result["headline"]),
            "action_steps": [_clean(s) for s in result["action_steps"]],
            "is_fallback": result["is_fallback"],
            "provenance": _provenance(result["is_fallback"]),
        }
    except (risk.RiskUnavailable, ai_adapter.AIUnavailableError, KeyError) as exc:
        logger.warning("Risk explanation unavailable: %s", type(exc).__name__)
    try:
        text, _ = risk_alerts.message(assessment, lang)
    except (risk.RiskUnavailable, ValueError):
        return None
    return {"headline": text, "action_steps": [], "is_fallback": True,
            "provenance": "deterministic_template"}


def _user_crops(user: dict, catalog: frozenset[str]) -> list[str]:
    if user["role"] != "farmer":
        return []
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT DISTINCT crop_id FROM plots WHERE user_id = ?", (user["user_id"],)
        ).fetchall()
    finally:
        conn.close()
    return sorted(r["crop_id"] for r in rows if r["crop_id"] in catalog)


def _simulated(ds_id: str, user: dict) -> risk.RiskAssessment | None:
    conn = get_connection()
    try:
        overlay = flood_simulation.overlay(conn, officer_is_demo=bool(user["is_demo"]))
    finally:
        conn.close()
    return overlay.get("assessments", {}).get(ds_id)


@router.get("/api/rescue-plan/{ds_id}")
def rescue_plan(
    ds_id: str,
    lang: Literal["si", "ta", "en"] = Query("si"),
    crop: str | None = Query(None, max_length=32),
    hazard: Literal["flood", "heavy_rain", "drought"] | None = Query(None),
    user: dict = Depends(get_current_user),
) -> JSONResponse:
    if ds_id not in VALID_DS_IDS:
        return JSONResponse(status_code=404,
                            content=error("NOT_FOUND", "ds_id is not in the pilot scope"))
    if ds_id != user["ds_id"]:
        return JSONResponse(status_code=403,
                            content=error("FORBIDDEN", "You can only view your own division"))
    try:
        catalog, _ = valid_crops()
        if crop is not None and crop not in catalog:
            return JSONResponse(status_code=422,
                                content=error("VALIDATION_ERROR", "Unknown crop"))
        plans, meta = rescue_plans.load_plans()
    except DatasetUnavailable as exc:
        logger.warning("Rescue plans unavailable: %s", exc)
        return JSONResponse(status_code=503, content=error("SERVICE_UNAVAILABLE",
                                                           "Rescue plans are unavailable"))
    if not meta["prototype_publishable"]:
        return JSONResponse(status_code=503, content=error(
            "SERVICE_UNAVAILABLE", "Rescue plans are not cleared for publication"))

    assessment = risk.assess(ds_id)
    simulated = _simulated(ds_id, user)
    if hazard is not None:
        applied, source = hazard, "requested"
    elif simulated is not None:
        applied, source = simulated.hazard, "simulation"
    elif assessment.known and assessment.risk_level != "green":
        applied, source = assessment.hazard, "computed_risk"
    else:
        applied, source = None, "general_preparedness"

    crops = [crop] if crop else (_user_crops(user, catalog) or sorted(catalog))
    matched: dict[str, dict] = {}
    for crop_id in crops:
        hits = (rescue_plans.match(plans, applied, crop_id) if applied
                else [p for p in plans if crop_id in p["crop_ids"]])
        for plan in hits:
            matched[plan["plan_id"]] = plan
    ordered = sorted(matched.values(), key=lambda p: (p["hazard"] != applied, p["plan_id"]))

    return JSONResponse(status_code=200, content=ok({
        "ds_id": ds_id,
        "lang": lang,
        "risk": {**assessment.as_fields(), "risk_basis": risk.RISK_BASIS,
                 "assessed_at": assessment.assessed_at},
        "actual_risk_available": assessment.known,
        "simulated_risk": simulated.as_dict() if simulated is not None else None,
        "is_simulated": source == "simulation",
        "hazard_applied": applied,
        "hazard_source": source,
        "crops": crops,
        "plans": [_plan_view(p, lang) for p in ordered],
        "risk_alert": _risk_alert(assessment, crops, lang),
        "guidance": {
            "label": "illustrative_prototype_guidance",
            "notice": NOTICE[lang],
            "approval": "technical_lead_prototype_approval",
            "expert_certified": False,
            "dataset": meta["dataset"],
            "dataset_version": meta["version"],
            "dataset_review_status": meta["review_status"],
        },
    }))
