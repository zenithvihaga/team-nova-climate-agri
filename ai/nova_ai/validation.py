"""Runtime input checks for agent entry points (raise ValueError on bad caller input)."""

from __future__ import annotations

import math
from typing import Any

# Document 00 section 5.1: the 12 pilot DS divisions.
PILOT_DS_IDS: tuple[str, ...] = (
    "KAL-BUL",
    "KAL-AGA",
    "KAL-PAL",
    "KAL-BER",
    "ANU-NUW",
    "ANU-KEK",
    "ANU-THA",
    "ANU-MED",
    "NUE-NUE",
    "NUE-WAL",
    "NUE-HAN",
    "NUE-KOT",
)
CORE_CROP_IDS: tuple[str, ...] = ("paddy", "chilli", "tomato", "carrot", "potato")
LANGS: tuple[str, ...] = ("si", "ta", "en")


def require_lang(lang: Any) -> str:
    """Return lang if it is si/ta/en, else raise ValueError."""
    if lang not in LANGS:
        raise ValueError(f"lang must be one of {', '.join(LANGS)}")
    return str(lang)


def require_ds_id(ds_id: Any) -> str:
    """Return ds_id if it is one of the 12 pilot DS divisions, else raise ValueError."""
    if ds_id not in PILOT_DS_IDS:
        raise ValueError("ds_id must be one of the 12 pilot DS division ids")
    return str(ds_id)


def require_core_crop(crop: Any) -> str:
    """Normalize (strip, lower) and return a core crop_id, else raise ValueError."""
    value = str(crop).strip().lower() if isinstance(crop, str) else ""
    if value not in CORE_CROP_IDS:
        raise ValueError(f"crop must be one of {', '.join(CORE_CROP_IDS)}")
    return value


def _require_finite(name: str, value: Any) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{name} must be a finite number")
    return number


def require_finite_positive(name: str, value: Any) -> float:
    """Return value as float if finite and > 0, else raise ValueError."""
    number = _require_finite(name, value)
    if number <= 0:
        raise ValueError(f"{name} must be greater than 0")
    return number


def require_range(
    name: str,
    value: Any,
    min_value: float | None = None,
    max_value: float | None = None,
) -> float:
    """Return value as float if finite and within [min_value, max_value], else raise."""
    number = _require_finite(name, value)
    if min_value is not None and number < min_value:
        raise ValueError(f"{name} must be >= {min_value}")
    if max_value is not None and number > max_value:
        raise ValueError(f"{name} must be <= {max_value}")
    return number


__all__ = [
    "PILOT_DS_IDS",
    "CORE_CROP_IDS",
    "LANGS",
    "require_lang",
    "require_ds_id",
    "require_core_crop",
    "require_finite_positive",
    "require_range",
]
