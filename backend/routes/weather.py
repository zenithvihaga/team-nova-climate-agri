import json
import logging
import time
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..config import settings
from ..constants import VALID_DS_IDS
from ..envelope import error, ok

logger = logging.getLogger(__name__)

router = APIRouter(tags=["weather"])

# ---------------------------------------------------------------------------
# DS-to-coordinate mapping
# Loaded from data/ds_divisions.json when available; otherwise falls back to
# hardcoded approximate coordinates from public Sri Lankan geography.
# M4 should create data/ds_divisions.json with verified coordinates.
# ---------------------------------------------------------------------------

_HARDCODED_COORDS: dict[str, tuple[float, float]] = {
    "KAL-BUL": (6.74, 80.22),   # Bulathsinhala
    "KAL-AGA": (6.56, 80.07),   # Agalawatta
    "KAL-PAL": (6.60, 80.04),   # Palindanuwara
    "KAL-BER": (6.48, 79.98),   # Beruwala
    "ANU-NUW": (8.33, 80.42),   # Nuwaragam Palatha Central
    "ANU-KEK": (8.02, 80.57),   # Kekirawa
    "ANU-THA": (8.42, 80.47),   # Thalawa
    "ANU-MED": (8.56, 80.50),   # Medawachchiya
    "NUE-NUE": (6.95, 80.77),   # Nuwara Eliya
    "NUE-WAL": (7.02, 80.75),   # Walapane
    "NUE-HAN": (7.15, 80.74),   # Hanguranketha
    "NUE-KOT": (7.09, 80.59),   # Kotmale
}


def _load_ds_coordinates(nova_data_dir: str) -> dict[str, tuple[float, float]]:
    """Load DS coordinates from data/ds_divisions.json if present."""
    path = Path(nova_data_dir) / "ds_divisions.json"
    if not path.exists():
        return _HARDCODED_COORDS
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        coords: dict[str, tuple[float, float]] = {}
        for ds_id, entry in data.items():
            coords[ds_id] = (float(entry["latitude"]), float(entry["longitude"]))
        return coords
    except Exception as exc:  # noqa: BLE001
        logger.warning("Failed to load ds_divisions.json (%s) — using hardcoded coordinates", exc)
        return _HARDCODED_COORDS


_DS_COORDS: dict[str, tuple[float, float]] = _load_ds_coordinates(settings.nova_data_dir)
_COORD_SOURCE = "file" if Path(settings.nova_data_dir, "ds_divisions.json").exists() else "hardcoded"

# ---------------------------------------------------------------------------
# Simple in-memory cache: ds_id -> (fetch_time, data)
# ---------------------------------------------------------------------------

_WEATHER_CACHE: dict[str, tuple[float, dict]] = {}
_CACHE_TTL_S = 300      # 5 minutes — treat as live
_STALE_TTL_S = 3600     # 1 hour  — serve as stale until fallback

_OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
_MAX_RETRIES = 2


def _fetch_open_meteo(lat: float, lon: float) -> dict | None:
    """Fetch 3-day hourly forecast from Open-Meteo. Returns None on failure."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,precipitation,weathercode,windspeed_10m,relativehumidity_2m",
        "hourly": "temperature_2m,precipitation,weathercode",
        "forecast_days": 3,
        "timezone": "Asia/Colombo",
    }
    for attempt in range(_MAX_RETRIES):
        try:
            resp = httpx.get(
                _OPEN_METEO_URL,
                params=params,
                timeout=settings.ai_timeout_s,
            )
            resp.raise_for_status()
            return resp.json()
        except (httpx.HTTPError, Exception) as exc:  # noqa: BLE001
            logger.warning("Open-Meteo fetch attempt %d failed: %s", attempt + 1, exc)
    return None


def _normalise_weather(raw: dict) -> dict:
    """Extract the fields M3 needs from the Open-Meteo response."""
    current = raw.get("current", {})
    return {
        "temperature_c": current.get("temperature_2m"),
        "precipitation_mm": current.get("precipitation"),
        "weather_code": current.get("weathercode"),
        "wind_speed_kmh": current.get("windspeed_10m"),
        "humidity_pct": current.get("relativehumidity_2m"),
    }


# ---------------------------------------------------------------------------
# GET /api/weather/{ds_id}   (Public)
# ---------------------------------------------------------------------------

@router.get("/api/weather/{ds_id}")
def get_weather(ds_id: str) -> JSONResponse:
    if ds_id not in VALID_DS_IDS:
        return JSONResponse(
            status_code=404,
            content=error("NOT_FOUND", f"ds_id '{ds_id}' is not in the pilot scope"),
        )

    lat, lon = _DS_COORDS.get(ds_id, _HARDCODED_COORDS.get(ds_id, (0.0, 0.0)))

    now = time.time()
    cached = _WEATHER_CACHE.get(ds_id)
    source: str

    if cached and (now - cached[0]) < _CACHE_TTL_S:
        # Fresh cache — serve as live (we have a valid recent reading)
        source = "cached"
        weather_data = cached[1]
    else:
        # Attempt a live fetch
        raw = _fetch_open_meteo(lat, lon)
        if raw is not None:
            weather_data = _normalise_weather(raw)
            _WEATHER_CACHE[ds_id] = (now, weather_data)
            source = "live"
        elif cached and (now - cached[0]) < _STALE_TTL_S:
            # Old cache — serve as stale
            source = "stale"
            weather_data = cached[1]
        else:
            # No data at all
            source = "fallback"
            weather_data = {
                "temperature_c": None,
                "precipitation_mm": None,
                "weather_code": None,
                "wind_speed_kmh": None,
                "humidity_pct": None,
            }

    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": ds_id,
            "source": source,
            "coordinate_source": _COORD_SOURCE,
            "coordinates": {"latitude": lat, "longitude": lon},
            "current": weather_data,
            "forecast_days": 3,
            # risk_pct and hazard_eta are null until the approved formula is added.
            # BLOCKED on M4 defining deterministic risk rules in docs/api_contract.md.
            "risk_pct": None,
            "hazard_eta": None,
        }),
    )
