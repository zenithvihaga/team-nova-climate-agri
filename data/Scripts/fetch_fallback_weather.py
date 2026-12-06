import json
import os
import urllib.request
from datetime import datetime, timezone

DS_FILE = "data/ds_divisions.json"
OUT_DIR = "data/fallback"


def load_divisions(path: str) -> list[dict]:
    with open(path, "r", encoding="utf-8") as f:
        raw = json.load(f)

    if isinstance(raw, dict):
        items = raw.get("ds_divisions") or raw.get("divisions") or raw
    else:
        items = raw

    divisions = []
    if isinstance(items, dict):
        for ds_id, info in items.items():
            entry = dict(info) if isinstance(info, dict) else {"name": str(info)}
            entry.setdefault("ds_id", ds_id)
            divisions.append(entry)
    elif isinstance(items, list):
        for info in items:
            entry = dict(info)
            if "ds_id" not in entry and "id" in entry:
                entry["ds_id"] = entry["id"]
            divisions.append(entry)

    return divisions


def fetch_open_meteo(lat: float, lon: float) -> dict:
    url = (
        f"https://api.open-meteo.com/v1/forecast?"
        f"latitude={lat}&longitude={lon}"
        f"&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m"
        f"&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max"
        f"&timezone=Asia%2FColombo&forecast_days=7"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "TeamNova-AgriBot/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    for old_file in os.listdir(OUT_DIR):
        if old_file.endswith(".json"):
            os.remove(os.path.join(OUT_DIR, old_file))

    divisions = load_divisions(DS_FILE)
    fetched_at = datetime.now(timezone.utc).isoformat()

    for div in divisions:
        ds_id = div.get("ds_id")
        lat = div.get("lat") if div.get("lat") is not None else div.get("latitude")
        lon = div.get("lon") if div.get("lon") is not None else div.get("longitude")

        if not ds_id or lat is None or lon is None:
            print(f"[SKIP] Missing id/coordinates in entry: {div}")
            continue

        weather_raw = fetch_open_meteo(lat, lon)
        payload = {
            "ds_id": ds_id,
            "name": div.get("name_en") or div.get("name") or ds_id,
            "latitude": lat,
            "longitude": lon,
            "fetched_at": fetched_at,
            "source": "open-meteo-fallback",
            "current": weather_raw.get("current", {}),
            "daily": weather_raw.get("daily", {}),
        }

        out_path = os.path.join(OUT_DIR, f"weather_{ds_id}.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2, ensure_ascii=False)

        print(f"[OK] Saved {out_path}")

    print(f"\nDone! Generated {len(divisions)} fallback weather files in {OUT_DIR}/")


if __name__ == "__main__":
    main()