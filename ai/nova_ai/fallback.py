"""Deterministic cache keys, disk cache, and offline generic fallbacks."""

from __future__ import annotations

import functools
import hashlib
import inspect
import json
import re
import typing
from pathlib import Path
from typing import Any, Callable, TypeVar

from pydantic import BaseModel

from .schemas import CropOption, LanguageCode

T = TypeVar("T", bound=BaseModel)

_CACHE_DIR = Path(__file__).resolve().parent / "cache"
_SAFE_SEGMENT_RE = re.compile(r"[^a-zA-Z0-9_-]+")


def _sanitize_for_hash(value: Any) -> Any:
    """Recursively normalize payloads so bytes become SHA-256 hex digests."""
    if isinstance(value, (bytes, bytearray, memoryview)):
        raw = bytes(value)
        return hashlib.sha256(raw).hexdigest()
    if isinstance(value, BaseModel):
        return _sanitize_for_hash(value.model_dump(mode="python"))
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _sanitize_for_hash(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize_for_hash(item) for item in value]
    if isinstance(value, set):
        return sorted((_sanitize_for_hash(item) for item in value), key=str)
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def cache_key(feature: str, payload: Any) -> str:
    """Compute a deterministic SHA-256 hex key over canonical JSON."""
    normalized = {
        "feature": str(feature),
        "payload": _sanitize_for_hash(payload),
    }
    canonical = json.dumps(
        normalized,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _cache_file(feature: str, key: str) -> Path:
    """Return safe path to cached JSON file inside ai/nova_ai/cache/."""
    safe_feature = _SAFE_SEGMENT_RE.sub("_", feature).strip("_") or "default"
    safe_key = _SAFE_SEGMENT_RE.sub("_", key).strip("_") or "empty"
    return _CACHE_DIR / safe_feature / f"{safe_key}.json"


def load_cached(feature: str, key: str, schema: type[T]) -> T | None:
    """Load and validate a cached Pydantic model, returning None on miss/error."""
    path = _cache_file(feature, key)
    if not path.is_file():
        return None
    try:
        raw_text = path.read_text(encoding="utf-8")
        return schema.model_validate_json(raw_text)
    except Exception:
        return None


def save_cached(feature: str, key: str, model_obj: BaseModel) -> Path:
    """Persist a validated Pydantic model to the local cache directory."""
    path = _cache_file(feature, key)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(model_obj.model_dump_json(indent=2), encoding="utf-8")
    return path


_RISK_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "headline": "කාලගුණ අවදානම් දැනුම්දීම: අවදානම {risk_pct}% (පැය {eta_hours} කින්)",
        "action_steps": [
            "වගා බිම්වල ජල බැසයාමේ කාණු වහාම පිරිසිදු කරන්න.",
            "අස්වැන්න සහ පොහොර ආරක්ෂිත උස් ස්ථානයක තබන්න.",
            "ප්‍රාදේශීය කෘෂිකර්ම නිලධාරි උපදෙස් අනුගමනය කරන්න.",
        ],
        "sms_text": "NOVA අනතුරු ඇඟවීම: අවදානම {risk_pct}%, පැය {eta_hours} කින්. කාණු පිරිසිදු කර වගාව ආරක්ෂා කරන්න.",
        "lang": "si",
        "is_fallback": True,
    },
    "ta": {
        "headline": "வானிலை அபாய அறிவிப்பு: ஆபத்து {risk_pct}% ({eta_hours} மணி நேரத்தில்)",
        "action_steps": [
            "வயல் வடிகால் கால்வாய்களை உடனடியாக சுத்தம் செய்யவும்.",
            "அறுவடை மற்றும் உரங்களை பாதுகாப்பான உயரமான இடத்தில் வைக்கவும்.",
            "உள்ளூர் விவசாய அதிகாரியின் வழிகாட்டுதல்களைப் பின்பற்றவும்.",
        ],
        "sms_text": "NOVA எச்சரிக்கை: ஆபத்து {risk_pct}%, {eta_hours} மணியில். வடிகால்களை சுத்தம் செய்யவும்.",
        "lang": "ta",
        "is_fallback": True,
    },
    "en": {
        "headline": "Weather Risk Advisory: {risk_pct}% risk in {eta_hours} hours",
        "action_steps": [
            "Clear field drainage channels and outlets immediately.",
            "Move harvested produce and inputs to dry elevated storage.",
            "Follow local agriculture officer updates for your division.",
        ],
        "sms_text": "NOVA Alert: {risk_pct}% risk in {eta_hours}h. Clear drains and protect stored crops.",
        "lang": "en",
        "is_fallback": True,
    },
}

_PLANT_DOCTOR_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "disease_id": "unknown",
        "name": "පත්‍ර ලප / ආතති රෝග ලක්ෂණ",
        "confidence": 0.45,
        "spray_now": False,
        "rain_warning": "වැසි අවදානම සලකා දැනට ඉසීම නවත්වා වියළි කාලගුණයක් එනතුරු රැඳී සිටින්න.",
        "treatment_steps": [
            "ආසාදිත පත්‍ර ප්‍රවේශමෙන් ඉවත් කර බිමෙන් බැහැර කරන්න.",
            "වගා බිමේ වැඩිපුර රැඳී ඇති ජලය බැස යාමට සලස්වන්න.",
            "ස්ථිර හඳුනාගැනීම සඳහා ඔබගේ කෘෂිකර්ම නිලධාරිගෙන් උපදෙස් ලබාගන්න (consult your agriculture officer).",
        ],
        "is_fallback": True,
    },
    "ta": {
        "disease_id": "unknown",
        "name": "இலைப் புள்ளி / பயிர் அழுத்த அறிகுறி",
        "confidence": 0.45,
        "spray_now": False,
        "rain_warning": "மழை வாய்ப்பு உள்ளதால் தற்போது தெளிப்பதைத் தவிர்த்து வறண்ட நேரத்திற்காக காத்திருக்கவும்.",
        "treatment_steps": [
            "பாதிக்கப்பட்ட இலைகளை கவனமாக அகற்றி வயலுக்கு வெளியே அப்புறப்படுத்தவும்.",
            "வயலில் தேங்கியுள்ள அதிகப்படியான நீரை வடிக்கவும்.",
            "துல்லியமான ஆலோசனைக்கு உங்கள் விவசாய அதிகாரியை அணுகவும் (consult your agriculture officer).",
        ],
        "is_fallback": True,
    },
    "en": {
        "disease_id": "unknown",
        "name": "General Leaf Stress / Spot",
        "confidence": 0.45,
        "spray_now": False,
        "rain_warning": "Hold field applications until dry weather persists.",
        "treatment_steps": [
            "Remove severely affected leaves and dispose of them away from the field.",
            "Improve drainage and airflow around crop rows.",
            "Please consult your agriculture officer for field confirmation.",
        ],
        "is_fallback": True,
    },
}

_SOIL_VISION_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "soil_type": "loamy_alluvial",
        "top_crops": [
            CropOption(
                crop_id="paddy",
                suitability_pct=50,
                est_cost_rs=110000.0,
                reason="දේශීය කාලගුණ තත්ත්වයන්ට ඔරොත්තු දෙන කෙටි කාලීන ප්‍රභේදයකි.",
            ).model_dump(),
            CropOption(
                crop_id="chilli",
                suitability_pct=50,
                est_cost_rs=225000.0,
                reason="මධ්‍යම ජල අවශ්‍යතාවක් ඇත; ජලය හොඳින් බැස යන පසට ගැළපේ.",
            ).model_dump(),
        ],
        "cost_plan": {
            "seed_rs": 12000.0,
            "fertilizer_rs": 28000.0,
            "labor_rs": 48000.0,
            "other_rs": 22000.0,
            "total_rs": 110000.0,
        },
        "is_fallback": True,
    },
    "ta": {
        "soil_type": "loamy_alluvial",
        "top_crops": [
            CropOption(
                crop_id="paddy",
                suitability_pct=50,
                est_cost_rs=110000.0,
                reason="உள்ளூர் வானிலைக்கு ஏற்ற குறுகிய கால பயிர் வகை.",
            ).model_dump(),
            CropOption(
                crop_id="chilli",
                suitability_pct=50,
                est_cost_rs=225000.0,
                reason="மிதமான நீர் தேவை; நல்ல வடிகால் உள்ள மண்ணுக்கு ஏற்றது.",
            ).model_dump(),
        ],
        "cost_plan": {
            "seed_rs": 12000.0,
            "fertilizer_rs": 28000.0,
            "labor_rs": 48000.0,
            "other_rs": 22000.0,
            "total_rs": 110000.0,
        },
        "is_fallback": True,
    },
    "en": {
        "soil_type": "loamy_alluvial",
        "top_crops": [
            CropOption(
                crop_id="paddy",
                suitability_pct=50,
                est_cost_rs=110000.0,
                reason="Resilient short-duration crop suited for Sri Lankan loam soils.",
            ).model_dump(),
            CropOption(
                crop_id="chilli",
                suitability_pct=50,
                est_cost_rs=225000.0,
                reason="Medium water need; suits well-drained soils.",
            ).model_dump(),
        ],
        "cost_plan": {
            "seed_rs": 12000.0,
            "fertilizer_rs": 28000.0,
            "labor_rs": 48000.0,
            "other_rs": 22000.0,
            "total_rs": 110000.0,
        },
        "is_fallback": True,
    },
}

_CROP_EXPLORER_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "crop": "rice",
        "verified": False,
        "guide": "ජල බැසයාම නිසි පරිදි පවත්වා ගනිමින් නිර්දේශිත බීජ සහ කාලසටහන් භාවිතා කරන්න. වැඩි විස්තර සඳහා ප්‍රාදේශීය කෘෂිකර්ම උපදේශක අමතන්න.",
        "sources": ["Department of Agriculture Sri Lanka (Offline Reference)"],
        "is_fallback": True,
    },
    "ta": {
        "crop": "rice",
        "verified": False,
        "guide": "முறையான வடிகால் வசதியை பராமரித்து பரிந்துரைக்கப்பட்ட விதைகள் மற்றும் அட்டவணையைப் பயன்படுத்தவும்.",
        "sources": ["Department of Agriculture Sri Lanka (Offline Reference)"],
        "is_fallback": True,
    },
    "en": {
        "crop": "rice",
        "verified": False,
        "guide": "Maintain proper field drainage and follow regional Department of Agriculture planting calendars.",
        "sources": ["Department of Agriculture Sri Lanka (Offline Reference)"],
        "is_fallback": True,
    },
}

_TRIAGE_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "urgency": "MEDIUM",
        "reason": "ප්‍රාදේශීය කෘෂිකර්ම නිලධාරි විසින් ක්ෂේත්‍ර පරීක්ෂාව සඳහා යොමු කරන ලදී.",
        "priority_score": 50,
        "is_fallback": True,
    },
    "ta": {
        "urgency": "MEDIUM",
        "reason": "கள ஆய்வுக்காக உள்ளூர் விவசாய அதிகாரிக்கு பரிந்துரைக்கப்பட்டது.",
        "priority_score": 50,
        "is_fallback": True,
    },
    "en": {
        "urgency": "MEDIUM",
        "reason": "Queued for local agriculture officer field verification.",
        "priority_score": 50,
        "is_fallback": True,
    },
}

_FEATURE_FALLBACKS: dict[str, dict[LanguageCode, dict[str, Any]]] = {
    "risk": _RISK_GENERIC,
    "plant_doctor": _PLANT_DOCTOR_GENERIC,
    "soil_vision": _SOIL_VISION_GENERIC,
    "crop_explorer": _CROP_EXPLORER_GENERIC,
    "triage": _TRIAGE_GENERIC,
}

def load_generic_fallback(
    feature: str,
    schema: type[T],
    lang: LanguageCode = "si",
) -> T:
    """Return a schema-validated generic fallback object with is_fallback=True."""
    normalized_feature = feature.strip().lower()
    if normalized_feature not in _FEATURE_FALLBACKS:
        raise ValueError(f"Unsupported fallback feature: {feature}")

    lang_key: LanguageCode = lang if lang in ("si", "ta", "en") else "si"
    payload = dict(_FEATURE_FALLBACKS[normalized_feature][lang_key])
    payload["is_fallback"] = True
    return schema.model_validate(payload)


def with_fallback(
    feature: str,
    *,
    schema: type[BaseModel] | None = None,
) -> Callable[[Callable[..., T]], Callable[..., T]]:
    """Decorate a live AI call so it runs through ``run_with_fallback(feature, ...)``.

    Thin wrapper (Document 01): the bound call arguments form the cache payload
    (so ``lang`` selects the generic fallback language) and ``schema`` defaults
    to the function's return annotation. Behaviour is identical to calling
    ``run_with_fallback`` directly.
    """

    def decorator(func: Callable[..., T]) -> Callable[..., T]:
        target = schema
        if target is None:
            target = typing.get_type_hints(func).get("return")
        if not (isinstance(target, type) and issubclass(target, BaseModel)):
            raise TypeError("with_fallback needs a Pydantic schema or return annotation")
        signature = inspect.signature(func)

        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> T:
            from .client import run_with_fallback  # local import avoids a cycle

            bound = signature.bind(*args, **kwargs)
            bound.apply_defaults()
            payload = dict(bound.arguments)
            return run_with_fallback(  # type: ignore[return-value]
                feature,
                payload,
                target,
                lambda: func(*args, **kwargs),
            )

        return wrapper

    return decorator


__all__ = [
    "with_fallback",
    "cache_key",
    "load_cached",
    "save_cached",
    "load_generic_fallback",
]
