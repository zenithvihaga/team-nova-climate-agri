"""Deterministic cache keys, disk cache, and offline generic fallbacks."""

from __future__ import annotations

import functools
import hashlib
import inspect
import json
import logging
import os
import re
import tempfile
import typing
from pathlib import Path
from typing import Any, Callable, TypeVar

from pydantic import BaseModel

from .schemas import LanguageCode

T = TypeVar("T", bound=BaseModel)

logger = logging.getLogger("nova_ai.fallback")

# Recorded live results: _CACHE_DIR/<feature>/<sha256 key>.json (tests repoint this).
_CACHE_DIR = Path(__file__).resolve().parent / "cache"
# Hand-written generic fallbacks: _GENERIC_DIR/generic_<feature>.json with si/ta/en blocks.
_GENERIC_DIR = Path(__file__).resolve().parent / "cache"
GENERIC_FILE_PREFIX = "generic_"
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
    """Persist a validated Pydantic model atomically (temp file + os.replace).

    An interrupted write (Ctrl+C, crash) never leaves a half-written cache file.
    """
    path = _cache_file(feature, key)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.stem}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(model_obj.model_dump_json(indent=2))
            handle.write("\n")
        os.replace(tmp_name, path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    return path


# Last-resort generic fallbacks, identical to cache/generic_<feature>.json (the files win).
# Only fields of each agent's private run schema: numbers shown to users (risk %, ETA,
# costs, priority_score, spray decision) are always filled or computed by code.
_RISK_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "headline": "කාලගුණ අවදානම {risk_pct}% — පැය {eta_hours}ක් ඇතුළත බලපෑම් ඇති විය හැක.",
        "action_steps": [
            "වගා බිම්වල ජල බැසයාමේ කාණු වහාම පිරිසිදු කරන්න.",
            "අස්වැන්න සහ පොහොර ආරක්ෂිත උස් ස්ථානයක තබන්න.",
            "ප්‍රාදේශීය කෘෂිකර්ම නිලධාරි උපදෙස් අනුගමනය කරන්න.",
        ],
        "sms_text": "අවදානම {risk_pct}%, පැය {eta_hours}ක් ඇතුළත. වගාව ආරක්ෂා කර නිලධාරී උපදෙස් පිළිපදින්න.",
        "is_fallback": True,
    },
    "ta": {
        "headline": "வானிலை அபாயம் {risk_pct}% — {eta_hours} மணி நேரத்திற்குள் பாதிப்பு ஏற்படலாம்.",
        "action_steps": [
            "வயல் வடிகால் கால்வாய்களை உடனடியாக சுத்தம் செய்யவும்.",
            "அறுவடை மற்றும் உரங்களை பாதுகாப்பான உயரமான இடத்தில் வைக்கவும்.",
            "உள்ளூர் விவசாய அதிகாரியின் வழிகாட்டுதல்களைப் பின்பற்றவும்.",
        ],
        "sms_text": "அபாயம் {risk_pct}%, {eta_hours} மணியில். பயிரைப் பாதுகாத்து அலுவலரை அணுகவும்.",
        "is_fallback": True,
    },
    "en": {
        "headline": "Weather risk {risk_pct}% - impact possible within {eta_hours} hours.",
        "action_steps": [
            "Clear field drainage channels and outlets now.",
            "Move harvested produce and inputs to dry, raised storage.",
            "Follow your local agriculture officer's advice.",
        ],
        "sms_text": "Weather risk {risk_pct}% within {eta_hours}h. Protect your crop and follow your agriculture officer.",
        "is_fallback": True,
    },
}

_PLANT_DOCTOR_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "disease_id": "unknown",
        "confidence": 0.3,
        "rain_warning": "",
        "treatment_steps": [
            "ආසාදිත කොළ ඉවත් කර බිමෙන් බැහැර කරන්න.",
            "ජලාපවහනය සහ පැළ අතර ඉඩ වැඩි කරන්න.",
            "නිවැරදි හඳුනාගැනීම සඳහා ඔබේ කෘෂිකර්ම උපදේශකවරයා හමුවන්න.",
        ],
        "is_fallback": True,
    },
    "ta": {
        "disease_id": "unknown",
        "confidence": 0.3,
        "rain_warning": "",
        "treatment_steps": [
            "பாதிக்கப்பட்ட இலைகளை அகற்றி வயலுக்கு வெளியே அப்புறப்படுத்தவும்.",
            "வடிகால் மற்றும் செடிகளுக்கிடையிலான இடைவெளியை மேம்படுத்தவும்.",
            "சரியான அடையாளத்திற்கு உங்கள் விவசாய ஆலோசகரைச் சந்திக்கவும்.",
        ],
        "is_fallback": True,
    },
    "en": {
        "disease_id": "unknown",
        "confidence": 0.3,
        "rain_warning": "",
        "treatment_steps": [
            "Remove affected leaves and dispose of them away from the field.",
            "Improve drainage and plant spacing.",
            "Meet your agriculture advisor to confirm the problem.",
        ],
        "is_fallback": True,
    },
}

# No soil guess and no crops from AI: code fills catalog crops and costs from crops.json.
_SOIL_VISION_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    lang: {"soil_type": "unknown", "top_crops": [], "is_fallback": True} for lang in ("si", "ta", "en")
}

_CROP_EXPLORER_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "crop": "unknown",
        "verified": False,
        "guide": "මෙම බෝගය පිළිබඳ තොරතුරු දැන් ලබාගත නොහැක. කරුණාකර ඔබේ ප්‍රාදේශීය කෘෂිකර්ම නිලධාරී හමුවන්න.",
        "sources": [],
        "is_fallback": True,
    },
    "ta": {
        "crop": "unknown",
        "verified": False,
        "guide": "இந்தப் பயிர் பற்றிய தகவல் தற்போது கிடைக்கவில்லை. உங்கள் உள்ளூர் விவசாய அலுவலரைத் தொடர்பு கொள்ளவும்.",
        "sources": [],
        "is_fallback": True,
    },
    "en": {
        "crop": "unknown",
        "verified": False,
        "guide": "Information about this crop is not available right now. Please contact your local agriculture officer.",
        "sources": [],
        "is_fallback": True,
    },
}

# Never LOW for a report nobody has read: MEDIUM + manual review (rule floor still applies).
# priority_score keeps the public TriageResult valid; triage() always recomputes it in code.
_TRIAGE_GENERIC: dict[LanguageCode, dict[str, Any]] = {
    "si": {
        "urgency": "MEDIUM",
        "reason": "ස්වයංක්‍රීය වර්ගීකරණය නොලැබුණි; නිලධාරියෙකු විසින් අතින් පරීක්ෂා කළ යුතුයි.",
        "priority_score": 40,
        "is_fallback": True,
    },
    "ta": {
        "urgency": "MEDIUM",
        "reason": "தானியங்கு வகைப்படுத்தல் கிடைக்கவில்லை; அலுவலர் கைமுறையாக மதிப்பாய்வு செய்ய வேண்டும்.",
        "priority_score": 40,
        "is_fallback": True,
    },
    "en": {
        "urgency": "MEDIUM",
        "reason": "Automatic triage unavailable; needs manual officer review.",
        "priority_score": 40,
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
FEATURES: tuple[str, ...] = tuple(_FEATURE_FALLBACKS)


def generic_file(feature: str) -> Path:
    """Path of the hand-written generic fallback file for a feature."""
    return _GENERIC_DIR / f"{GENERIC_FILE_PREFIX}{feature}.json"


def _generic_from_file(feature: str, lang: LanguageCode) -> dict[str, Any] | None:
    """The lang block of cache/generic_<feature>.json, or None if missing/invalid."""
    path = generic_file(feature)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    block = raw.get(lang) if isinstance(raw, dict) else None
    return dict(block) if isinstance(block, dict) else None


def load_generic_fallback(
    feature: str,
    schema: type[T],
    lang: LanguageCode = "si",
) -> T:
    """Return a schema-validated generic fallback with is_fallback=True.

    Reads cache/generic_<feature>.json first (one file, si/ta/en blocks); if that
    file is missing or does not fit ``schema``, uses the identical in-code copy.
    """
    normalized_feature = feature.strip().lower()
    if normalized_feature not in _FEATURE_FALLBACKS:
        raise ValueError(f"Unsupported fallback feature: {feature}")

    lang_key: LanguageCode = lang if lang in ("si", "ta", "en") else "si"
    from_file = _generic_from_file(normalized_feature, lang_key)
    if from_file is not None:
        from_file["is_fallback"] = True
        try:
            return schema.model_validate(from_file)
        except Exception:
            logger.warning("generic file for %s is invalid; using built-in copy", normalized_feature)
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
    "FEATURES",
    "GENERIC_FILE_PREFIX",
    "generic_file",
    "with_fallback",
    "cache_key",
    "load_cached",
    "save_cached",
    "load_generic_fallback",
]
