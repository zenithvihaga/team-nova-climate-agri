"""Shared crop catalog lookup.

The catalog is read from data/crops.json (M4) when available and falls back to the
approved CORE_CROP_IDS snapshot otherwise, so supported-crop validation is always
enforced deterministically. It never returns an empty set: an unsupported crop_id
must be a 422 at the boundary, never a generic 503 raised from inside nova_ai.

The resolved source ("dataset" or "constant_snapshot") is reported in responses so
a snapshot read is never mislabelled as a live dataset read.
"""

from __future__ import annotations

import json
import logging
import threading
from pathlib import Path

from .config import settings
from .constants import CORE_CROP_IDS, CORE_CROPS_SNAPSHOT_VERSION

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_cached: tuple[frozenset[str], str] | None = None


def valid_crops() -> tuple[frozenset[str], str]:
    """Return (valid crop_id values, catalog_source). Cached for the process lifetime."""
    global _cached
    with _lock:
        if _cached is not None:
            return _cached
        path = Path(settings.nova_data_dir) / "crops.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            ids = {
                c["crop_id"]
                for c in data.get("crops", [])
                if isinstance(c, dict) and isinstance(c.get("crop_id"), str)
            }
            if not ids:
                raise ValueError("crops.json contains no usable crop_id values")
            _cached = (frozenset(ids), "dataset")
        except Exception:  # noqa: BLE001
            logger.warning(
                "crops.json unavailable at %s; using approved %s snapshot",
                path, CORE_CROPS_SNAPSHOT_VERSION,
            )
            _cached = (CORE_CROP_IDS, "constant_snapshot")
        return _cached
