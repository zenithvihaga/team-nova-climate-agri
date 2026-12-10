#!/usr/bin/env python3
"""Fetch genuine live Open-Meteo forecasts for all 12 pilot DS divisions.

Writes normalized fallback payloads under data/fallback/weather_{ds_id}.json
compatible with backend/weather_service.py (_load_fallback_file):
  - ds_id, district, name_en, coordinates, timezone ("Asia/Colombo")
  - generated_at (UTC ISO) & fetched_at (+05:30 ISO)
  - source: "fallback"
  - current: {observed_at (+05:30), temp_c, humidity_pct, rain_mm, wind_kmh, weather_code, condition}
  - hourly_72h: 72 contiguous hourly entries starting at current Colombo hour
  - daily: 4-day daily forecast entries
"""

from __future__ import annotations

import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent
DS_FILE = DATA_DIR / "ds_divisions.json"
OUT_DIR = DATA_DIR / "fallback"
COLOMBO_TZ = timezone(timedelta(hours=5, minutes=30))

WMO_CONDITIONS = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
    80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
}


def load_divisions(path: Path) -> list[dict]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    items = raw.get("ds_divisions") if isinstance(raw, dict) else raw
    if not isinstance(items, list) or len(items) != 12:
        raise ValueError(f"Expected 12 DS divisions in {path}")
    return items


def fetch_open_meteo(lat: float, lon: float) -> dict:
    params = urllib.parse.urlencode({
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m",
        "daily": "precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min",
        "forecast_days": 5,
        "timezone": "Asia/Colombo",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
        "temperature_unit": "celsius",
    })
    url = f"https://api.open-meteo.com/v1/forecast?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "TeamNova-AgriBot/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _local_iso(raw_time: str, offset_s: int) -> str:
    dt = datetime.fromisoformat(raw_time)
    if dt.tzinfo is not None:
        return dt.astimezone(timezone(timedelta(seconds=offset_s))).isoformat()
    return dt.replace(tzinfo=timezone(timedelta(seconds=offset_s))).isoformat()


def normalize_payload(div: dict, raw: dict, fetched_utc: datetime) -> dict:
    offset_s = int(raw.get("utc_offset_seconds", 19800))
    tz = timezone(timedelta(seconds=offset_s))
    now_local = fetched_utc.astimezone(tz)
    current_hour = now_local.replace(minute=0, second=0, microsecond=0)

    cur = raw["current"]
    wmo = cur.get("weather_code")
    current_out = {
        "observed_at": _local_iso(cur["time"], offset_s),
        "temp_c": cur["temperature_2m"],
        "humidity_pct": cur["relative_humidity_2m"],
        "rain_mm": cur["precipitation"],
        "wind_kmh": cur["wind_speed_10m"],
        "weather_code": wmo,
        "condition": WMO_CONDITIONS.get(wmo, "Unknown") if wmo is not None else None,
    }

    h = raw["hourly"]
    times = h["time"]
    hourly_all = []
    for i, t in enumerate(times):
        t_iso = _local_iso(t, offset_s)
        if datetime.fromisoformat(t_iso) >= current_hour:
            hourly_all.append({
                "time": t_iso,
                "temp_c": h["temperature_2m"][i],
                "humidity_pct": h["relative_humidity_2m"][i],
                "rain_mm": h["precipitation"][i],
                "rain_prob_pct": h["precipitation_probability"][i],
                "wind_kmh": h["wind_speed_10m"][i],
            })
    # Keep 78 contiguous future hours so even near the end of the 6h freshness window
    # at least 72 contiguous hours remain available for Rain Guard & spray_window_48h.
    hourly_out = hourly_all[:78]
    if len(hourly_out) < 72:
        raise ValueError(f"Expected >= 72 future hours for {div['ds_id']}, got {len(hourly_out)}")

    d = raw["daily"]
    local_today = now_local.date()
    daily_out = []
    for i, day_str in enumerate(d["time"]):
        if datetime.fromisoformat(day_str).date() >= local_today:
            daily_out.append({
                "date": day_str,
                "rain_mm": d["precipitation_sum"][i],
                "rain_prob_max_pct": d["precipitation_probability_max"][i],
                "temp_max_c": d["temperature_2m_max"][i],
                "temp_min_c": d["temperature_2m_min"][i],
            })

    return {
        "ds_id": div["ds_id"],
        "district": div["district"],
        "name_en": div["name_en"],
        "coordinates": {"lat": div["lat"], "lon": div["lon"]},
        "timezone": "Asia/Colombo",
        "units": {"temp": "celsius", "rain": "mm", "wind": "km/h", "probability": "percent"},
        "generated_at": fetched_utc.isoformat(),
        "fetched_at": now_local.isoformat(),
        "source": "fallback",
        "current": current_out,
        "hourly_72h": hourly_out,
        "daily": daily_out,
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    divisions = load_divisions(DS_FILE)
    for idx, div in enumerate(divisions):
        ds_id = div["ds_id"]
        fetched_utc = datetime.now(timezone.utc)
        raw = fetch_open_meteo(div["lat"], div["lon"])
        payload = normalize_payload(div, raw, fetched_utc)
        out_path = OUT_DIR / f"weather_{ds_id}.json"
        out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(
            f"[OK] {ds_id} -> {out_path.name} "
            f"(obs={payload['current']['observed_at']}, hours={len(payload['hourly_72h'])}, "
            f"temp={payload['current']['temp_c']}C, rain={payload['current']['rain_mm']}mm)"
        )
        if idx + 1 < len(divisions):
            time.sleep(0.25)
    print(f"Done: refreshed {len(divisions)} fallback weather files.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
