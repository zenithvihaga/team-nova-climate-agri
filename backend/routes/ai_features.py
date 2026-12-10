"""POST /api/plant-doctor, /api/crop-plan (multipart) and /api/crop-explorer (Farmer JWT).

AI output, images and user text are untrusted. AI never sets spray decisions,
costs, risk or impact: those come from deterministic code (M1 Rain Guard and
crops.json cost lookup, backend weather aggregation).
"""

import json
import logging
import math
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator
from starlette.concurrency import run_in_threadpool

from .. import ai_adapter, rain_guard
from ..catalog import valid_crops
from ..config import settings
from ..deps import require_farmer
from ..envelope import error, ok
from ..ratelimit import ai_user_limiter
from ..uploads import UploadRejected, read_image

logger = logging.getLogger(__name__)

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

# Deterministic guidance used INSTEAD OF the AI treatment steps whenever spraying
# is not cleared (QA-007 P0-B). A probe found spray_now correctly forced to false
# while the AI's own step list still read "Spray now despite the rain".
#
# The AI step list is suppressed structurally rather than filtered for words like
# "spray": the same advice can be written in Sinhala or Tamil, by paraphrase, or
# for an agrochemical named in the step, so keyword screening cannot be relied on.
# These three strings only restate the approved Rain Guard policy and the existing
# escalation path; they prescribe no treatment.
_RAIN_GUARD_HOLD_STEPS = {
    "si": [
        "වැසි අවදානම ඉක්මවන තුරු කිසිදු ඉසීමක් හෝ කෘෂි රසායන යෙදීමක් නොකරන්න.",
        "ඉසීම සඳහා ආරක්ෂිත කාල window එක සඳහා කාලගුණ පිටුව නැවත පරීක්ෂා කරන්න.",
        "ප්‍රතිකාර අවශ්‍ය නම් ඔබේ කෘෂිකර්ම උපදේශකගෙන් උපදෙස් ලබා ගන්න.",
    ],
    "ta": [
        "மழை அபாயம் நீங்கும் வரை தெளிப்பு அல்லது வேளாண் இரசாயனப் பயன்பாட்டை நிறுத்தி வைக்கவும்.",
        "பாதுகாப்பான தெளிப்பு நேரத்திற்கு வானிலைப் பக்கத்தை மீண்டும் பார்க்கவும்.",
        "சிகிச்சை தேவைப்பட்டால் உங்கள் விவசாய ஆலோசகரிடம் வழிகாட்டல் பெறவும்.",
    ],
    "en": [
        "Hold all spraying and agrochemical application until the rain risk clears.",
        "Check the weather page again for the next safe spray window.",
        "If treatment is needed, ask your Agriculture Instructor for guidance.",
    ],
}
_HOLD_REASON = {
    "rain_guard_active": "rain_guard_active_ai_steps_suppressed",
    "weather_unknown": "weather_unavailable_ai_steps_suppressed",
}

# Deterministic rain warning used instead of the AI's own `rain_warning` while the
# guard is active (DEV-008 checkpoint). `rain_warning` is a user-visible advisory
# about weather and spraying, so a free-text AI value such as "no rain expected,
# spray now" would contradict the guard in the very field a farmer reads for that
# decision -- the same class of defect as the treatment steps, in another field.
_RAIN_GUARD_WARNING = {
    "si": "ඉදිරි පැය 48 තුළ වැසි අපේක්ෂිත බැවින් ඉසීම ආරක්ෂිත නොවේ.",
    "ta": "அடுத்த 48 மணி நேரத்தில் மழை எதிர்பார்க்கப்படுவதால் தெளிப்பு பாதுகாப்பானது அல்ல.",
    "en": "Rain is forecast within 48 hours, so spraying is not safe.",
}


def _clean(text: object) -> str:
    s = _CONTROL_RE.sub("", str(text or "")).strip()
    return s[:MAX_TEXT]


# AI output is untrusted. Two rules, both from QA-007 P0-B:
#
# 1. Safety-critical fields are validated STRICTLY, never coerced. The previous
#    code used float()/bool() with a default, so the string "false" became
#    boolean True and an invalid confidence silently became 0.0 inside a 200
#    response -- malformed data made to look authoritative.
# 2. A malformed field must still never raise out of response construction; an
#    invalid value fails the request closed (503) instead of surfacing a 500.

class _MalformedAIOutput(Exception):
    """A required AI field is missing or has the wrong type/range."""


def _strict_bool(value: object, field: str) -> bool:
    """Accept a real JSON boolean only. "false", 0 and None are all rejected."""
    if isinstance(value, bool):
        return value
    raise _MalformedAIOutput(f"{field} must be a boolean, got {type(value).__name__}")


def _strict_number(value: object, field: str, low: float, high: float) -> float:
    """Accept a finite in-range number only. Booleans are not numbers here."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise _MalformedAIOutput(f"{field} must be a number, got {type(value).__name__}")
    num = float(value)
    if not math.isfinite(num):
        raise _MalformedAIOutput(f"{field} is not finite")
    if not low <= num <= high:
        raise _MalformedAIOutput(f"{field}={num} is outside [{low}, {high}]")
    return num


def _strict_text(value: object, field: str) -> str:
    if not isinstance(value, str):
        raise _MalformedAIOutput(f"{field} must be a string, got {type(value).__name__}")
    return _clean(value)


def _as_list(value: object) -> list:
    return value if isinstance(value, list) else []


def _bad_request(message: str) -> JSONResponse:
    return JSONResponse(status_code=400, content=error("BAD_REQUEST", message))


def _validation(message: str) -> JSONResponse:
    return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", message))


def _ai_unavailable() -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content=error("SERVICE_UNAVAILABLE", "AI service unavailable; please try again later"),
    )


def _ai_farmer(user: dict = Depends(require_farmer)) -> dict:
    """A farmer within the per-account AI request limit."""
    if ai_user_limiter.hit(str(user["user_id"])):
        raise HTTPException(429, detail={"code": "RATE_LIMITED",
                                         "message": "Too many AI requests. Please wait and try again."})
    return user


# ---------------------------------------------------------------------------
# POST /api/plant-doctor
# ---------------------------------------------------------------------------

@router.post("/api/plant-doctor")
async def plant_doctor(
    image: UploadFile = File(..., description="Leaf photo (JPEG/PNG/WEBP, max MAX_UPLOAD_BYTES)"),
    crop: str = Form(..., description="crop_id, e.g. paddy, chilli, tomato, carrot, potato"),
    lang: Literal["si", "ta", "en"] = Form("si"),
    user: dict = Depends(_ai_farmer),
) -> JSONResponse:
    crop = crop.strip().lower()
    if not _CROP_RE.match(crop):
        return _validation("crop must be a lowercase snake_case crop_id")
    # Always enforced: the catalog falls back to the approved snapshot, so an
    # unsupported identifier that passes format validation (e.g. "mango") is a
    # deterministic 422 and never reaches nova_ai.
    valid_ids, catalog_source = valid_crops()
    if crop not in valid_ids:
        return _validation(f"unsupported crop identifier: {crop!r}")
    try:
        image_bytes, _mime = await read_image(image)
    except UploadRejected as exc:
        return _bad_request(str(exc))

    # Deterministic Rain Guard inputs from the farmer's own DS forecast.
    # The evaluation is blocking (up to ~16.5 s); run in threadpool to free the
    # event loop. Shared with GET /api/todos so one comparison governs both.
    guard = await run_in_threadpool(rain_guard.evaluate, user["ds_id"])
    weather_known = guard.weather_known
    rain_prob_48h, rain_mm_48h = guard.rain_prob_48h_pct, guard.rain_48h_mm
    # Fail closed: no usable forecast is treated as an active guard.
    guard_active = guard.active_or_unknown
    try:
        # Without a usable forecast, pass guard-tripping inputs so spray_now is always False.
        # ai_adapter.diagnose is blocking (up to 29 s); run in threadpool.
        result = await run_in_threadpool(
            ai_adapter.diagnose,
            image_bytes,
            crop,
            rain_prob_48h if weather_known else 100,
            rain_mm_48h if weather_known else 0.0,
            lang,
        )
    except ai_adapter.AIUnavailableError:
        return _ai_unavailable()
    except Exception:  # noqa: BLE001
        logger.warning("Unexpected AI error in plant_doctor", exc_info=True)
        return _ai_unavailable()

    if not isinstance(result, dict):
        logger.warning("AI returned %s, expected dict", type(result).__name__)
        return _ai_unavailable()

    # Strict validation of every safety-critical field BEFORE a 200 is possible.
    # A malformed boolean or an out-of-range confidence makes the whole response
    # untrustworthy, so the request fails closed instead of being patched up.
    try:
        ai_spray_now = _strict_bool(result.get("spray_now"), "spray_now")
        confidence = _strict_number(result.get("confidence"), "confidence", 0.0, 1.0)
        disease_id = _strict_text(result.get("disease_id"), "disease_id")
        disease_name = _strict_text(result.get("name"), "name")
        is_fallback = _strict_bool(result.get("is_fallback"), "is_fallback")
        raw_steps = result.get("treatment_steps")
        if not isinstance(raw_steps, list):
            raise _MalformedAIOutput("treatment_steps must be a list")
        ai_steps = [_strict_text(s, "treatment_steps[]") for s in raw_steps[:MAX_STEPS]]
        ai_steps = [s for s in ai_steps if s]
        raw_warning = result.get("rain_warning")
        ai_rain_warning = (
            "" if raw_warning is None else _strict_text(raw_warning, "rain_warning")
        )
    except _MalformedAIOutput as exc:
        logger.warning("Rejected malformed AI diagnosis output: %s", exc)
        return _ai_unavailable()

    if disease_id == "unknown":
        diagnosis_status = "unknown"
    elif confidence < LOW_CONFIDENCE:
        diagnosis_status = "uncertain"
    else:
        diagnosis_status = "likely"

    # The backend Rain Guard is authoritative over the AI recommendation: spraying
    # is cleared only when weather evidence is sufficient AND the deterministic
    # guard is inactive. A contradictory AI spray_now can never clear the guard.
    spray_now = ai_spray_now and weather_known and not guard_active
    # Suppression is tied to the GUARD, not to the spray decision. When the guard
    # is inactive and the AI simply declines to spray, its steps are not
    # contradicting anything and may well be useful non-spray advice (removing
    # infected leaves, improving drainage), so they are forwarded.
    #
    # EVERY user-visible advisory field is covered, not only treatment_steps: a
    # free-text rain_warning is read by the farmer for exactly this decision, so
    # it is replaced deterministically on the same condition.
    guard_blocks_spraying = not weather_known or guard_active
    if guard_blocks_spraying:
        treatment_steps = list(_RAIN_GUARD_HOLD_STEPS[lang])
        steps_source = "deterministic_rain_guard_hold"
        if not weather_known:
            hold_reason = _HOLD_REASON["weather_unknown"]
            rain_warning = _NO_WEATHER_WARNING[lang]
        else:
            hold_reason = _HOLD_REASON["rain_guard_active"]
            rain_warning = _RAIN_GUARD_WARNING[lang]
        advisory_source = "deterministic_rain_guard_hold"
    else:
        treatment_steps, steps_source, hold_reason = ai_steps, "nova_ai", None
        # Guard inactive and weather known: spraying is already cleared, so the
        # AI's wording cannot clear anything the backend has not already allowed.
        rain_warning = ai_rain_warning
        advisory_source = "nova_ai"

    data = {
        "disease_id": disease_id,
        "name": disease_name,
        "confidence": round(confidence, 2),
        "diagnosis_status": diagnosis_status,
        "confirmed": False,
        "spray_now": spray_now,
        "rain_warning": rain_warning,
        "rain_warning_source": advisory_source,
        "treatment_steps": treatment_steps,
        "treatment_steps_source": steps_source,
        "ai_treatment_steps_suppressed": steps_source != "nova_ai",
        "treatment_hold_reason": hold_reason,
        "ai_spray_now": ai_spray_now,
        "advisory": _DISCLAIMER[lang],
        "is_fallback": is_fallback,
        "crop": crop,
        "lang": lang,
        "rain_guard": guard.as_dict(active=guard_active),
        "crop_catalog_source": catalog_source,
        "ai_mode": settings.ai_mode,
    }
    return JSONResponse(status_code=200, content=ok(data))


# ---------------------------------------------------------------------------
# POST /api/crop-explorer
# ---------------------------------------------------------------------------

MAX_CROP_NAME = 100  # same limit as nova_ai
MAX_GUIDE = 8000
MAX_SOURCES = 20
MAX_SOURCE = 2048
# nova_ai strips these before using a name; a name made only of them is empty.
_CROP_NAME_STRIP_RE = re.compile(r"[\x00-\x1f\x7f-\x9f<>]")

_VERIFIED_NOTE = {
    "si": "Team Nova තහවුරු කළ බෝග දත්ත මත පදනම් වේ. තීරණයක් ගැනීමට පෙර ඔබේ කෘෂිකර්ම උපදේශකගෙන් විමසන්න.",
    "ta": "Team Nova சரிபார்த்த பயிர்த் தரவை அடிப்படையாகக் கொண்டது. முடிவெடுக்கும் முன் உங்கள் விவசாய ஆலோசகரிடம் கேளுங்கள்.",
    "en": "Based on Team Nova's verified crop data. Check with your Agriculture Instructor before acting.",
}
_UNVERIFIED_NOTE = {
    "si": "මෙය තහවුරු නොකළ තොරතුරකි. භාවිතයට පෙර ඔබේ කෘෂිකර්ම උපදේශකගෙන් තහවුරු කරගන්න.",
    "ta": "இது சரிபார்க்கப்படாத தகவல். பயன்படுத்தும் முன் உங்கள் விவசாய ஆலோசகரிடம் உறுதிப்படுத்தவும்.",
    "en": "Unverified information. Confirm with your Agriculture Instructor before using it.",
}


class CropExplorerRequest(BaseModel):
    """`crop_name` is canonical; `query` is accepted as an alias for it."""

    crop_name: str | None = Field(default=None, max_length=200, examples=["Tomato"])
    query: str | None = Field(default=None, max_length=200, description="Alias of crop_name")
    lang: Literal["si", "ta", "en"] = "si"

    @model_validator(mode="after")
    def resolve_name(self) -> "CropExplorerRequest":
        given = [v.strip() for v in (self.crop_name, self.query) if v is not None]
        if len(set(given)) > 1:
            raise ValueError("crop_name and query disagree")
        name = " ".join(_CROP_NAME_STRIP_RE.sub(" ", given[0] if given else "").split())
        if not name:
            raise ValueError("crop_name must not be empty")
        if len(name) > MAX_CROP_NAME:
            raise ValueError(f"crop_name must be at most {MAX_CROP_NAME} characters")
        self.crop_name = name
        return self


def _validated_guide(result: object) -> dict:
    """Strictly validate a CropExplorerOut; nothing is invented or repaired."""
    if not isinstance(result, dict):
        raise _MalformedAIOutput("result is not an object")
    verified = _strict_bool(result.get("verified"), "verified")
    is_fallback = _strict_bool(result.get("is_fallback"), "is_fallback")
    if verified and is_fallback:
        raise _MalformedAIOutput("a fallback result cannot claim verification")
    crop, guide = result.get("crop"), result.get("guide")
    if not isinstance(crop, str) or not isinstance(guide, str):
        raise _MalformedAIOutput("crop and guide must be strings")
    crop, guide = _clean(crop), _CONTROL_RE.sub("", guide).strip()[:MAX_GUIDE]
    if not crop or not guide:
        raise _MalformedAIOutput("crop and guide must not be blank")
    sources = result.get("sources")
    if not isinstance(sources, list) or not all(isinstance(s, str) for s in sources):
        raise _MalformedAIOutput("sources must be a list of strings")
    # A source that is too long is dropped, never truncated into a different URL.
    sources = [s.strip() for s in sources if 0 < len(s.strip()) <= MAX_SOURCE][:MAX_SOURCES]
    return {"crop": crop, "verified": verified, "guide": guide,
            "sources": sources, "is_fallback": is_fallback}


@router.post("/api/crop-explore", include_in_schema=False)  # path used by the current frontend
@router.post("/api/crop-explorer")
def crop_explorer(body: CropExplorerRequest, user: dict = Depends(_ai_farmer)) -> JSONResponse:
    """Crop guide: verified from the team dataset, otherwise unverified with sources."""
    try:
        result = _validated_guide(
            ai_adapter.explore_crop(body.crop_name, user["ds_id"], body.lang)
        )
    except ai_adapter.AIInputError:
        return _validation("crop_name was rejected by the crop explorer")
    except ai_adapter.AIUnavailableError:
        return _ai_unavailable()
    except _MalformedAIOutput as exc:
        logger.warning("Rejected malformed crop explorer output: %s", exc)
        return _ai_unavailable()
    except Exception:  # noqa: BLE001
        logger.warning("Unexpected AI error in crop_explorer", exc_info=True)
        return _ai_unavailable()

    if result["verified"]:
        basis, note = "team_dataset", _VERIFIED_NOTE
    elif result["is_fallback"]:
        basis, note = "no_information_available", _UNVERIFIED_NOTE
    else:
        basis, note = "unverified_web_guide", _UNVERIFIED_NOTE
    return JSONResponse(
        status_code=200,
        content=ok({
            **result,
            "crop_name": result["crop"],
            "verification_basis": basis,
            "advisory": note[body.lang],
            "lang": body.lang,
            "ds_id": user["ds_id"],
            "ai_mode": settings.ai_mode,
        }),
    )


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
    user: dict = Depends(_ai_farmer),
) -> JSONResponse:
    try:
        image_bytes, _mime = await read_image(image)
    except UploadRejected as exc:
        return _bad_request(str(exc))

    # ai_adapter.plan_from_soil is blocking (up to 29 s); run in threadpool.
    # All nova_ai exceptions (including ValueError for unsupported inputs) are wrapped
    # as AIUnavailableError inside _run; the route never echoes internal messages.
    try:
        plan = await run_in_threadpool(
            ai_adapter.plan_from_soil, image_bytes, budget_rs, user["ds_id"], acres, lang
        )
    except ai_adapter.AIUnavailableError:
        return _ai_unavailable()
    except Exception:  # noqa: BLE001
        logger.warning("Unexpected AI error in crop_plan", exc_info=True)
        return _ai_unavailable()

    if not isinstance(plan, dict):
        logger.warning("AI returned %s, expected dict", type(plan).__name__)
        return _ai_unavailable()

    # Malformed options are DROPPED, never clamped to zero: a "0% suitable,
    # Rs. 0" row reads as a real recommendation (QA-007 P0-B).
    raw_options = _as_list(plan.get("top_crops"))[:5]
    top_crops = []
    for option in raw_options:
        if not isinstance(option, dict):
            continue
        try:
            crop_id = _strict_text(option.get("crop_id"), "crop_id")
            suitability = _strict_number(option.get("suitability_pct"), "suitability_pct", 0, 100)
            est = _strict_number(option.get("est_cost_rs"), "est_cost_rs", 0, 1e12)
            reason = _strict_text(option.get("reason"), "reason")
        except _MalformedAIOutput as exc:
            logger.warning("Dropped malformed crop option: %s", exc)
            continue
        if not crop_id:
            continue
        top_crops.append({
            "crop_id": crop_id,
            "suitability_pct": int(round(suitability)),
            "est_cost_rs": round(est, 2),
            "within_budget": est <= budget_rs,
            "reason": reason,
        })
    if raw_options and not top_crops:
        # Every option was unusable: there is nothing honest to return.
        logger.warning("All %d crop options were malformed", len(raw_options))
        return _ai_unavailable()

    raw_cost_plan = plan.get("cost_plan")
    cost_plan: dict[str, float] = {}
    cost_plan_complete = True
    if isinstance(raw_cost_plan, dict):
        for key, value in raw_cost_plan.items():
            try:
                cost_plan[str(key)] = round(
                    _strict_number(value, f"cost_plan.{key}", 0, 1e12), 2
                )
            except _MalformedAIOutput as exc:
                logger.warning("Dropped malformed cost line: %s", exc)
                cost_plan_complete = False
    elif raw_cost_plan is not None:
        cost_plan_complete = False

    data = {
        "ds_id": user["ds_id"],
        "soil_type": _clean(plan.get("soil_type")),
        "soil_type_basis": "ai_visual_estimate_not_lab_test",
        "top_crops": top_crops,
        "cost_plan": cost_plan,
        "cost_plan_complete": cost_plan_complete,
        "cost_plan_crop_id": top_crops[0]["crop_id"] if top_crops else None,
        "cost_source": _crop_cost_source(),
        "budget_rs": budget_rs,
        "acres": acres,
        # Identity test, not truthiness: the string "false" must not report a
        # fallback result as a live one.
        "is_fallback": plan.get("is_fallback") is True,
        "lang": lang,
        "ai_mode": settings.ai_mode,
    }
    return JSONResponse(status_code=200, content=ok(data))
