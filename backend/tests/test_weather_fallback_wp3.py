"""Regression checks for raw M4 weather fallback files and offline safety.

Stage A WP-3 corrections verified here:
- Hourly temporal continuity: gaps and late starts return 503 (Codex HIGH finding).
- Expired daily forecasts are silently filtered; file remains usable.
- Raw M4 format: no invented hourly data, correct stale rejection.
"""

import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user

COLOMBO = timezone(timedelta(hours=5, minutes=30))


def raw_fallback(ds_id="KAL-BUL", age_hours=1):
    return {
        "ds_id": ds_id,
        "fetched_at": (datetime.now(timezone.utc) - timedelta(hours=age_hours)).isoformat(),
        "source": "open-meteo-fallback",
        "current": {"time": datetime.now(timezone.utc).isoformat(), "temperature_2m": 25,
                    "relative_humidity_2m": 80, "precipitation": 2, "wind_speed_10m": 8,
                    "weather_code": 3},
        "daily": {"time": [datetime.now(timezone.utc).date().isoformat()],
                  "precipitation_sum": [5], "precipitation_probability_max": [70],
                  "temperature_2m_max": [30], "temperature_2m_min": [22]},
    }


def _offline(tmp_path, monkeypatch, payload):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod
    import backend.weather_service as ws
    folder = tmp_path / "data" / "fallback"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "weather_KAL-BUL.json").write_text(json.dumps(payload), encoding="utf-8")
    monkeypatch.setattr(ws, "_fetch_forecast", lambda *_: (_ for _ in ()).throw(ws.WeatherProviderError("offline")))
    monkeypatch.setattr(ws, "_fetch_history", lambda *_: (_ for _ in ()).throw(ws.WeatherProviderError("offline")))
    return main_mod.app


def test_raw_fallback_cold_start_has_no_invented_hourly(tmp_path, monkeypatch):
    with TestClient(_offline(tmp_path, monkeypatch, raw_fallback())) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["source"] == "fallback"
    assert data["hourly_72h"] == []
    assert data["current"]["temp_c"] == 25
    assert data["daily"][0]["rain_mm"] == 5
    assert data["data_age_s"] >= 3600
    assert data["spray_window_48h"]["is_safe_now"] is False
    assert data["risk_pct"] is None and data["eta_hours"] is None


@pytest.mark.parametrize("change", [
    lambda p: p.pop("fetched_at"),
    lambda p: p.__setitem__("fetched_at", "not-a-date"),
    lambda p: p["current"].pop("temperature_2m"),
    lambda p: p["daily"]["precipitation_sum"].append(1),
    lambda p: p["current"].__setitem__("precipitation", "bad"),
    lambda p: p["current"].__setitem__("time", "2000-01-01T00:00:00+00:00"),
    lambda p: p.__setitem__("source", "unknown"),
])
def test_invalid_raw_fallback_returns_503(tmp_path, monkeypatch, change):
    payload = raw_fallback()
    change(payload)
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_excessively_stale_fallback_returns_503(tmp_path, monkeypatch):
    with TestClient(_offline(tmp_path, monkeypatch, raw_fallback(age_hours=7))) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 503


def test_undated_normalized_fallback_cannot_approve_spraying(tmp_path, monkeypatch):
    now = datetime.now(timezone.utc)
    hourly = [{"time": (now + timedelta(hours=i)).isoformat(), "rain_mm": 0,
               "rain_prob_pct": 0, "wind_kmh": 0} for i in range(72)]
    payload = {"current": {"observed_at": now.isoformat()}, "hourly_72h": hourly, "daily": []}
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_plant_doctor_rain_guard_fails_closed_on_raw_fallback(tmp_path, monkeypatch):
    app = _offline(tmp_path, monkeypatch, raw_fallback())
    import backend.ai_adapter as adapter
    monkeypatch.setattr(adapter, "diagnose", lambda *args: {
        "disease_id": "unknown", "name": "Unknown", "confidence": 0.1,
        "spray_now": True, "rain_warning": "", "treatment_steps": [], "is_fallback": True,
    })
    monkeypatch.setattr(adapter, "rain_guard_thresholds", lambda: {
        "rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0,
    })
    with TestClient(app) as client:
        farmer_id = seed_user("+94700000991", "farmer", "KAL-BUL")
        response = client.post(
            "/api/plant-doctor", headers=bearer(farmer_id, "farmer", "KAL-BUL"),
            data={"crop": "paddy", "lang": "en"},
            files={"image": ("leaf.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 64, "image/png")},
        )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["spray_now"] is False
    assert data["rain_guard"]["active"] is True
    assert data["rain_guard"]["weather_source"] == "incomplete"


# ---------------------------------------------------------------------------
# Stage A — hourly temporal continuity (Codex WP-3 HIGH finding)
# ---------------------------------------------------------------------------

def _normalized_fallback(hours_list, daily=None, age_hours=0):
    """Build a valid normalized fallback payload from an explicit hourly list."""
    now = datetime.now(COLOMBO)
    return {
        "generated_at": (datetime.now(timezone.utc) - timedelta(hours=age_hours)).isoformat(),
        "current": {"observed_at": (now - timedelta(hours=age_hours)).isoformat()},
        "hourly_72h": hours_list,
        "daily": daily if daily is not None else [],
    }


def _make_contiguous_hours(start: datetime, count: int, rain_mm=0, rain_prob_pct=0, wind_kmh=5):
    return [
        {
            "time": (start + timedelta(hours=i)).isoformat(),
            "rain_mm": rain_mm,
            "rain_prob_pct": rain_prob_pct,
            "wind_kmh": wind_kmh,
        }
        for i in range(count)
    ]


def test_normalized_hourly_gap_returns_503(tmp_path, monkeypatch):
    """A normalized fallback with a missing hour must not authorize spraying (Codex HIGH)."""
    now = datetime.now(COLOMBO)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    # 72 entries but with a 2-hour jump at position 1 (gap at current_hour+1h)
    hours = []
    for i in range(72):
        if i == 1:
            continue  # skip to create a gap
        hours.append({
            "time": (current_hour + timedelta(hours=i)).isoformat(),
            "rain_mm": 0, "rain_prob_pct": 0, "wind_kmh": 5,
        })
    payload = _normalized_fallback(hours)
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_normalized_hourly_late_start_returns_503(tmp_path, monkeypatch):
    """A normalized fallback starting more than 5 min after the current hour must be rejected."""
    now = datetime.now(COLOMBO)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    late_start = current_hour + timedelta(hours=2)
    hours = _make_contiguous_hours(late_start, 72)
    payload = _normalized_fallback(hours)
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_normalized_contiguous_hours_pass_and_spray_evaluates(tmp_path, monkeypatch):
    """A fully contiguous normalized fallback with >= 48 hours is accepted."""
    now = datetime.now(COLOMBO)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    hours = _make_contiguous_hours(current_hour, 72)
    payload = _normalized_fallback(hours)
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["source"] == "fallback"
    assert len(data["hourly_72h"]) == 72


# ---------------------------------------------------------------------------
# Stage A — expired daily forecast filtering (Codex WP-3 MEDIUM finding)
# ---------------------------------------------------------------------------

def test_normalized_expired_daily_entries_are_filtered(tmp_path, monkeypatch):
    """Expired daily entries are silently dropped; the file remains usable."""
    now = datetime.now(COLOMBO)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    today_str = now.date().isoformat()
    yesterday_str = (now.date() - timedelta(days=1)).isoformat()
    daily = [
        {"date": yesterday_str, "rain_mm": 10.0, "rain_prob_max_pct": 60,
         "temp_max_c": 30.0, "temp_min_c": 22.0},
        {"date": today_str, "rain_mm": 5.0, "rain_prob_max_pct": 30,
         "temp_max_c": 29.0, "temp_min_c": 21.0},
    ]
    hours = _make_contiguous_hours(current_hour, 72)
    payload = _normalized_fallback(hours, daily=daily)
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["source"] == "fallback"
    # Expired yesterday entry must be dropped; today is kept.
    dates = [d["date"] for d in data["daily"]]
    assert yesterday_str not in dates
    assert today_str in dates


def test_raw_fallback_expired_daily_entries_are_filtered(tmp_path, monkeypatch):
    """Expired daily entries in a raw M4 file are dropped; file is still usable."""
    now = datetime.now(COLOMBO)
    today_str = now.date().isoformat()
    yesterday_str = (now.date() - timedelta(days=1)).isoformat()
    payload = raw_fallback()
    # Override daily to include yesterday and today
    payload["daily"] = {
        "time": [yesterday_str, today_str],
        "precipitation_sum": [5, 3],
        "precipitation_probability_max": [60, 40],
        "temperature_2m_max": [31, 30],
        "temperature_2m_min": [23, 22],
    }
    with TestClient(_offline(tmp_path, monkeypatch, payload)) as client:
        response = client.get("/api/weather/KAL-BUL")
    assert response.status_code == 200
    data = response.json()["data"]
    dates = [d["date"] for d in data["daily"]]
    assert yesterday_str not in dates
    assert today_str in dates


# ---------------------------------------------------------------------------
# Stage A — parse_forecast contiguity (all weather sources)
# ---------------------------------------------------------------------------

def test_parse_forecast_with_gap_raises_provider_error(monkeypatch):
    """parse_forecast must reject a provider payload with hourly gaps."""
    from datetime import datetime, timedelta, timezone
    from backend.weather_service import parse_forecast, WeatherProviderError, COLOMBO_TZ

    now = datetime.now(tz=COLOMBO_TZ)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    # Build 96 hourly entries starting at midnight with a gap at hour index = current_hour+1
    start = current_hour
    times = []
    for i in range(96):
        if i == 1:
            continue  # introduce gap
        times.append((start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M"))

    payload = {
        "utc_offset_seconds": 19800,
        "hourly_units": {"temperature_2m": "°C", "relative_humidity_2m": "%",
                         "precipitation": "mm", "precipitation_probability": "%",
                         "wind_speed_10m": "km/h"},
        "current": {"time": start.strftime("%Y-%m-%dT%H:%M"), "temperature_2m": 27.0,
                    "relative_humidity_2m": 80, "precipitation": 0.0,
                    "weather_code": 3, "wind_speed_10m": 9.0},
        "hourly": {
            "time": times,
            "temperature_2m": [26.0] * len(times),
            "relative_humidity_2m": [80] * len(times),
            "precipitation": [0.0] * len(times),
            "precipitation_probability": [10] * len(times),
            "wind_speed_10m": [5.0] * len(times),
        },
        "daily": {
            "time": [start.date().isoformat()],
            "precipitation_sum": [0.0],
            "precipitation_probability_max": [10],
            "temperature_2m_max": [30.0],
            "temperature_2m_min": [22.0],
        },
    }
    with pytest.raises(WeatherProviderError, match="gap"):
        parse_forecast(payload, now=now)


def test_all_twelve_pinned_m4_files_are_schema_compatible(tmp_path, monkeypatch):
    source = os.getenv("NOVA_M4_FALLBACK_DIR")
    if not source:
        pytest.skip("set NOVA_M4_FALLBACK_DIR to the pinned M4 fallback directory")
    reload_backend(monkeypatch, tmp_path)
    import backend.weather_service as ws
    from backend.constants import VALID_DS_IDS
    folder = tmp_path / "data" / "fallback"
    folder.mkdir(parents=True, exist_ok=True)
    # This test checks the pinned files' schema; live freshness is tested separately.
    monkeypatch.setattr(ws, "STALE_TTL_S", 10**9)
    for ds_id in sorted(VALID_DS_IDS):
        source_file = Path(source) / f"weather_{ds_id}.json"
        assert source_file.is_file(), ds_id
        (folder / source_file.name).write_bytes(source_file.read_bytes())
        raw = json.loads(source_file.read_text(encoding="utf-8"))
        pinned = raw.get("data", raw)
        # Evaluate each file as of its own timestamp so the result does not depend on today.
        made = datetime.fromisoformat(pinned.get("generated_at") or pinned.get("fetched_at"))

        class PinnedClock(datetime):
            @classmethod
            def now(cls, tz=None):
                return made.astimezone(tz) if tz else made.replace(tzinfo=None)

        monkeypatch.setattr(ws, "datetime", PinnedClock)
        result = ws._load_fallback_file(ds_id)
        monkeypatch.setattr(ws, "datetime", datetime)
        assert result is not None, ds_id
        # M4 ships either the raw format (no hourly series) or the normalized 72h format.
        if "hourly_72h" not in pinned:
            assert result["hourly_72h"] == [], ds_id
        else:
            first = made.astimezone(ws.COLOMBO_TZ).replace(minute=0, second=0, microsecond=0)
            expected = [h for h in pinned["hourly_72h"] if datetime.fromisoformat(h["time"]) >= first]
            assert len(expected) >= 48, ds_id
            assert result["hourly_72h"] == expected, ds_id
