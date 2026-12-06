"""POST /api/plant-doctor and POST /api/crop-plan (Farmer JWT, multipart upload).

AI output, images and user text are untrusted. AI never sets spray decisions,
costs, risk or impact: those come from deterministic code (M1 Rain Guard and
crops.json cost lookup, backend weather aggregation).
"""

import json
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import JSONResponse

from .. import ai_adapter
from ..config import settings
from ..deps import require_farmer
from ..envelope import error, ok
from ..uploads import UploadRejected, read_image
from ..weather_service import WeatherUnavailableError, get_forecast, rain_totals

router = APIRouter(tags=["ai"])

_CROP_RE = re.compile(r"^[a-z][a-z_]{1,31}$")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
MAX_TEXT = 400
MAX_STEPS = 8
LOW_CONFIDENCE = 0.5

_DISCLAIMER = {
    "si": "මෙය AI ආධාරක උපදෙසකි; තහවුරු කළ රෝග විනිශ්චයක් නොවේ. ඔබේ කෘෂිකර්ම උපදේශකගෙන් තහවුරු කරගන්න.",
    "ta": "இது AI உதவி வழிகாட்டல் மட்டுமே; உறுதிப்படுத்தப்பட்ட நோயறிதல் அல்ல. உங்கள் விவசாய ஆலோசகரிடம் உறுதிப்படுத்தவும்.",
    "en": "AI-assisted guidance only; not a confirmed diagnosis. Confirm with your Agriculture Instructor.",
}
_NO_WEATHER_WARNING = {
    "si": "කාලගුණ දත්ත නොමැත; අනාවැකියක් ලැබෙන තුරු ඉසීමෙන් වළකින්න.",
    "ta": "வானிலை தரவு இல்லை; முன்னறிவிப்பு கிடைக்கும் வரை தெளிக்க வேண்டாம்.",
    "en": "Weather data unavailable; do not spray until a forecast is available.",
}


def _clean(text: object) -> str:
    s = _CONTROL_RE.sub("", str(text or "")).strip()
    return s[:MAX_TEXT]


def _bad_request(message: str) -> JSONResponse:
    return JSONResponse(status_code=400, content=error("BAD_REQUEST", message))


def _validation(message: str) -> JSONResponse:
    return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", message))


def _ai_unavailable() -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content=error("SERVICE_UNAVAILABLE", "AI service unavailable; please try again later"),
    )


# ---------------------------------------------------------------------------
# POST /api/plant-doctor
# ---------------------------------------------------------------------------

@router.post("/api/plant-doctor")
async def plant_doctor(
    image: UploadFile = File(..., description="Leaf photo (JPEG/PNG/WEBP, max MAX_UPLOAD_BYTES)"),
    crop: str = Form(..., description="crop_id, e.g. paddy, chilli, tomato, carrot, potato"),
    lang: Literal["si", "ta", "en"] = Form("si"),
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    crop = crop.strip().lower()
    if not _CROP_RE.match(crop):
        return _validation("crop must be a lowercase snake_case crop_id")
    try:
        image_bytes, _mime = await read_image(image)
    except UploadRejected as exc:
        return _bad_request(str(exc))

    # Deterministic Rain Guard inputs from the farmer's own DS forecast.
    weather_source = "unavailable"
    rain_prob_48h, rain_mm_48h = None, None
    try:
        forecast, weather_source, _age = get_forecast(user["ds_id"])
        totals = rain_totals(forecast.get("hourly_72h", []), 48)
        if totals["hours"] >= 48 and totals["max_rain_prob_pct"] is not None and totals["missing_values"] == 0:
            rain_prob_48h = int(round(totals["max_rain_prob_pct"]))
            rain_mm_48h = float(totals["rain_mm"])
        else:
            weather_source = "incomplete"
    except WeatherUnavailableError:
        weather_source = "unavailable"

    weather_known = rain_prob_48h is not None
    try:
        # Without a usable forecast, pass guard-tripping inputs so spray_now is always False.
        result = ai_adapter.diagnose(
            image_bytes,
            crop,
            rain_prob_48h if weather_known else 100,
            rain_mm_48h if weather_known else 0.0,
            lang,
        )
    except ai_adapter.AIUnavailableError:
        return _ai_unavailable()

    thresholds = ai_adapter.rain_guard_thresholds()
    if weather_known and thresholds:
        guard_active = (
            rain_prob_48h >= thresholds["rain_prob_pct_gte"] or rain_mm_48h >= thresholds["rain_mm_48h_gte"]
        )
    else:
        guard_active = True

    confidence = float(result.get("confidence", 0.0))
    disease_id = _clean(result.get("disease_id"))
    if disease_id == "unknown":
        diagnosis_status = "unknown"
    elif confidence < LOW_CONFIDENCE:
        diagnosis_status = "uncertain"
    else:
        diagnosis_status = "likely"

    rain_warning = _clean(result.get("rain_warning"))
    if not weather_known:
        rain_warning = _NO_WEATHER_WARNING[lang]

    data = {
        "disease_id": disease_id,
        "name": _clean(result.get("name")),
        "confidence": round(confidence, 2),
        "diagnosis_status": diagnosis_status,
        "confirmed": False,
        "spray_now": bool(result.get("spray_now")) and weather_known,
        "rain_warning": rain_warning,
        "treatment_steps": [_clean(s) for s in result.get("treatment_steps", [])[:MAX_STEPS] if _clean(s)],
        "advisory": _DISCLAIMER[lang],
        "is_fallback": bool(result.get("is_fallback")),
        "crop": crop,
        "lang": lang,
        "rain_guard": {
            "active": guard_active,
            "rain_prob_48h_pct": rain_prob_48h,
            "rain_48h_mm": rain_mm_48h,
            "weather_source": weather_source,
            "thresholds": thresholds or None,
        },
        "ai_mode": settings.ai_mode,
    }
    return JSONResponse(status_code=200, content=ok(data))


# ---------------------------------------------------------------------------
# POST /api/crop-plan
# ---------------------------------------------------------------------------

def _crop_cost_source() -> dict:
    path = Path(settings.nova_data_dir) / "crops.json"
    try:
        meta = json.loads(path.read_text(encoding="utf-8")).get("meta", {})
        return {
            "dataset": "data/crops.json",
            "version": meta.get("version"),
            "basis": "assumption",
            "note": meta.get("cost_note"),
        }
    except Exception:  # noqa: BLE001
        return {"dataset": "nova_ai built-in catalog (mirrors data/crops.json v1.1)", "version": None,
                "basis": "assumption", "note": None}


@router.post("/api/crop-plan")
async def crop_plan(
    image: UploadFile = File(..., description="Soil photo (JPEG/PNG/WEBP, max MAX_UPLOAD_BYTES)"),
    budget_rs: float = Form(..., gt=0, le=100_000_000, description="Farmer budget in LKR"),
    acres: float = Form(..., gt=0, le=1000, description="Plot size in acres"),
    lang: Literal["si", "ta", "en"] = Form("si"),
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    try:
        image_bytes, _mime = await read_image(image)
    except UploadRejected as exc:
        return _bad_request(str(exc))

    try:
        plan = ai_adapter.plan_from_soil(image_bytes, budget_rs, user["ds_id"], acres, lang)
    except ValueError as exc:
        return _validation(str(exc))
    except ai_adapter.AIUnavailableError:
        return _ai_unavailable()

    top_crops = []
    for option in plan.get("top_crops", [])[:5]:
        est = float(option.get("est_cost_rs", 0.0))
        top_crops.append({
            "crop_id": _clean(option.get("crop_id")),
            "suitability_pct": int(option.get("suitability_pct", 0)),
            "est_cost_rs": round(est, 2),
            "within_budget": est <= budget_rs,
            "reason": _clean(option.get("reason")),
        })

    data = {
        "ds_id": user["ds_id"],
        "soil_type": _clean(plan.get("soil_type")),
        "soil_type_basis": "ai_visual_estimate_not_lab_test",
        "top_crops": top_crops,
        "cost_plan": {k: round(float(v), 2) for k, v in (plan.get("cost_plan") or {}).items()},
        "cost_plan_crop_id": top_crops[0]["crop_id"] if top_crops else None,
        "cost_source": _crop_cost_source(),
        "budget_rs": budget_rs,
        "acres": acres,
        "is_fallback": bool(plan.get("is_fallback")),
        "lang": lang,
        "ai_mode": settings.ai_mode,
    }
    return JSONResponse(status_code=200, content=ok(data))
