"""Weather retrieval, validation, caching and deterministic derived fields.

Sources (always labelled explicitly in responses):
- live      : fetched from Open-Meteo on this request
- cached    : served from the in-memory cache inside the freshness window
- stale     : provider failed; served an older cached reading (<= STALE_TTL_S)
- fallback  : provider failed and no cache; served data/fallback/weather_{ds_id}.json

Coordinates come from data/ds_divisions.json (coordinate_source "dataset"), or
from the verbatim M4 snapshot in constants.py ("dataset_snapshot").

Risk %, hazard and ETA come only from backend/risk.py, fed by this module.
"""

from __future__ import annotations

import calendar
import json
import logging
import math
import sqlite3
import threading
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from . import risk
from .config import settings
from .db import get_connection
from .constants import (
    DS_COORDS_SNAPSHOT,
    DS_COORDS_SNAPSHOT_VERSION,
    SL_LAT_RANGE,
    SL_LON_RANGE,
    VALID_DS_IDS,
)

logger = logging.getLogger(__name__)

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
MAX_ATTEMPTS = 2
RETRY_BACKOFF_S = 0.5
# A provider that fails slowly (timeouts) is not asked again for a while, so each
# request does not repeat the full wait before serving cached or fallback data.
SLOW_FAILURE_S = 5.0
PROVIDER_PAUSE_S = 30.0
FRESH_TTL_S = 10 * 60
STALE_TTL_S = 6 * 60 * 60
HISTORY_TTL_S = 24 * 60 * 60
HISTORY_YEARS = 10
# Recent past hours (for a running dry spell) and spare future hours, so a cached
# payload still holds a full 72 hours after re-anchoring.
PAST_DAYS = 3
FORECAST_DAYS = 5
HORIZON_HOURS = 96
COLOMBO_TZ = timezone(timedelta(hours=5, minutes=30))

# Spray window rule from data/mock/weather_KAL-BUL.json (M4):
# daylight 06:00-18:00, rain_mm == 0, rain_prob_pct < 30, wind_kmh < 15,
# at least 3 consecutive hours within the next 48h.
SPRAY_RULE = (
    "daylight 06:00-18:00, rain_mm == 0, rain_prob_pct < 30, wind_kmh < 15, "
    "at least 3 consecutive hours within the next 48h"
)
SPRAY_DAY_START_H = 6
SPRAY_DAY_END_H = 18
SPRAY_MAX_PROB = 30
SPRAY_MAX_WIND = 15
SPRAY_MIN_RUN = 3

_EXPECTED_HOURLY_UNITS = {
    "temperature_2m": ("°C",),
    "relative_humidity_2m": ("%",),
    "precipitation": ("mm",),
    "precipitation_probability": ("%",),
    "wind_speed_10m": ("km/h",),
}

_WMO_CONDITIONS = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
    80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
}


class WeatherProviderError(Exception):
    """Provider unreachable or returned a malformed / implausible payload."""


class WeatherUnavailableError(Exception):
    """No live, cached or fallback weather exists for the DS."""


# ---------------------------------------------------------------------------
# Coordinates
# ---------------------------------------------------------------------------

def _valid_coord(lat: Any, lon: Any) -> bool:
    if isinstance(lat, bool) or isinstance(lon, bool):
        return False
    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        return False
    return SL_LAT_RANGE[0] <= lat <= SL_LAT_RANGE[1] and SL_LON_RANGE[0] <= lon <= SL_LON_RANGE[1]


def load_ds_catalog(nova_data_dir: str) -> tuple[dict[str, dict], str]:
    """Return ({ds_id: {lat, lon, names...}}, coordinate_source)."""
    path = Path(nova_data_dir) / "ds_divisions.json"
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            entries = raw.get("ds_divisions") if isinstance(raw, dict) else None
            if not isinstance(entries, list):
                raise ValueError("ds_divisions must be a list")
            catalog: dict[str, dict] = {}
            for entry in entries:
                if not isinstance(entry, dict):
                    raise ValueError("entry must be an object")
                ds_id = entry.get("ds_id")
                if ds_id not in VALID_DS_IDS:
                    raise ValueError(f"unknown ds_id {ds_id!r}")
                if not _valid_coord(entry.get("lat"), entry.get("lon")):
                    raise ValueError(f"invalid coordinates for {ds_id}")
                catalog[ds_id] = {
                    "lat": float(entry["lat"]),
                    "lon": float(entry["lon"]),
                    "district": entry.get("district"),
                    "name_en": entry.get("name_en"),
                    "name_si": entry.get("name_si"),
                    "name_ta": entry.get("name_ta"),
                }
            if set(catalog) != set(VALID_DS_IDS):
                raise ValueError("dataset does not cover all 12 pilot DS divisions")
            return catalog, "dataset"
        except Exception as exc:  # noqa: BLE001
            logger.warning("ds_divisions.json rejected (%s); using approved snapshot", exc)
    snapshot = {
        ds: {"lat": lat, "lon": lon, "district": None, "name_en": None, "name_si": None, "name_ta": None}
        for ds, (lat, lon) in DS_COORDS_SNAPSHOT.items()
    }
    return snapshot, "dataset_snapshot"


_catalog_lock = threading.Lock()
_catalog_cache: tuple[dict[str, dict], str] | None = None


def ds_catalog() -> tuple[dict[str, dict], str]:
    global _catalog_cache
    with _catalog_lock:
        if _catalog_cache is None:
            _catalog_cache = load_ds_catalog(settings.nova_data_dir)
        return _catalog_cache


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

def _http_get(url: str, params: dict) -> dict:
    """Single GET with timeout. Tests monkeypatch this function."""
    resp = httpx.get(url, params=params, timeout=settings.weather_timeout_s)
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, dict):
        raise WeatherProviderError("provider returned non-object JSON")
    return data


_paused_until: dict[str, float] = {}


def _get_with_retries(url: str, params: dict) -> dict:
    if time.monotonic() < _paused_until.get(url, 0.0):
        raise WeatherProviderError("provider timed out recently; not retried yet")
    started = time.monotonic()
    last: Exception | None = None
    for attempt in range(MAX_ATTEMPTS):
        try:
            return _http_get(url, params)
        except Exception as exc:  # noqa: BLE001
            last = exc
            logger.warning("Weather GET attempt %d failed: %s", attempt + 1, type(exc).__name__)
            if attempt + 1 < MAX_ATTEMPTS:
                time.sleep(RETRY_BACKOFF_S)
    if time.monotonic() - started >= SLOW_FAILURE_S:
        _paused_until[url] = time.monotonic() + PROVIDER_PAUSE_S
    raise WeatherProviderError(f"provider failed after {MAX_ATTEMPTS} attempts") from last


# ---------------------------------------------------------------------------
# Parsing and validation
# ---------------------------------------------------------------------------

def _num(value: Any, lo: float, hi: float) -> float | None:
    """Return a plausible finite number or None; raise on wrong types."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise WeatherProviderError("non-numeric weather value")
    if not math.isfinite(value) or not lo <= value <= hi:
        raise WeatherProviderError("implausible weather value")
    return float(value)


def _local_iso(raw_time: Any, offset_s: int) -> str:
    if not isinstance(raw_time, str):
        raise WeatherProviderError("time must be a string")
    try:
        naive = datetime.fromisoformat(raw_time)
    except ValueError as exc:
        raise WeatherProviderError("invalid time format") from exc
    if naive.tzinfo is not None:
        return naive.isoformat()
    return naive.replace(tzinfo=timezone(timedelta(seconds=offset_s))).isoformat()


def parse_forecast(raw: dict, now: datetime | None = None) -> dict:
    """Validate an Open-Meteo forecast payload and normalise it to snake_case."""
    if not isinstance(raw, dict):
        raise WeatherProviderError("payload must be an object")
    offset = raw.get("utc_offset_seconds", 0)
    if isinstance(offset, bool) or not isinstance(offset, int) or abs(offset) > 14 * 3600:
        raise WeatherProviderError("invalid utc_offset_seconds")

    units = raw.get("hourly_units")
    if isinstance(units, dict):
        for key, allowed in _EXPECTED_HOURLY_UNITS.items():
            if key in units and units[key] not in allowed:
                raise WeatherProviderError(f"unexpected unit for {key}: {units[key]!r}")

    current = raw.get("current")
    hourly = raw.get("hourly")
    daily = raw.get("daily")
    if not isinstance(current, dict) or not isinstance(hourly, dict) or not isinstance(daily, dict):
        raise WeatherProviderError("missing current/hourly/daily blocks")

    weather_code = current.get("weather_code")
    if weather_code is not None and (isinstance(weather_code, bool) or not isinstance(weather_code, int)):
        raise WeatherProviderError("invalid weather_code")
    current_out = {
        "observed_at": _local_iso(current.get("time"), offset),
        "temp_c": _num(current.get("temperature_2m"), -30, 60),
        "humidity_pct": _num(current.get("relative_humidity_2m"), 0, 100),
        "rain_mm": _num(current.get("precipitation"), 0, 500),
        "wind_kmh": _num(current.get("wind_speed_10m"), 0, 400),
        "weather_code": weather_code,
        "condition": _WMO_CONDITIONS.get(weather_code, "Unknown") if weather_code is not None else None,
    }

    times = hourly.get("time")
    if not isinstance(times, list) or not times:
        raise WeatherProviderError("hourly.time missing")
    series = {}
    for key in _EXPECTED_HOURLY_UNITS:
        values = hourly.get(key)
        if not isinstance(values, list) or len(values) != len(times):
            raise WeatherProviderError(f"hourly.{key} missing or misaligned")
        series[key] = values

    now_local = (now or datetime.now(tz=timezone.utc)).astimezone(timezone(timedelta(seconds=offset)))
    current_hour = now_local.replace(minute=0, second=0, microsecond=0)
    # Validate the WHOLE series first: corrupt data anywhere rejects the payload.
    all_hours: list[dict] = []
    for i, raw_t in enumerate(times):
        all_hours.append({
            "time": _local_iso(raw_t, offset),
            "temp_c": _num(series["temperature_2m"][i], -30, 60),
            "humidity_pct": _num(series["relative_humidity_2m"][i], 0, 100),
            "rain_mm": _num(series["precipitation"][i], 0, 500),
            "rain_prob_pct": _num(series["precipitation_probability"][i], 0, 100),
            "wind_kmh": _num(series["wind_speed_10m"][i], 0, 400),
        })
    horizon = [h for h in all_hours if datetime.fromisoformat(h["time"]) >= current_hour][:HORIZON_HOURS]
    hourly_out = horizon[:72]
    past_hours = [
        {"time": h["time"], "rain_mm": h["rain_mm"]}
        for h in all_hours if datetime.fromisoformat(h["time"]) < current_hour
    ]
    if len(hourly_out) < 48:
        raise WeatherProviderError("forecast covers fewer than 48 future hours")
    _validate_hourly_series(hourly_out, current_hour)

    d_times = daily.get("time")
    if not isinstance(d_times, list):
        raise WeatherProviderError("daily.time missing")
    daily_keys = ("precipitation_sum", "precipitation_probability_max", "temperature_2m_max", "temperature_2m_min")
    for key in daily_keys:
        if not isinstance(daily.get(key), list) or len(daily[key]) != len(d_times):
            raise WeatherProviderError(f"daily.{key} missing or misaligned")
    # Drop expired daily entries. The cut-off is the provider's own local date
    # (from utc_offset_seconds), not the server date, so validity does not depend
    # on when the payload was fetched.
    local_today = now_local.date()
    daily_out = []
    for i, d in enumerate(d_times):
        if not isinstance(d, str):
            raise WeatherProviderError("invalid daily date")
        try:
            entry_date = date.fromisoformat(d)
        except ValueError as exc:
            raise WeatherProviderError("invalid daily date") from exc
        if entry_date < local_today:
            continue
        daily_out.append({
            "date": d,
            "rain_mm": _num(daily["precipitation_sum"][i], 0, 2000),
            "rain_prob_max_pct": _num(daily["precipitation_probability_max"][i], 0, 100),
            "temp_max_c": _num(daily["temperature_2m_max"][i], -30, 60),
            "temp_min_c": _num(daily["temperature_2m_min"][i], -30, 60),
        })

    return {"current": current_out, "hourly_72h": hourly_out, "daily": daily_out,
            "hourly_horizon": horizon, "past_hours": past_hours}


# ---------------------------------------------------------------------------
# Deterministic derived values
# ---------------------------------------------------------------------------

def _validate_hourly_series(hours: list[dict], current_hour: datetime) -> None:
    """Raise WeatherProviderError if the series has a late start or non-contiguous intervals.

    An empty list is not an error; callers enforce minimum coverage separately.
    Required for all weather sources reaching spray-window and Rain Guard calculations.
    One-hour spacing is verified within a 60-second tolerance to accommodate minor
    clock-skew in stored timestamps.  The series must start at or before current_hour
    (allowing 5 minutes of drift); a later start would cause spray_window_48h to treat
    a future hour as "now".
    """
    if not hours:
        return
    # current_hour is already truncated to the hour in its local timezone.
    # Convert to UTC without re-truncating: re-truncation would destroy the
    # +05:30 half-hour component and produce a 30-minute gap for Colombo times.
    ref = current_hour.astimezone(timezone.utc)
    first = datetime.fromisoformat(hours[0]["time"]).astimezone(timezone.utc)
    if first > ref + timedelta(minutes=5):
        raise WeatherProviderError(
            f"hourly series late start: first entry {first.isoformat()}, "
            f"current hour {ref.isoformat()}"
        )
    for i in range(1, len(hours)):
        prev = datetime.fromisoformat(hours[i - 1]["time"]).astimezone(timezone.utc)
        curr = datetime.fromisoformat(hours[i]["time"]).astimezone(timezone.utc)
        diff_s = (curr - prev).total_seconds()
        if abs(diff_s - 3600) > 60:
            raise WeatherProviderError(
                f"hourly series gap at position {i}: "
                f"expected 3600s interval, got {diff_s:.0f}s"
            )


def current_local_hour(now: datetime | None = None) -> datetime:
    """The current Asia/Colombo hour, truncated. The serving-time anchor."""
    moment = now or datetime.now(tz=COLOMBO_TZ)
    return moment.astimezone(COLOMBO_TZ).replace(minute=0, second=0, microsecond=0)


def reanchor_forecast(forecast: dict, now: datetime | None = None) -> dict:
    """Trim a forecast to the moment it is being served (QA-007 P1-C).

    A payload is filtered to future hours when it is PARSED. A cached or stale
    payload is served later, so by then its first hours are in the past. A probe
    reproduced the consequence: a three-hour-old cache reported
    ``spray_window_48h.is_safe_now`` true from hours 13-15 while the actual
    16:00 Colombo hour had an 80% rain probability.

    Every serving path therefore re-anchors:

    * hourly entries before the current local hour are dropped;
    * the remainder must start at the current hour and be contiguous, or it is
      discarded entirely -- a series that no longer aligns cannot say what "now"
      looks like;
    * fewer than 48 remaining hours cannot establish a 48-hour window, so the
      series is dropped rather than evaluated on partial evidence;
    * daily entries before the current local date are dropped.

    Dropping the series makes the forecast *unusable for spray clearance*, which
    is the fail-closed outcome: callers see ``coverage_hours`` 0, no safe-now
    clearance, and (in the AI routes) an active Rain Guard.

    The input is never mutated: cached dicts are shared between requests, so new
    containers are built and the cached original stays intact.
    """
    anchor = current_local_hour(now)
    hours: list[dict] = []
    for entry in forecast.get("hourly_horizon") or forecast.get("hourly_72h") or []:
        if not isinstance(entry, dict):
            continue
        try:
            moment = datetime.fromisoformat(entry["time"])
        except (KeyError, TypeError, ValueError):
            hours = []
            break
        if moment >= anchor:
            hours.append(entry)
    if hours:
        try:
            _validate_hourly_series(hours, anchor)
        except WeatherProviderError as exc:
            logger.warning("Re-anchored hourly series rejected: %s", exc)
            hours = []
    if len(hours) < 48:
        hours = []

    today = anchor.date()
    daily: list[dict] = []
    for entry in forecast.get("daily") or []:
        if not isinstance(entry, dict) or not isinstance(entry.get("date"), str):
            continue
        try:
            if date.fromisoformat(entry["date"]) >= today:
                daily.append(entry)
        except ValueError:
            continue

    out = dict(forecast)
    out["hourly_72h"] = hours[:72]
    out["daily"] = daily
    out["coverage_hours"] = len(hours[:72])
    out["anchored_at"] = anchor.isoformat()
    return out


def rain_totals(hourly: list[dict], hours: int) -> dict:
    """Sum of rain_mm and max rain_prob_pct over the first `hours` entries.

    Missing values are reported, never silently treated as zero.
    """
    window = hourly[:hours]
    rain_values = [h["rain_mm"] for h in window if h.get("rain_mm") is not None]
    prob_values = [h["rain_prob_pct"] for h in window if h.get("rain_prob_pct") is not None]
    return {
        "hours": len(window),
        "rain_mm": round(sum(rain_values), 1),
        "max_rain_prob_pct": max(prob_values) if prob_values else None,
        "missing_values": (len(window) - len(rain_values)) + (len(window) - len(prob_values)),
    }


def _spray_ok(h: dict) -> bool:
    try:
        t = datetime.fromisoformat(h["time"])
    except (KeyError, TypeError, ValueError):
        return False
    rain, prob, wind = h.get("rain_mm"), h.get("rain_prob_pct"), h.get("wind_kmh")
    if rain is None or prob is None or wind is None:
        return False
    return (
        SPRAY_DAY_START_H <= t.hour < SPRAY_DAY_END_H
        and rain == 0
        and prob < SPRAY_MAX_PROB
        and wind < SPRAY_MAX_WIND
    )


def spray_window_48h(hourly: list[dict], current_hour: datetime | None = None) -> dict:
    """Find safe spray runs in the next 48 hours.

    ``is_safe_now`` requires the first entry to BE the current hour, not merely
    to be first in the list: a stale series whose index 0 is a past hour must not
    clear spraying for the present moment (QA-007 P1-C). When ``current_hour`` is
    omitted the check is positional only, as before.
    """
    window = hourly[:48]
    runs: list[tuple[int, int]] = []
    start = None
    for i, h in enumerate(window):
        ok_hour = _spray_ok(h)
        if ok_hour and start is None:
            start = i
        if (not ok_hour or i == len(window) - 1) and start is not None:
            end = i if ok_hour else i - 1
            if end - start + 1 >= SPRAY_MIN_RUN:
                runs.append((start, end))
            start = None
    first = runs[0] if runs else None
    next_start = window[first[0]]["time"] if first else None
    next_end = None
    if first:
        next_end = (datetime.fromisoformat(window[first[1]]["time"]) + timedelta(hours=1)).isoformat()
    aligned = True
    if current_hour is not None:
        try:
            aligned = bool(window) and datetime.fromisoformat(window[0]["time"]) == current_hour
        except (KeyError, TypeError, ValueError):
            aligned = False
    return {
        "is_safe_now": bool(first and first[0] == 0 and aligned),
        "series_aligned_to_current_hour": aligned,
        "next_safe_start": next_start,
        "next_safe_end": next_end,
        "rule": SPRAY_RULE,
    }


# ---------------------------------------------------------------------------
# History (10-year same-calendar-window baseline)
# ---------------------------------------------------------------------------

def _same_day(year: int, ref: date) -> date:
    try:
        return ref.replace(year=year)
    except ValueError:  # 29 Feb in a non-leap year
        return ref.replace(year=year, day=28)


def compute_history(raw: dict, today: date, forecast_72h_rain_mm: float | None) -> dict:
    daily = raw.get("daily") if isinstance(raw, dict) else None
    if not isinstance(daily, dict):
        raise WeatherProviderError("archive daily block missing")
    times, sums = daily.get("time"), daily.get("precipitation_sum")
    if not isinstance(times, list) or not isinstance(sums, list) or len(times) != len(sums):
        raise WeatherProviderError("archive series missing or misaligned")
    by_day: dict[str, float | None] = {}
    for t, v in zip(times, sums):
        if not isinstance(t, str):
            raise WeatherProviderError("invalid archive date")
        by_day[t] = _num(v, 0, 2000)

    window_totals: list[float] = []
    daily_max: float | None = None
    for year in range(today.year - HISTORY_YEARS, today.year):
        start = _same_day(year, today)
        values = [by_day.get((start + timedelta(days=k)).isoformat()) for k in range(3)]
        if any(v is None for v in values):
            continue  # incomplete year: excluded, not zero-filled
        window_totals.append(sum(values))  # type: ignore[arg-type]
        local_max = max(values)  # type: ignore[type-var]
        daily_max = local_max if daily_max is None else max(daily_max, local_max)

    # Risk baseline: mean total rainfall of the current calendar month over the
    # ten previous years. Every day of all ten months must be present.
    month_totals: list[float] = []
    for year in range(today.year - HISTORY_YEARS, today.year):
        days = calendar.monthrange(year, today.month)[1]
        values = [by_day.get(date(year, today.month, d).isoformat()) for d in range(1, days + 1)]
        if all(v is not None for v in values):
            month_totals.append(sum(values))  # type: ignore[arg-type]
    monthly = (round(sum(month_totals) / len(month_totals), 1)
               if len(month_totals) == HISTORY_YEARS else None)

    if not window_totals:
        raise WeatherProviderError("no complete historical windows")
    avg = round(sum(window_totals) / len(window_totals), 1)
    anomaly = None
    if forecast_72h_rain_mm is not None and avg > 0:
        anomaly = round((forecast_72h_rain_mm / avg - 1) * 100)
    return {
        "years_analyzed": len(window_totals),
        "baseline_period": f"{today.year - HISTORY_YEARS}-{today.year - 1} (same 3-day calendar window)",
        "historical_72h_avg_rain_mm": avg,
        "forecast_72h_rain_mm": forecast_72h_rain_mm,
        "anomaly_pct": anomaly,
        "max_historical_24h_rain_mm": daily_max,
        "monthly_avg_rain_mm": monthly,
        "monthly_baseline_month": today.month,
        "monthly_baseline_years": len(month_totals),
        "history_is_illustrative": False,
    }


# ---------------------------------------------------------------------------
# Cache + orchestration
# ---------------------------------------------------------------------------

_cache_lock = threading.Lock()
# Open-Meteo answers 429 "Too many concurrent requests" when all twelve
# divisions ask for ten years at once.
_archive_slots = threading.BoundedSemaphore(2)
_forecast_cache: dict[str, tuple[float, dict]] = {}
_history_cache: dict[str, tuple[float, dict]] = {}


def clear_caches() -> None:
    global _catalog_cache
    with _cache_lock:
        _forecast_cache.clear()
        _history_cache.clear()
    risk.clear_memo()
    _paused_until.clear()
    with _catalog_lock:
        _catalog_cache = None


def _fetch_forecast(lat: float, lon: float) -> dict:
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m",
        "daily": "precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min",
        "forecast_days": FORECAST_DAYS,
        "past_days": PAST_DAYS,
        "timezone": "Asia/Colombo",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
        "temperature_unit": "celsius",
    }
    return parse_forecast(_get_with_retries(FORECAST_URL, params))


def _fetch_history(lat: float, lon: float, today: date, forecast_72h: float | None) -> dict:
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": date(today.year - HISTORY_YEARS, 1, 1).isoformat(),
        "end_date": date(today.year - 1, 12, 31).isoformat(),
        "daily": "precipitation_sum",
        "timezone": "Asia/Colombo",
        "precipitation_unit": "mm",
    }
    key = f"{lat:.4f},{lon:.4f},{params['start_date']},{params['end_date']}"
    stored = _stored_archive(key)
    if stored is not None:
        return compute_history(stored, today, forecast_72h)
    with _archive_slots:
        raw = _get_with_retries(ARCHIVE_URL, params)
    result = compute_history(raw, today, forecast_72h)
    if result["monthly_baseline_years"] == HISTORY_YEARS:
        _store_archive(key, raw)
    return result


def _stored_archive(key: str) -> dict | None:
    try:
        conn = get_connection()
        try:
            row = conn.execute(
                "SELECT payload FROM weather_archive WHERE cache_key = ?", (key,)
            ).fetchone()
        finally:
            conn.close()
        return json.loads(row["payload"]) if row else None
    except (sqlite3.Error, OSError, ValueError):
        return None


def _store_archive(key: str, raw: dict) -> None:
    try:
        conn = get_connection()
        try:
            with conn:
                conn.execute(
                    "INSERT OR REPLACE INTO weather_archive (cache_key, payload) VALUES (?, ?)",
                    (key, json.dumps({"daily": raw["daily"]})),
                )
        finally:
            conn.close()
    except (sqlite3.Error, OSError) as exc:
        logger.warning("Could not store the rainfall archive: %s", type(exc).__name__)


def _load_fallback_file(ds_id: str) -> dict | None:
    path = Path(settings.nova_data_dir) / "fallback" / f"weather_{ds_id}.json"
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        data = raw.get("data", raw) if isinstance(raw, dict) else None
        if not isinstance(data, dict) or not isinstance(data.get("current"), dict):
            raise ValueError("fallback file lacks current")
        if data.get("ds_id", ds_id) != ds_id:
            raise ValueError("fallback file has wrong ds_id")
        fetched_at = data.get("generated_at") or data.get("fetched_at")
        if fetched_at is None:
            raise ValueError("fallback file lacks timestamp")
        observed = datetime.fromisoformat(fetched_at)
        if observed.tzinfo is None:
            raise ValueError("fallback timestamp lacks timezone")
        age_s = (datetime.now(timezone.utc) - observed).total_seconds()
        if age_s < -300 or age_s > STALE_TTL_S:
            raise ValueError("fallback file is outside the stale-data window")
        if "hourly_72h" in data:
            if not isinstance(data["hourly_72h"], list) or not isinstance(data.get("daily", []), list):
                raise ValueError("invalid normalized fallback")
            observed_at = datetime.fromisoformat(data["current"]["observed_at"])
            if observed_at.tzinfo is None:
                raise ValueError("normalized observation lacks timezone")
            observation_age = (datetime.now(timezone.utc) - observed_at).total_seconds()
            if observation_age < -300 or observation_age > STALE_TTL_S:
                raise ValueError("normalized observation is outside the stale-data window")
            current_hour = datetime.now(COLOMBO_TZ).replace(minute=0, second=0, microsecond=0)
            future_hours = []
            previous_time = None
            for hour in data["hourly_72h"]:
                if not isinstance(hour, dict):
                    raise ValueError("invalid normalized hourly entry")
                hour_time = datetime.fromisoformat(hour["time"])
                if hour_time.tzinfo is None or (previous_time is not None and hour_time <= previous_time):
                    raise ValueError("invalid normalized hourly time")
                previous_time = hour_time
                for key, low, high in (("rain_mm", 0, 500), ("rain_prob_pct", 0, 100), ("wind_kmh", 0, 400)):
                    _num(hour.get(key), low, high)
                if hour_time >= current_hour:
                    future_hours.append(hour)
            # Reject non-contiguous or late-start series before spray/Rain Guard evaluation.
            _validate_hourly_series(future_hours, current_hour)
            # Fewer than 48 future hours cannot establish a 48-hour spray window.
            if len(future_hours) < 48:
                future_hours = []
            # Filter expired daily entries; keep only current day and future.
            local_today = datetime.now(COLOMBO_TZ).date()
            daily_raw = data.get("daily", [])
            if isinstance(daily_raw, list):
                daily_raw = [
                    d for d in daily_raw
                    if isinstance(d, dict) and isinstance(d.get("date"), str)
                    and date.fromisoformat(d["date"]) >= local_today
                ]
            return {
                "current": data["current"], "hourly_72h": future_hours,
                "daily": daily_raw, "generated_at": fetched_at,
                "data_age_s": age_s,
            }
        if data.get("source") != "open-meteo-fallback":
            raise ValueError("unsupported raw fallback source")
        current = data["current"]
        daily = data.get("daily")
        if not isinstance(daily, dict):
            raise ValueError("raw fallback lacks daily")
        required_current = ("time", "temperature_2m", "relative_humidity_2m", "precipitation", "wind_speed_10m")
        if any(key not in current for key in required_current):
            raise ValueError("raw fallback lacks required current fields")
        offset = 19800  # M4 fallback times are in Asia/Colombo.
        code = current.get("weather_code")
        if code is not None and (isinstance(code, bool) or not isinstance(code, int)):
            raise ValueError("invalid weather_code")
        current_out = {
            "observed_at": _local_iso(current.get("time"), offset),
            "temp_c": _num(current.get("temperature_2m"), -30, 60),
            "humidity_pct": _num(current.get("relative_humidity_2m"), 0, 100),
            "rain_mm": _num(current.get("precipitation"), 0, 500),
            "wind_kmh": _num(current.get("wind_speed_10m"), 0, 400),
            "weather_code": code,
            "condition": _WMO_CONDITIONS.get(code, "Unknown") if code is not None else None,
        }
        observed_age_s = (datetime.now(timezone.utc) - datetime.fromisoformat(current_out["observed_at"])).total_seconds()
        if observed_age_s < -300 or observed_age_s > STALE_TTL_S:
            raise ValueError("fallback observation is outside the stale-data window")
        days = daily.get("time")
        if not isinstance(days, list) or not days:
            raise ValueError("raw fallback lacks daily dates")
        daily_out = []
        keys = ("precipitation_sum", "precipitation_probability_max", "temperature_2m_max", "temperature_2m_min")
        if any(not isinstance(daily.get(key), list) or len(daily[key]) != len(days) for key in keys):
            raise ValueError("raw fallback daily arrays are misaligned")
        for i, day in enumerate(days):
            if not isinstance(day, str):
                raise ValueError("invalid daily date")
            date.fromisoformat(day)
            daily_out.append({
                "date": day,
                "rain_mm": _num(daily["precipitation_sum"][i], 0, 2000),
                "rain_prob_max_pct": _num(daily["precipitation_probability_max"][i], 0, 100),
                "temp_max_c": _num(daily["temperature_2m_max"][i], -30, 60),
                "temp_min_c": _num(daily["temperature_2m_min"][i], -30, 60),
            })
        # Filter expired daily entries; raw M4 files may have past dates.
        local_today = datetime.now(COLOMBO_TZ).date()
        daily_out = [d for d in daily_out if date.fromisoformat(d["date"]) >= local_today]
        return {
            "current": current_out, "hourly_72h": [], "daily": daily_out,
            "generated_at": fetched_at, "data_age_s": age_s,
        }
    except Exception as exc:  # noqa: BLE001
        logger.warning("Fallback weather file for %s rejected: %s", ds_id, exc)
        return None


def get_forecast(ds_id: str) -> tuple[dict, str, float]:
    """Return (forecast, source, age_s). Raises WeatherUnavailableError.

    Every path -- live, cached, stale and fallback -- is re-anchored to the
    current Colombo hour before it is returned, so no caller can read a past hour
    as the present one. The cache keeps the untrimmed payload; trimming happens
    per serve.
    """
    catalog, _ = ds_catalog()
    entry = catalog[ds_id]
    now = time.time()
    with _cache_lock:
        cached = _forecast_cache.get(ds_id)
    if cached and now - cached[0] < FRESH_TTL_S:
        return reanchor_forecast(cached[1]), "cached", now - cached[0]
    try:
        forecast = _fetch_forecast(entry["lat"], entry["lon"])
        # Stable identity of this snapshot, however late it is served.
        forecast["fetched_at_epoch"] = now
        with _cache_lock:
            _forecast_cache[ds_id] = (now, forecast)
        return reanchor_forecast(forecast), "live", 0.0
    except WeatherProviderError as exc:
        logger.warning("Live forecast unavailable for %s: %s", ds_id, exc)
    if cached and now - cached[0] < STALE_TTL_S:
        return reanchor_forecast(cached[1]), "stale", now - cached[0]
    fallback = _load_fallback_file(ds_id)
    if fallback is not None:
        age = fallback.get("data_age_s")
        return reanchor_forecast(fallback), "fallback", age if age is not None else -1.0
    raise WeatherUnavailableError(ds_id)


def has_expired_data(ds_id: str) -> bool:
    """True when the only weather held for a DS is older than the six-hour limit."""
    with _cache_lock:
        cached = _forecast_cache.get(ds_id)
    if cached and time.time() - cached[0] >= STALE_TTL_S:
        return True
    path = Path(settings.nova_data_dir) / "fallback" / f"weather_{ds_id}.json"
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        data = raw.get("data", raw)
        if data.get("ds_id", ds_id) != ds_id:
            return False
        observed = datetime.fromisoformat(data.get("generated_at") or data.get("fetched_at"))
        return (datetime.now(timezone.utc) - observed).total_seconds() > STALE_TTL_S
    except (OSError, ValueError, TypeError, AttributeError):
        return False


def get_history(ds_id: str, forecast_72h: float | None) -> tuple[dict | None, str]:
    catalog, _ = ds_catalog()
    entry = catalog[ds_id]
    now = time.time()
    with _cache_lock:
        cached = _history_cache.get(ds_id)
    month = datetime.now(tz=COLOMBO_TZ).month
    if (cached and now - cached[0] < HISTORY_TTL_S
            and cached[1].get("monthly_baseline_month", month) == month):
        hist = dict(cached[1])
        hist["forecast_72h_rain_mm"] = forecast_72h
        avg = hist.get("historical_72h_avg_rain_mm")
        hist["anomaly_pct"] = (
            round((forecast_72h / avg - 1) * 100) if forecast_72h is not None and avg else None
        )
        return hist, "cached"
    try:
        today = datetime.now(tz=COLOMBO_TZ).date()
        hist = _fetch_history(entry["lat"], entry["lon"], today, forecast_72h)
        with _cache_lock:
            _history_cache[ds_id] = (now, hist)
        return hist, "live"
    except WeatherProviderError as exc:
        logger.warning("Historical weather unavailable for %s: %s", ds_id, exc)
        return None, "unavailable"


def build_weather_payload(ds_id: str, include_history: bool = True) -> dict:
    """Assemble the GET /api/weather/{ds_id} data object."""
    catalog, coord_source = ds_catalog()
    entry = catalog[ds_id]
    forecast, source, age_s = get_forecast(ds_id)
    hourly = forecast.get("hourly_72h", [])
    totals_72 = rain_totals(hourly, 72)
    totals_48 = rain_totals(hourly, 48)
    history, history_source = (get_history(ds_id, totals_72["rain_mm"]) if include_history else (None, "skipped"))
    assessment = risk.assess_forecast(ds_id, forecast, source, age_s, history)
    return {
        "ds_id": ds_id,
        "district": entry.get("district"),
        "name_en": entry.get("name_en"),
        "name_si": entry.get("name_si"),
        "name_ta": entry.get("name_ta"),
        "source": source,
        "data_age_s": round(age_s) if age_s >= 0 else None,
        "coordinate_source": coord_source,
        "coordinate_dataset": "data/ds_divisions.json" if coord_source == "dataset" else DS_COORDS_SNAPSHOT_VERSION,
        "coordinates": {"lat": entry["lat"], "lon": entry["lon"]},
        "units": {"temp": "celsius", "rain": "mm", "wind": "km/h", "probability": "percent"},
        "timezone": "Asia/Colombo",
        "current": forecast.get("current"),
        "hourly_72h": hourly,
        "daily": forecast.get("daily", []),
        "rain_48h": totals_48,
        "rain_72h": totals_72,
        "forecast_coverage_hours": len(hourly),
        # The anchor is passed explicitly so a series that no longer starts at the
        # current hour cannot clear spraying.
        "spray_window_48h": spray_window_48h(hourly, current_local_hour()),
        "history_summary": history,
        "history_source": history_source,
        # The five risk fields come from the single risk boundary, computed from
        # the forecast served above. A demo simulation is never applied to this
        # public, observation-based payload.
        **assessment.as_fields(),
        "risk_detail": assessment.detail(),
    }
