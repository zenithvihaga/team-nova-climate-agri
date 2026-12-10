"""Read-only lookups over Member 4's data files (crops, diseases, DS divisions).

These plain functions double as ADK function tools: ADK builds each tool
declaration from the type hints and the Google-style docstring. They never
raise for unknown ids, because the model may call them with any string;
they return ``{"status": "not_found", "id": ...}`` instead.
"""

from __future__ import annotations

import copy
import json
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any

from .. import config

_LIST_KEYS = {
    "crops.json": "crops",
    "diseases.json": "diseases",
    "ds_divisions.json": "ds_divisions",
}


def _norm_id(value: Any) -> str:
    """NFC-normalize, strip and casefold an id; non-strings become ''."""
    if not isinstance(value, str):
        return ""
    return unicodedata.normalize("NFC", value).strip().casefold()


@lru_cache(maxsize=16)
def _load_list(data_dir: str, filename: str) -> tuple[dict[str, Any], ...]:
    """Load the entry list of one data file (UTF-8); missing/invalid -> empty."""
    path = Path(data_dir) / filename
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ()
    items = raw.get(_LIST_KEYS[filename]) if isinstance(raw, dict) else raw
    if not isinstance(items, list):
        return ()
    return tuple(item for item in items if isinstance(item, dict))


def _entries(filename: str) -> tuple[dict[str, Any], ...]:
    """Entries of a data file under the configured NOVA_DATA_DIR."""
    return _load_list(str(config.NOVA_DATA_DIR), filename)


def clear_cache() -> None:
    """Drop cached file contents (tests switch NOVA_DATA_DIR between fixtures)."""
    _load_list.cache_clear()


def load_crops() -> list[dict[str, Any]]:
    """Return deep copies of every crop entry in crops.json."""
    return [copy.deepcopy(item) for item in _entries("crops.json")]


def _find(filename: str, key: str, wanted: str) -> dict[str, Any] | None:
    target = _norm_id(wanted)
    if not target:
        return None
    for item in _entries(filename):
        if _norm_id(item.get(key)) == target:
            return copy.deepcopy(item)
    return None


def get_crop_info(crop_id: str) -> dict:
    """Look up a verified Sri Lankan crop profile by its crop_id.

    Args:
        crop_id: Crop id such as "paddy", "chilli", "tomato", "carrot" or
            "potato" (case-insensitive).

    Returns:
        {"status": "ok", "crop": {...}} with names, seasons, soil types,
        water need, days to harvest and cost per acre from crops.json, or
        {"status": "not_found", "id": crop_id} when the crop is not verified.
    """
    crop = _find("crops.json", "crop_id", crop_id)
    if crop is None:
        return {"status": "not_found", "id": crop_id}
    return {"status": "ok", "crop": crop}


def list_diseases(crop_id: str) -> dict:
    """List the catalogued diseases of one crop.

    Args:
        crop_id: Crop id such as "paddy" (case-insensitive).

    Returns:
        {"status": "ok", "crop_id": ..., "diseases": [...]} with only the
        diseases whose crop_id matches, or {"status": "not_found", "id": crop_id}
        when no disease is catalogued for that crop.
    """
    target = _norm_id(crop_id)
    diseases = [
        copy.deepcopy(item)
        for item in _entries("diseases.json")
        if target and _norm_id(item.get("crop_id")) == target
    ]
    if not diseases:
        return {"status": "not_found", "id": crop_id}
    return {"status": "ok", "crop_id": target, "diseases": diseases}


def get_ds_info(ds_id: str) -> dict:
    """Look up a pilot DS division (district, names, soil type, main crops).

    Args:
        ds_id: DS division id in "KAL-BUL" form (case-insensitive).

    Returns:
        {"status": "ok", "ds": {...}} or {"status": "not_found", "id": ds_id}.
        The officer_code field is never returned.
    """
    ds = _find("ds_divisions.json", "ds_id", ds_id)
    if ds is None:
        return {"status": "not_found", "id": ds_id}
    ds.pop("officer_code", None)
    return {"status": "ok", "ds": ds}


__all__ = ["get_crop_info", "list_diseases", "get_ds_info", "clear_cache", "load_crops"]
