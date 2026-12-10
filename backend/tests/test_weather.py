"""Weather: provider validation, cache states, coordinates, spray window, history."""

import json
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import reload_backend

COLOMBO = timezone(timedelta(hours=5, minutes=30))


def forecast_payload(hours=96, rain=0.0, prob=10, wind=5.0, start=None):
    start = start or datetime.now(tz=COLOMBO).replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=None)
    times = [(start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(hours)]
    days = sorted({t[:10] for t in times})
    return {
        "utc_offset_seconds": 19800,
        "hourly_units": {"temperature_2m": "°C", "relative_humidity_2m": "%", "precipitation": "mm",
                         "precipitation_probability": "%", "wind_speed_10m": "km/h"},
        "current": {"time": times[0], "temperature_2m": 27.1, "relative_humidity_2m": 80,
                    "precipitation": 0.0, "weather_code": 3, "wind_speed_10m": 9.0},
        "hourly": {
            "time": times,
            "temperature_2m": [26.0] * hours,
            "relative_humidity_2m": [80] * hours,
            "precipitation": [rain] * hours,
            "precipitation_probability": [prob] * hours,
            "wind_speed_10m": [wind] * hours,
        },
        "daily": {
            "time": days,
            "precipitation_sum": [rain * 24] * len(days),
            "precipitation_probability_max": [prob] * len(days),
            "temperature_2m_max": [30.0] * len(days),
            "temperature_2m_min": [22.0] * len(days),
        },
    }


def archive_payload(daily_rain=10.0, years=10):
    today = datetime.now(tz=COLOMBO).date()
    start = date(today.year - years, 1, 1)
    end = date(today.year - 1, 12, 31)
    days = [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
    return {"daily": {"time": days, "precipitation_sum": [daily_rain] * len(days)}}


@pytest.fixture
def app(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    calls = {"forecast": 0, "archive": 0}
    behaviour = {"forecast": forecast_payload(), "archive": archive_payload()}

    def fake_get(url, params):
        key = "archive" if "archive" in url else "forecast"
        calls[key] += 1
        value = behaviour[key]
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(ws, "_http_get", fake_get)
    with TestClient(main_mod.app) as c:
        yield c, ws, behaviour, calls, tmp_path


def test_unknown_ds_returns_404(app):
    c, *_ = app
    r = c.get("/api/weather/COL-COL")
    assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_FOUND"


def test_live_then_cached_with_required_fields(app):
    c, ws, behaviour, calls, _ = app
    r = c.get("/api/weather/KAL-BUL")
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["source"] == "live"
    assert len(d["hourly_72h"]) == 72
    assert set(d["hourly_72h"][0]) == {"time", "temp_c", "humidity_pct", "rain_mm", "rain_prob_pct", "wind_kmh"}
    assert d["hourly_72h"][0]["time"].endswith("+05:30")
    assert set(d["current"]) >= {"observed_at", "temp_c", "humidity_pct", "rain_mm", "wind_kmh", "weather_code"}
    assert d["daily"] and set(d["daily"][0]) == {"date", "rain_mm", "rain_prob_max_pct", "temp_max_c", "temp_min_c"}
    # Fixture: no rain, low probability -> the drought rule at its 85 ceiling.
    assert (d["risk_status"], d["hazard"], d["risk_pct"], d["eta_hours"]) == ("computed", "drought", 85, 24)
    assert d["risk_detail"]["inputs"]["rain_72h_sum"] == 0.0
    assert d["history_source"] == "live"
    assert d["history_summary"]["years_analyzed"] == 10
    assert d["history_summary"]["historical_72h_avg_rain_mm"] == 30.0
    r2 = c.get("/api/weather/KAL-BUL")
    assert r2.json()["data"]["source"] == "cached"
    assert calls["forecast"] == 1 and calls["archive"] == 1


def test_snapshot_coordinates_labelled_when_dataset_missing(app):
    c, *_ = app
    d = c.get("/api/weather/KAL-BUL").json()["data"]
    assert d["coordinate_source"] == "dataset_snapshot"
    assert d["coordinates"] == {"lat": 6.6525, "lon": 80.1776}


def test_dataset_coordinates_used_when_valid(app):
    c, ws, _, _, tmp_path = app
    from backend.constants import DS_COORDS_SNAPSHOT

    entries = [{"ds_id": k, "lat": v[0], "lon": v[1], "name_en": k} for k, v in DS_COORDS_SNAPSHOT.items()]
    entries[0]["lat"] = 6.7
    (tmp_path / "data" / "ds_divisions.json").write_text(json.dumps({"ds_divisions": entries}), encoding="utf-8")
    ws.clear_caches()
    d = c.get(f"/api/weather/{entries[0]['ds_id']}").json()["data"]
    assert d["coordinate_source"] == "dataset"
    assert d["coordinates"]["lat"] == 6.7


@pytest.mark.parametrize("bad", [
    {"ds_divisions": [{"ds_id": "KAL-BUL", "lat": "6.6", "lon": 80.1}]},
    {"ds_divisions": [{"ds_id": "KAL-BUL", "lat": 51.5, "lon": -0.1}]},
    {"KAL-BUL": {"latitude": 6.6, "longitude": 80.1}},
    "not json",
])
def test_malformed_dataset_falls_back_to_snapshot(app, bad):
    c, ws, _, _, tmp_path = app
    text = bad if isinstance(bad, str) else json.dumps(bad)
    (tmp_path / "data" / "ds_divisions.json").write_text(text, encoding="utf-8")
    ws.clear_caches()
    assert c.get("/api/weather/KAL-BUL").json()["data"]["coordinate_source"] == "dataset_snapshot"


def test_stale_served_when_provider_fails(app, monkeypatch):
    c, ws, behaviour, _, _ = app
    assert c.get("/api/weather/KAL-AGA").json()["data"]["source"] == "live"
    monkeypatch.setattr(ws, "FRESH_TTL_S", -1)
    behaviour["forecast"] = RuntimeError("down")
    d = c.get("/api/weather/KAL-AGA").json()["data"]
    assert d["source"] == "stale"


def test_fallback_file_then_503(app):
    c, ws, behaviour, calls, tmp_path = app
    behaviour["forecast"] = RuntimeError("down")
    r = c.get("/api/weather/ANU-THA")
    assert r.status_code == 503 and r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
    assert calls["forecast"] == 2  # bounded retries

    fb_dir = tmp_path / "data" / "fallback"
    fb_dir.mkdir()
    fresh_start = datetime.now(tz=COLOMBO).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    parsed = ws.parse_forecast(forecast_payload(start=fresh_start))
    (fb_dir / "weather_ANU-THA.json").write_text(
        json.dumps({"source": "fallback", "generated_at": datetime.now(timezone.utc).isoformat(), **parsed}),
        encoding="utf-8",
    )
    d = c.get("/api/weather/ANU-THA").json()["data"]
    assert d["source"] == "fallback"


@pytest.mark.parametrize("mutate", [
    lambda p: p["hourly"]["precipitation"].pop(),                            # misaligned
    lambda p: p["hourly"].__setitem__("wind_speed_10m", ["fast"] * 96),     # wrong type
    lambda p: p["hourly_units"].__setitem__("precipitation", "inch"),       # wrong unit
    lambda p: p["hourly"]["precipitation_probability"].__setitem__(5, 250),  # implausible
    lambda p: p.pop("current"),
    lambda p: p.__setitem__("utc_offset_seconds", "x"),
])
def test_malformed_provider_payload_is_rejected(app, mutate):
    c, ws, behaviour, _, _ = app
    payload = forecast_payload()
    mutate(payload)
    behaviour["forecast"] = payload
    r = c.get("/api/weather/NUE-NUE")
    assert r.status_code == 503  # never served as live


def test_history_failure_does_not_break_forecast(app):
    c, ws, behaviour, _, _ = app
    behaviour["archive"] = RuntimeError("archive down")
    d = c.get("/api/weather/NUE-KOT").json()["data"]
    assert d["source"] == "live" and d["history_summary"] is None and d["history_source"] == "unavailable"


def test_history_anomaly_formula_matches_m4_mock():
    """M4 mock: forecast 150.2 vs avg 48.5 -> anomaly_pct 210."""
    from backend.weather_service import compute_history

    today = date(2026, 12, 6)
    days, sums = [], []
    d = date(2016, 1, 1)
    while d <= date(2025, 12, 31):
        days.append(d.isoformat())
        sums.append(48.5 / 3)
        d += timedelta(days=1)
    hist = compute_history({"daily": {"time": days, "precipitation_sum": sums}}, today, 150.2)
    assert hist["historical_72h_avg_rain_mm"] == 48.5
    assert hist["anomaly_pct"] == 210


def test_spray_window_matches_m4_mock_rule():
    """Replays data/mock/weather_KAL-BUL.json (M4): safe window 2026-12-08 06:00-13:00."""
    from backend.weather_service import spray_window_48h

    start = datetime(2026, 12, 6, 16, tzinfo=COLOMBO)
    hours = []
    for i in range(48):
        t = start + timedelta(hours=i)
        dry_window = t.date() == date(2026, 12, 8) and 6 <= t.hour <= 12
        hours.append({"time": t.isoformat(), "rain_mm": 0.0 if dry_window else 1.0,
                      "rain_prob_pct": 12 if dry_window else 60, "wind_kmh": 9.0})
    w = spray_window_48h(hours)
    assert w["is_safe_now"] is False
    assert w["next_safe_start"] == "2026-12-08T06:00:00+05:30"
    assert w["next_safe_end"] == "2026-12-08T13:00:00+05:30"


def test_spray_window_requires_three_hours_and_daylight():
    from backend.weather_service import spray_window_48h

    start = datetime(2026, 12, 7, 2, tzinfo=COLOMBO)
    hours = [{"time": (start + timedelta(hours=i)).isoformat(), "rain_mm": 0.0,
              "rain_prob_pct": 5, "wind_kmh": 5.0 if i not in (6,) else 20.0} for i in range(48)]
    # 02:00-05:00 dry but dark; 06:00-07:00 only 2 hours before windy 08:00.
    w = spray_window_48h(hours)
    assert w["next_safe_start"] == "2026-12-07T09:00:00+05:30"
    assert w["next_safe_end"] == "2026-12-07T18:00:00+05:30"


def test_rain_totals_report_missing_values():
    from backend.weather_service import rain_totals

    hours = [{"rain_mm": 1.0, "rain_prob_pct": 40}] * 47 + [{"rain_mm": None, "rain_prob_pct": None}]
    t = rain_totals(hours, 48)
    assert t == {"hours": 48, "rain_mm": 47.0, "max_rain_prob_pct": 40, "missing_values": 2}
