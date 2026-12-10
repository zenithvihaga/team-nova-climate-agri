#!/usr/bin/env python3
"""Team Nova data validator (Member 4).

Run before every commit:
    python data/scripts/validate_data.py

Exit code 0 = all checks pass (warnings allowed), 1 = at least one error.
Uses only the Python standard library.

Day 2 (v3, aligned with M2 backend routes): also checks sample_farmers.json, rescue_plans.json,
supply_demand.json and flood_scenario.json (joins, SMS limits, geo-filter leak,
impact maths vs backend/impact.py).
"""
import json
import re
import sys
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent

EXPECTED_DS = {
    "KAL-BUL": "Kalutara", "KAL-AGA": "Kalutara", "KAL-PAL": "Kalutara", "KAL-BER": "Kalutara",
    "ANU-NUW": "Anuradhapura", "ANU-KEK": "Anuradhapura", "ANU-THA": "Anuradhapura", "ANU-MED": "Anuradhapura",
    "NUE-NUE": "Nuwara Eliya", "NUE-WAL": "Nuwara Eliya", "NUE-HAN": "Nuwara Eliya", "NUE-KOT": "Nuwara Eliya",
}
# Keys required by Document 04, Section 3
DS_REQUIRED_KEYS = ["ds_id", "district", "name_si", "name_ta", "name_en", "lat", "lon", "soil_zone", "officer_code"]
FARMER_REQUIRED_KEYS = ["farmer_id", "name", "phone", "ds_id", "lang", "mode", "plots"]
PLOT_REQUIRED_KEYS = ["crop", "acres", "stage"]
CORE_CROPS = {"paddy", "chilli", "tomato", "carrot", "potato"}
KNOWN_MISSPELLINGS = {"chili": "chilli", "chillie": "chilli", "rice": "paddy"}

# Rough bounding boxes (lat_min, lat_max, lon_min, lon_max)
SRI_LANKA_BBOX = (5.85, 9.85, 79.5, 81.9)
DISTRICT_BBOX = {
    "Kalutara": (6.25, 6.80, 79.85, 80.40),
    "Anuradhapura": (7.85, 8.95, 79.95, 81.00),
    "Nuwara Eliya": (6.75, 7.30, 80.45, 81.05),
}
SOIL_ZONE_RE = re.compile(r"^(WL|WM|WU|IL|IM|IU|DL)[0-9][a-f]?$")
SNAKE_RE = re.compile(r"^[a-z][a-z0-9]*(_[a-z0-9]+)*$")
DS_ID_RE = re.compile(r"^[A-Z]{3}-[A-Z]{3}$")
# Synthetic demo phones: +94 70 000 00NN (NN = 00-99). Valid Sri Lankan length (+94 + 9 digits).
# The old pattern +9470000000\d{1,2} rejected +94700000010..15 and allowed a 13-char number.
SYNTHETIC_PHONE_RE = re.compile(r"^\+947000000\d{2}$")

errors, warnings = [], []


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def load(path):
    try:
        raw = path.read_bytes()
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        err(f"{path.relative_to(DATA_DIR)}: not valid UTF-8 ({e})")
        return None
    if text.startswith("﻿"):
        warn(f"{path.relative_to(DATA_DIR)}: has a UTF-8 BOM; save without BOM")
        text = text[1:]
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        err(f"{path.relative_to(DATA_DIR)}: invalid JSON at line {e.lineno} col {e.colno}: {e.msg}")
        return None


def check_snake(obj, where):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if not SNAKE_RE.match(k):
                err(f"{where}: key '{k}' is not snake_case")
            check_snake(v, f"{where}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            check_snake(v, f"{where}[{i}]")


def in_box(lat, lon, box):
    return box[0] <= lat <= box[1] and box[2] <= lon <= box[3]


def check_ds_divisions(doc):
    f = "ds_divisions.json"
    items = doc.get("ds_divisions") if isinstance(doc, dict) else None
    if not isinstance(items, list):
        err(f"{f}: top-level 'ds_divisions' list missing")
        return
    seen = set()
    for i, d in enumerate(items):
        ds_id = d.get("ds_id", f"#{i}")
        tag = f"{f}[{ds_id}]"
        for k in DS_REQUIRED_KEYS:
            if k not in d or d[k] in ("", None):
                err(f"{tag}: missing required key '{k}' (Document 04 Section 3)")
        if not DS_ID_RE.match(str(ds_id)):
            err(f"{tag}: ds_id must look like 'KAL-BUL'")
        if ds_id in seen:
            err(f"{tag}: duplicate ds_id")
        seen.add(ds_id)
        if ds_id in EXPECTED_DS and d.get("district") != EXPECTED_DS[ds_id]:
            err(f"{tag}: district '{d.get('district')}' should be '{EXPECTED_DS[ds_id]}'")
        lat, lon = d.get("lat"), d.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            err(f"{tag}: lat/lon must be numbers")
        else:
            if not in_box(lat, lon, SRI_LANKA_BBOX):
                err(f"{tag}: lat/lon ({lat}, {lon}) is outside Sri Lanka")
            box = DISTRICT_BBOX.get(d.get("district"))
            if box and not in_box(lat, lon, box):
                err(f"{tag}: lat/lon ({lat}, {lon}) is outside {d.get('district')} district")
        code = d.get("officer_code")
        if code is not None and code != f"AGRI-{ds_id}-2026":
            err(f"{tag}: officer_code '{code}' should be 'AGRI-{ds_id}-2026'")
        zone = d.get("soil_zone")
        if zone is not None and not SOIL_ZONE_RE.match(str(zone)):
            err(f"{tag}: soil_zone '{zone}' is not a DOA agro-ecological zone code (e.g. WL1a, DL1b, WU3)")
        if d.get("soil_zone_confidence") == "needs_check":
            warn(f"{tag}: soil_zone '{zone}' still marked needs_check")
        for c in d.get("main_crops", []):
            if c in KNOWN_MISSPELLINGS:
                err(f"{tag}: crop id '{c}' should be '{KNOWN_MISSPELLINGS[c]}'")
            elif not SNAKE_RE.match(c):
                err(f"{tag}: crop id '{c}' must be lowercase snake_case")
        cc = d.get("core_crops")
        if cc is not None and set(cc) - CORE_CROPS:
            err(f"{tag}: core_crops may only contain {sorted(CORE_CROPS)}")
        for name_key in ("name_si", "district_si"):
            v = d.get(name_key)
            if v and not re.search(r"[඀-෿]", v):
                err(f"{tag}: {name_key} has no Sinhala characters")
        for name_key in ("name_ta", "district_ta"):
            v = d.get(name_key)
            if v and not re.search(r"[஀-௿]", v):
                err(f"{tag}: {name_key} has no Tamil characters")
    missing = set(EXPECTED_DS) - seen
    extra = seen - set(EXPECTED_DS)
    if missing:
        err(f"{f}: missing ds_id(s): {sorted(missing)}")
    if extra:
        err(f"{f}: unexpected ds_id(s) outside the 12-DS pilot: {sorted(extra)}")
    if len(items) != 12:
        err(f"{f}: expected 12 DS divisions, found {len(items)}")


STAGES = {"land_prep", "seedling", "tillering", "vegetative", "flowering", "grain_filling",
          "fruiting", "tuber_bulking", "maturity", "harvest_ready"}
MODES = {"BEGINNER", "ACTIVE", "EXPLORE"}
SI_RE = re.compile(r"[\u0D80-\u0DFF]")
TA_RE = re.compile(r"[\u0B80-\u0BFF]")


def check_sample_farmers(doc, ctx):
    f = "sample_farmers.json"
    if not isinstance(doc, dict) or doc.get("demo_data") is not True:
        err(f"{f}: top level must contain \"demo_data\": true")
    farmers = doc.get("farmers") if isinstance(doc, dict) else doc
    if not isinstance(farmers, list):
        err(f"{f}: farmer list not found (expected key 'farmers')")
        return {}
    if len(farmers) != 24:
        warn(f"{f}: expected 24 farmers (2 per DS x 12 DS), found {len(farmers)}")
    ids, phones, plot_ids, by_id = set(), set(), set(), {}
    for i, fm in enumerate(farmers):
        tag = f"{f}[{fm.get('farmer_id', i)}]"
        for k in FARMER_REQUIRED_KEYS:
            if k not in fm:
                err(f"{tag}: missing key '{k}'")
        if fm.get("farmer_id") in ids:
            err(f"{tag}: duplicate farmer_id")
        ids.add(fm.get("farmer_id"))
        by_id[fm.get("farmer_id")] = fm
        ds_id = fm.get("ds_id")
        d = ctx["ds"].get(ds_id)
        if ds_id not in EXPECTED_DS:
            err(f"{tag}: ds_id '{ds_id}' is not one of the 12 pilot DS")
        if "district" in fm and ds_id in EXPECTED_DS and fm["district"] != EXPECTED_DS[ds_id]:
            err(f"{tag}: district '{fm['district']}' should be '{EXPECTED_DS[ds_id]}'")
        phone = str(fm.get("phone", ""))
        if not SYNTHETIC_PHONE_RE.match(phone):
            err(f"{tag}: phone '{phone[:5]}...' is not synthetic (+947000000NN). Put real team numbers in .env only")
        if phone in phones:
            err(f"{tag}: duplicate phone")
        phones.add(phone)
        if fm.get("lang") not in LANGS:
            err(f"{tag}: lang '{fm.get('lang')}' must be one of {sorted(LANGS)}")
        if "mode" in fm and fm["mode"] not in MODES:
            err(f"{tag}: mode '{fm['mode']}' must be one of {sorted(MODES)}")
        if fm.get("name_si") and not SI_RE.search(fm["name_si"]):
            err(f"{tag}: name_si has no Sinhala characters")
        if fm.get("name_ta") and not TA_RE.search(fm["name_ta"]):
            err(f"{tag}: name_ta has no Tamil characters")
        if d and fm.get("gn_name") and fm["gn_name"] not in d.get("gn_samples", []):
            warn(f"{tag}: gn_name '{fm['gn_name']}' not in {ds_id} gn_samples")
        plots = fm.get("plots", [])
        if not isinstance(plots, list) or not plots:
            err(f"{tag}: plots must be a non-empty list")
            plots = []
        for j, pl in enumerate(plots):
            ptag = f"{tag}.plots[{j}]"
            for k in PLOT_REQUIRED_KEYS:
                if k not in pl:
                    err(f"{ptag}: missing key '{k}'")
            crop = pl.get("crop")
            if crop in KNOWN_MISSPELLINGS:
                err(f"{ptag}: crop '{crop}' should be '{KNOWN_MISSPELLINGS[crop]}'")
            elif crop not in ctx["crop_ids"]:
                err(f"{ptag}: crop '{crop}' not in crops.json")
            elif d and crop not in d.get("core_crops", []):
                warn(f"{ptag}: crop '{crop}' is not a core crop of {ds_id}")
            if not is_num(pl.get("acres")) or pl["acres"] <= 0:
                err(f"{ptag}: acres must be a positive number")
            if pl.get("stage") not in STAGES:
                err(f"{ptag}: stage '{pl.get('stage')}' not in {sorted(STAGES)}")
            pid = pl.get("plot_id")
            if pid is not None:
                if pid in plot_ids:
                    err(f"{ptag}: duplicate plot_id '{pid}'")
                plot_ids.add(pid)
        if "total_acres" in fm and plots and all(is_num(pl.get("acres")) for pl in plots):
            if abs(fm["total_acres"] - sum(pl["acres"] for pl in plots)) > 1e-6:
                err(f"{tag}: total_acres {fm['total_acres']} != sum of plot acres")
    covered = {fm.get("ds_id") for fm in farmers}
    if set(EXPECTED_DS) - covered:
        warn(f"{f}: no demo farmer in DS {sorted(set(EXPECTED_DS) - covered)}")
    per_district = {}
    for fm in farmers:
        dist = EXPECTED_DS.get(fm.get("ds_id"))
        per_district[dist] = per_district.get(dist, 0) + 1
    if len(farmers) == 24 and any(per_district.get(d, 0) != 8 for d in set(EXPECTED_DS.values())):
        warn(f"{f}: expected 8 farmers per district, found {per_district}")
    # Cross-check backend/manage.py DEMO_FARMERS (phone, ds_id) seed, when present.
    seed = DATA_DIR.parent / "backend" / "manage.py"
    if seed.exists():
        import ast
        try:
            for node in ast.parse(seed.read_text(encoding="utf-8")).body:
                if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "DEMO_FARMERS":
                    by_phone = {fm.get("phone"): fm for fm in farmers}
                    for phone, s_ds in ast.literal_eval(node.value):
                        fm = by_phone.get(phone)
                        if fm is None:
                            warn(f"{f}: backend/manage.py seeds {phone} but no sample farmer has it")
                        elif fm.get("ds_id") != s_ds:
                            warn(f"{f}: backend/manage.py seeds {phone} in {s_ds}, but farmer "
                                 f"{fm.get('farmer_id')} is in {fm.get('ds_id')} (backend owner must align seed)")
        except (SyntaxError, ValueError):
            warn(f"{f}: could not read DEMO_FARMERS from backend/manage.py")
    return by_id


WEATHER_REQUIRED_KEYS = ["ds_id", "risk_pct", "risk_level", "eta_hours", "human_alert_si", "human_alert_ta", "spray_window_48h"]
DASHBOARD_REQUIRED_KEYS = ["ds_markers", "relief_queue", "crop_balance", "claim_slip_data"]
REPORT_REQUIRED_KEYS = ["report_id", "triage_priority", "ds_id"]
DOSAGE_RE = re.compile(r"\b\d+(\.\d+)?\s*(ml|mL|g|kg|l|L|cc|ppm)\b(\s*(/|per)\s*\w+)?")


def expected_level(pct):
    return "green" if pct < 40 else ("yellow" if pct < 80 else "red")


def check_crops(doc):
    f = "crops.json"
    crops = doc.get("crops") if isinstance(doc, dict) else None
    if not isinstance(crops, list):
        err(f"{f}: top-level 'crops' list missing")
        return set()
    ids = [c.get("crop_id") for c in crops]
    if set(ids) != CORE_CROPS or len(ids) != 5:
        err(f"{f}: crop_id set must be exactly {sorted(CORE_CROPS)}, found {ids}")
    for c in crops:
        tag = f"{f}[{c.get('crop_id')}]"
        for k in ("name_si", "name_ta", "name_en", "cost_per_acre_rs", "source"):
            if not c.get(k):
                err(f"{tag}: missing '{k}'")
        cost = c.get("cost_per_acre_rs", {})
        if not isinstance(cost, dict) or not all(isinstance(v, (int, float)) and v >= 0 for v in cost.values()):
            err(f"{tag}: cost_per_acre_rs must be an object of non-negative numbers")
        elif "total" in cost and cost["total"] != sum(v for k, v in cost.items() if k != "total"):
            err(f"{tag}: cost_per_acre_rs.total does not equal the sum of its parts")
        if c.get("cost_basis") not in ("assumption", "published"):
            warn(f"{tag}: add cost_basis ('assumption' or 'published') so judges see where costs come from")
        for s in c.get("seasons", []):
            if s not in ("yala", "maha"):
                err(f"{tag}: season '{s}' should be 'yala' or 'maha'")
    return set(ids)


def check_diseases(doc, crop_ids):
    f = "diseases.json"
    items = doc.get("diseases") if isinstance(doc, dict) else None
    if not isinstance(items, list):
        err(f"{f}: top-level 'diseases' list missing")
        return
    if not 6 <= len(items) <= 8:
        err(f"{f}: expected 6-8 diseases, found {len(items)}")
    seen = set()
    for d in items:
        tag = f"{f}[{d.get('disease_id')}]"
        if d.get("disease_id") in seen:
            err(f"{tag}: duplicate disease_id")
        seen.add(d.get("disease_id"))
        if d.get("crop_id") not in (crop_ids or CORE_CROPS):
            err(f"{tag}: crop_id '{d.get('crop_id')}' not in crops.json")
        for k in ("name_si", "name_ta", "name_en", "symptoms", "general_treatment"):
            if not d.get(k):
                err(f"{tag}: missing '{k}'")
        text = json.dumps(d.get("general_treatment", []), ensure_ascii=False)
        if DOSAGE_RE.search(text):
            err(f"{tag}: general_treatment contains a dosage ('{DOSAGE_RE.search(text).group(0)}'); keep advice general")
    missing = CORE_CROPS - {d.get("crop_id") for d in items}
    if missing:
        warn(f"{f}: no disease for crop(s) {sorted(missing)}")


def check_envelope(name, doc):
    if not isinstance(doc, dict) or set(doc) != {"status", "data", "error"}:
        err(f"{name}: envelope must be exactly {{status, data, error}}, found {sorted(doc) if isinstance(doc, dict) else type(doc).__name__}")
        return None
    if doc["status"] != "ok" or doc["error"] is not None:
        err(f"{name}: success mock should have status 'ok' and error null")
    data = doc.get("data")
    if not isinstance(data, dict) or data.get("demo_data") is not True:
        err(f"{name}: data must contain \"demo_data\": true")
        return None
    return data


def check_weather_mock(name, data):
    for k in WEATHER_REQUIRED_KEYS:
        if k not in data:
            err(f"{name}: missing Doc 00 weather key '{k}'")
    if data.get("ds_id") not in EXPECTED_DS:
        err(f"{name}: ds_id '{data.get('ds_id')}' not in pilot")
    pct, lvl = data.get("risk_pct"), data.get("risk_level")
    if isinstance(pct, (int, float)) and lvl != expected_level(pct):
        err(f"{name}: risk_level '{lvl}' does not match risk_pct {pct} (expected '{expected_level(pct)}')")
    hourly = data.get("hourly_72h")
    if isinstance(hourly, list):
        if len(hourly) != 72:
            err(f"{name}: hourly_72h has {len(hourly)} entries, expected 72")
        total = round(sum(x.get("rain_mm", 0) for x in hourly), 1)
        fc = (data.get("history_summary") or {}).get("forecast_72h_rain_mm")
        if fc is not None and abs(fc - total) > 0.5:
            err(f"{name}: history_summary.forecast_72h_rain_mm {fc} != sum of hourly rain_mm {total}")


def check_dashboard_mock(name, data):
    for k in DASHBOARD_REQUIRED_KEYS:
        if k not in data:
            err(f"{name}: missing Doc 00 dashboard key '{k}'")
    markers = data.get("ds_markers", [])
    ids = [m.get("ds_id") for m in markers]
    if sorted(ids) != sorted(EXPECTED_DS):
        err(f"{name}: ds_markers must list all 12 pilot DS exactly once, found {ids}")
    for m in markers:
        pct, lvl = m.get("risk_pct"), m.get("risk_level")
        if isinstance(pct, (int, float)) and lvl != expected_level(pct):
            err(f"{name}[{m.get('ds_id')}]: risk_level '{lvl}' does not match risk_pct {pct}")
        box = DISTRICT_BBOX.get(EXPECTED_DS.get(m.get("ds_id")))
        if box and not in_box(m.get("lat", 0), m.get("lon", 0), box):
            err(f"{name}[{m.get('ds_id')}]: marker lat/lon outside its district")
    for r in data.get("relief_queue", []):
        for k in REPORT_REQUIRED_KEYS:
            if k not in r:
                err(f"{name}: relief_queue item missing '{k}'")
        if r.get("triage_priority") not in ("HIGH", "MEDIUM", "LOW"):
            err(f"{name}: triage_priority must be HIGH/MEDIUM/LOW")
        box = DISTRICT_BBOX.get(EXPECTED_DS.get(r.get("ds_id")))
        if box and "lat" in r and not in_box(r["lat"], r["lon"], box):
            err(f"{name}: report {r.get('report_id')} lat/lon outside its district")


def check_fallback_weather():
    single = DATA_DIR / "fallback_weather.json"
    per_ds = DATA_DIR / "fallback"
    if single.exists():
        doc = load(single)
        if isinstance(doc, dict):
            text = json.dumps(doc)
            missing = [d for d in EXPECTED_DS if d not in text]
            if missing:
                warn(f"fallback_weather.json: no entry found for {missing}")
            if '"source": "fallback"' not in text:
                warn("fallback_weather.json: should mark \"source\": \"fallback\"")
    elif per_ds.is_dir():
        missing = [d for d in EXPECTED_DS if not (per_ds / f"weather_{d}.json").exists()]
        if missing:
            err(f"fallback/: missing weather files for {missing}")
    else:
        warn("No fallback weather yet (fallback_weather.json or fallback/weather_{ds_id}.json)")


LANGS = {"si", "ta", "en"}
URGENCY = {"HIGH", "MEDIUM", "LOW"}
IMPACT_KEYS = ["water_l", "fertilizer_kg", "money_rs", "energy_kwh", "co2e_kg"]
# impact_factors.json key -> constant name in backend/impact.py
IMPACT_CODE_CONSTANTS = {
    "water_l": "WATER_SAVED_L_PER_ACRE",
    "fertilizer_kg": "FERTILIZER_SAVED_KG_PER_ACRE",
    "money_rs": "COST_SAVED_LKR_PER_ACRE",
    "energy_kwh": "ENERGY_SAVED_KWH_PER_ACRE",
    "co2e_kg": "EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE",
}
# Fields required by ai/nova_ai/schemas.py RiskAlertIn
RISK_ALERT_IN_KEYS = ["ds_id", "risk_pct", "eta_hours", "hazard", "crops", "lang"]


def has_demo_flag(doc):
    return isinstance(doc, dict) and (doc.get("demo_data") is True
                                      or (doc.get("meta") or {}).get("demo_data") is True)


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def check_demo_inputs(doc, ctx):
    f = "demo_inputs.json"
    if not has_demo_flag(doc):
        err(f"{f}: must contain \"demo_data\": true (top level or meta)")
    if not isinstance(doc, dict):
        return
    crop_ids, diseases, ds = ctx["crop_ids"], ctx["diseases"], ctx["ds"]
    soil_vocab, crop_cost = ctx["soil_vocab"], ctx["crop_cost"]
    seen_ids, missing_images = set(), []

    def common(tag, row, id_prefix=None):
        rid = row.get("id")
        if id_prefix is not None:
            if not rid:
                err(f"{tag}: missing 'id'")
            elif rid in seen_ids:
                err(f"{tag}: duplicate id '{rid}'")
            seen_ids.add(rid)
        if row.get("lang") not in LANGS:
            err(f"{tag}: lang '{row.get('lang')}' must be one of {sorted(LANGS)}")
        if "ds_id" in row and row["ds_id"] not in EXPECTED_DS:
            err(f"{tag}: ds_id '{row['ds_id']}' is not one of the 12 pilot DS")
        img = row.get("image_path")
        if img is not None:
            if rid and img != f"data/test_images/{rid}.jpg":
                err(f"{tag}: image_path '{img}' should be 'data/test_images/{rid}.jpg'")
            elif not (DATA_DIR.parent / img).exists():
                missing_images.append(img)

    for row in doc.get("plant_doctor", []):
        tag = f"{f}.plant_doctor[{row.get('id')}]"
        common(tag, row, "leaf")
        if row.get("crop_id") not in crop_ids:
            err(f"{tag}: crop_id '{row.get('crop_id')}' not in crops.json")
        did = row.get("expected_disease_id")
        if did not in diseases:
            err(f"{tag}: expected_disease_id '{did}' not in diseases.json (known: {sorted(diseases)})")
        elif diseases[did] != row.get("crop_id"):
            err(f"{tag}: disease '{did}' belongs to crop '{diseases[did]}', not '{row.get('crop_id')}'")
        if not is_int(row.get("rain_48h_pct")) or not 0 <= row["rain_48h_pct"] <= 100:
            err(f"{tag}: rain_48h_pct must be an integer 0-100")
    covered = {r.get("expected_disease_id") for r in doc.get("plant_doctor", [])}
    if diseases and set(diseases) - covered:
        warn(f"{f}: no plant_doctor test photo for disease(s) {sorted(set(diseases) - covered)}")

    for row in doc.get("soil_vision", []):
        tag = f"{f}.soil_vision[{row.get('id')}]"
        common(tag, row, "soil")
        st = row.get("expected_soil_type")
        if st not in soil_vocab:
            err(f"{tag}: expected_soil_type '{st}' not in soil vocabulary of crops.json/ds_divisions.json {sorted(soil_vocab)}")
        acres, budget = row.get("acres"), row.get("budget_rs")
        if not is_num(acres) or acres <= 0:
            err(f"{tag}: acres must be a positive number")
        if not is_num(budget) or budget < 0:
            err(f"{tag}: budget_rs must be a non-negative number")
        d = ds.get(row.get("ds_id"))
        if d and is_num(acres) and is_num(budget):
            fits = [c for c in d.get("core_crops", []) if st in ctx["crop_soils"].get(c, ())]
            if not fits:
                warn(f"{tag}: no core crop of {row.get('ds_id')} lists soil '{st}' in crops.json soil_types")
            costs = [crop_cost[c] * acres for c in fits if c in crop_cost]
            if costs and budget < min(costs):
                warn(f"{tag}: budget_rs {budget} is below the cheapest suitable crop cost "
                     f"({min(costs):.0f} for {acres} acre) from crops.json")

    alerts = doc.get("risk_alerts", [])
    for i, row in enumerate(alerts):
        tag = f"{f}.risk_alerts[{i}:{row.get('ds_id')}/{row.get('lang')}]"
        common(tag, row)
        for k in RISK_ALERT_IN_KEYS:
            if k not in row:
                err(f"{tag}: missing '{k}' (required by RiskAlertIn)")
        if not is_int(row.get("risk_pct")) or not 0 <= row["risk_pct"] <= 100:
            err(f"{tag}: risk_pct must be an integer 0-100")
        if not is_int(row.get("eta_hours")) or row["eta_hours"] < 0:
            err(f"{tag}: eta_hours must be a non-negative integer")
        crops = row.get("crops")
        if crops is not None:
            if not isinstance(crops, list) or not crops:
                err(f"{tag}: crops must be a non-empty list")
            else:
                for c in crops:
                    if c not in crop_ids:
                        err(f"{tag}: crop '{c}' not in crops.json")
    pairs = {(r.get("ds_id"), r.get("lang")) for r in alerts}
    missing = [(d, l) for d in EXPECTED_DS for l in sorted(LANGS) if (d, l) not in pairs]
    if alerts and missing:
        warn(f"{f}: risk_alerts missing {len(missing)} ds_id/lang pair(s), e.g. {missing[:3]}")

    for row in doc.get("crop_explorer", []):
        tag = f"{f}.crop_explorer[{row.get('id')}]"
        common(tag, row, "exp")
        name = row.get("crop_name")
        if not name or not SNAKE_RE.match(str(name)):
            err(f"{tag}: crop_name must be a lowercase snake_case id")
        if row.get("verified") is not (name in crop_ids):
            err(f"{tag}: verified must be {name in crop_ids} for '{name}' "
                f"(true only for the 5 crops in crops.json)")

    for row in doc.get("triage_reports", []):
        tag = f"{f}.triage_reports[{row.get('id')}]"
        if row.get("id") in seen_ids:
            err(f"{tag}: duplicate id")
        seen_ids.add(row.get("id"))
        if row.get("ds_id") not in EXPECTED_DS:
            err(f"{tag}: ds_id '{row.get('ds_id')}' is not one of the 12 pilot DS")
        if row.get("crop_id") not in crop_ids:
            err(f"{tag}: crop_id '{row.get('crop_id')}' not in crops.json")
        if row.get("expected_urgency") not in URGENCY:
            err(f"{tag}: expected_urgency must be HIGH/MEDIUM/LOW (TriageResult.urgency)")
        if not is_num(row.get("acres_affected")) or row["acres_affected"] <= 0:
            err(f"{tag}: acres_affected must be a positive number")
        if not str(row.get("description", "")).strip():
            err(f"{tag}: description is empty")

    if missing_images:
        warn(f"{f}: {len(missing_images)} test image(s) not in data/test_images/ yet: "
             + ", ".join(Path(m).stem for m in missing_images))


def read_impact_constants(path):
    """Evaluate simple numeric constants in backend/impact.py without importing it."""
    import ast
    values = {}

    def ev(node):
        if isinstance(node, ast.Constant) and is_num(node.value):
            return node.value
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
            a, b = ev(node.left), ev(node.right)
            ops = {ast.Add: lambda: a + b, ast.Sub: lambda: a - b,
                   ast.Mult: lambda: a * b, ast.Div: lambda: a / b}
            return ops[type(node.op)]()
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "round":
            args = [ev(a) for a in node.args]
            return round(*args)
        if isinstance(node, ast.Name) and node.id in values:
            return values[node.id]
        raise ValueError("unsupported expression")

    for node in ast.parse(path.read_text(encoding="utf-8")).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            try:
                values[node.targets[0].id] = ev(node.value)
            except (ValueError, TypeError, ZeroDivisionError):
                pass
    return values


def check_impact_factors(doc):
    f = "impact_factors.json"
    if not has_demo_flag(doc):
        err(f"{f}: must contain \"demo_data\": true (top level or meta)")
    factors = doc.get("factors") if isinstance(doc, dict) else None
    if not isinstance(factors, dict):
        err(f"{f}: top-level 'factors' object missing")
        return
    if sorted(factors) != sorted(IMPACT_KEYS):
        err(f"{f}: factors must be exactly {IMPACT_KEYS}, found {sorted(factors)}")
    for k, v in factors.items():
        tag = f"{f}.factors.{k}"
        if not isinstance(v, dict):
            err(f"{tag}: must be an object")
            continue
        if not is_num(v.get("value")) or v["value"] <= 0:
            err(f"{tag}: value must be a positive number")
        for req in ("unit", "assumption", "source"):
            if not str(v.get(req, "")).strip():
                err(f"{tag}: missing '{req}' (WORKSPACE.md rule 4: no unsourced claims)")
        if v.get("status") == "needs_check":
            warn(f"{tag}: marked needs_check: {v.get('open_issue', '')}")
    code = DATA_DIR.parent / "backend" / "impact.py"
    if not code.exists():
        warn(f"{f}: backend/impact.py not found; skipped code-vs-data cross-check")
        return
    try:
        consts = read_impact_constants(code)
    except SyntaxError as e:
        warn(f"{f}: could not parse backend/impact.py ({e}); skipped cross-check")
        return
    for k, const in IMPACT_CODE_CONSTANTS.items():
        dv = (factors.get(k) or {}).get("value")
        cv = consts.get(const)
        if cv is None:
            warn(f"{f}: backend/impact.py has no constant {const} (cannot cross-check '{k}')")
        elif is_num(dv) and abs(cv - dv) > 1e-9:
            warn(f"{f}: '{k}' = {dv} but backend/impact.py {const} = {cv} "
                 f"(Impact Counter will show a different number; bug for backend owner)")


# ---------- SMS rules copied from ai/nova_ai/schemas.py (keep in sync) ----------
SMS_MAX_CHARS_GSM = 159
SMS_MAX_CHARS_UNICODE = 96
_SI_TA_MM_UNITS = r"(?:මිලිමීටර\S*|මි\.\s*මී\.?|மில்லிமீட்டர்\S*|மி\.\s*மீ\.?)"
RAW_MM_PATTERN = re.compile(
    r"(?i)"
    rf"{_SI_TA_MM_UNITS}(?:\s*\d+(?:[.,]\d+)?(?![\d%]))?"
    r"|(?:\d+(?:[.,]\d+)?\s*)?"
    r"(?:"
    r"(?<![A-Za-z])millimet(?:re|er)s?\b"
    r"|(?<![A-Za-z])mm\b"
    rf"|{_SI_TA_MM_UNITS}"
    r")"
)
GSM7_BASIC_CHARS = (
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?"
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
)
GSM7_EXTENSION_CHARS = "^{}\\[~]|€"


def sms_is_gsm7(text):
    return all(ch in GSM7_BASIC_CHARS or ch in GSM7_EXTENSION_CHARS for ch in text)


def sms_length(text):
    if sms_is_gsm7(text):
        return sum(2 if ch in GSM7_EXTENSION_CHARS else 1 for ch in text)
    return len(text.encode("utf-16-le")) // 2


def check_sms(tag, text, lang=None):
    text = (text or "").strip()
    if not text:
        err(f"{tag}: SMS text is empty")
        return
    limit = SMS_MAX_CHARS_GSM if sms_is_gsm7(text) else SMS_MAX_CHARS_UNICODE
    n = sms_length(text)
    if n > limit:
        err(f"{tag}: SMS is {n} units, limit {limit} (RiskAlertOut 2-segment rule)")
    if RAW_MM_PATTERN.search(text):
        err(f"{tag}: SMS contains a raw rainfall unit ('{RAW_MM_PATTERN.search(text).group(0)}')")
    for bad_reply in ("reply 1", "reply 2", "කළා නම් 1", "හානි නම් 2", "செய்தால் 1", "சேதம் 2"):
        if bad_reply in text.lower():
            err(f"{tag}: SMS contains unsupported two-way reply prompt ('{bad_reply}')")
    if lang == "si" and not SI_RE.search(text):
        err(f"{tag}: lang si but SMS has no Sinhala characters")
    if lang == "ta" and not TA_RE.search(text):
        err(f"{tag}: lang ta but SMS has no Tamil characters")


def check_lang_text(tag, obj, base):
    for lang, rx in (("en", None), ("si", SI_RE), ("ta", TA_RE)):
        v = obj.get(f"{base}_{lang}")
        if not str(v or "").strip():
            err(f"{tag}: missing '{base}_{lang}'")
        elif rx and not rx.search(v):
            err(f"{tag}: '{base}_{lang}' has no {'Sinhala' if lang == 'si' else 'Tamil'} characters")


RESCUE_HAZARDS = {"flood", "drought", "heavy_rain", "disease"}
RESCUE_PHASES = ["t_minus_72h", "t_minus_48h", "t_minus_24h", "during", "after"]
RESCUE_WINDOW_HAZARDS = ("flood", "drought", "heavy_rain")
RESCUE_WINDOWS = ["0-6h", "6-24h", "24-72h"]


def render_template(tpl, risk_pct, eta_hours):
    try:
        return tpl.format(risk_pct=risk_pct, eta_hours=eta_hours)
    except (KeyError, IndexError, ValueError):
        return None


def check_rescue_plans(doc, ctx):
    f = "rescue_plans.json"
    if not isinstance(doc, dict) or doc.get("demo_data") is not True:
        err(f"{f}: top level must contain \"demo_data\": true")
    plans = doc.get("plans") if isinstance(doc, dict) else None
    if not isinstance(plans, list) or not plans:
        err(f"{f}: top-level 'plans' list missing")
        return {}
    by_id = {}
    for p in plans:
        pid = p.get("plan_id")
        tag = f"{f}[{pid}]"
        if not pid:
            err(f"{tag}: missing plan_id")
        elif pid in by_id:
            err(f"{tag}: duplicate plan_id")
        by_id[pid] = p
        if p.get("hazard") not in RESCUE_HAZARDS:
            err(f"{tag}: hazard '{p.get('hazard')}' must be one of {sorted(RESCUE_HAZARDS)}")
        crops = p.get("crop_ids") or []
        if not crops:
            err(f"{tag}: crop_ids must be a non-empty list")
        for c in crops:
            if c not in ctx["crop_ids"]:
                err(f"{tag}: crop_id '{c}' not in crops.json")
        for did in p.get("disease_ids", []):
            if did not in ctx["diseases"]:
                err(f"{tag}: disease_id '{did}' not in diseases.json")
        if p.get("hazard") == "disease" and not p.get("disease_ids"):
            err(f"{tag}: disease plan must list disease_ids")
        trig = p.get("trigger") or {}
        if not is_int(trig.get("min_risk_pct")) or not 0 <= trig["min_risk_pct"] <= 100:
            err(f"{tag}: trigger.min_risk_pct must be an integer 0-100")
        if trig.get("auto_sms") and trig.get("min_risk_pct", 0) < 80:
            err(f"{tag}: auto_sms plans must use min_risk_pct >= 80 (red threshold)")
        check_lang_text(tag, p, "title")
        phases = [s.get("phase") for s in p.get("timeline", [])]
        if phases != RESCUE_PHASES:
            err(f"{tag}: timeline phases must be {RESCUE_PHASES}, found {phases}")
        for s in p.get("timeline", []):
            stag = f"{tag}.timeline[{s.get('phase')}]"
            check_lang_text(stag, s, "text")
            if DOSAGE_RE.search(json.dumps(s, ensure_ascii=False)):
                err(f"{stag}: contains a dosage; keep advice general")
        fb = p.get("fallback_alert") or {}
        for lang in sorted(LANGS):
            a = fb.get(lang)
            atag = f"{tag}.fallback_alert.{lang}"
            if not isinstance(a, dict):
                err(f"{atag}: missing (needed for RiskAlertOut fallback)")
                continue
            if not str(a.get("headline", "")).strip():
                err(f"{atag}: missing headline")
            steps = a.get("action_steps")
            if not isinstance(steps, list) or len(steps) != 3 or not all(str(x).strip() for x in steps):
                err(f"{atag}: action_steps must be exactly 3 non-empty strings (RiskAlertOut)")
            tpl = a.get("sms_template")
            if not tpl:
                err(f"{atag}: missing sms_template")
                continue
            # worst-case render: 3-digit risk and 2-digit eta
            text = render_template(tpl, 100, 72)
            if text is None:
                err(f"{atag}: sms_template may only use {{risk_pct}} and {{eta_hours}}")
                continue
            check_sms(f"{atag}.sms_template(worst case)", text, lang)
            if DOSAGE_RE.search(json.dumps(a, ensure_ascii=False)):
                err(f"{atag}: contains a dosage; keep advice general")
    hazards = {p.get("hazard") for p in plans}
    if RESCUE_HAZARDS - hazards:
        err(f"{f}: no plan for hazard(s) {sorted(RESCUE_HAZARDS - hazards)}")
    for hz in ("flood", "drought"):
        covered = set().union(*[set(p.get("crop_ids", [])) for p in plans if p.get("hazard") == hz] or [set()])
        if ctx["crop_ids"] - covered:
            warn(f"{f}: no {hz} plan for crop(s) {sorted(ctx['crop_ids'] - covered)}")
    if not str((doc.get("meta") or {}).get("source", "")).strip():
        err(f"{f}: meta.source missing (no unsourced advice)")
    hw = doc.get("hazard_windows") or {}
    for hz in RESCUE_WINDOW_HAZARDS:
        rows = hw.get(hz)
        if not isinstance(rows, list):
            err(f"{f}.hazard_windows.{hz}: missing window list")
            continue
        if [r.get("window") for r in rows] != RESCUE_WINDOWS:
            err(f"{f}.hazard_windows.{hz}: windows must be {RESCUE_WINDOWS}")
        for r in rows:
            for lang, rx in (("en", None), ("si", SI_RE), ("ta", TA_RE)):
                steps = r.get(lang)
                if not isinstance(steps, list) or not steps or not all(str(x).strip() for x in steps):
                    err(f"{f}.hazard_windows.{hz}[{r.get('window')}].{lang}: must be a non-empty step list")
                elif rx and not any(rx.search(x) for x in steps):
                    err(f"{f}.hazard_windows.{hz}[{r.get('window')}].{lang}: missing script characters")
    return by_id


SD_STATUS = {"surplus", "deficit", "balanced"}


def sd_status(balance, demand, meta):
    band = 0.10
    if demand <= 0:
        return "surplus" if balance > 0 else "balanced"
    r = balance / demand
    return "surplus" if r >= band else ("deficit" if r <= -band else "balanced")


def check_supply_demand(doc, ctx):
    f = "supply_demand.json"
    if not isinstance(doc, dict):
        return
    meta = doc.get("meta") or {}
    for k in ("disclaimer", "yield_basis"):
        if not str(meta.get(k, "")).strip():
            err(f"{f}: meta.{k} missing (label demo/assumed numbers honestly)")
    entries = doc.get("entries")
    if not isinstance(entries, list) or not entries:
        err(f"{f}: top-level 'entries' list missing")
        return
    seen, bal = set(), {}
    for e in entries:
        ds_id, crop = e.get("ds_id"), e.get("crop_id")
        tag = f"{f}[{ds_id}/{crop}]"
        if ds_id not in EXPECTED_DS:
            err(f"{tag}: ds_id not one of the 12 pilot DS")
            continue
        if "district" in e and e["district"] != EXPECTED_DS[ds_id]:
            err(f"{tag}: district '{e['district']}' should be '{EXPECTED_DS[ds_id]}'")
        if crop not in ctx["crop_ids"]:
            err(f"{tag}: crop_id not in crops.json")
        d = ctx["ds"].get(ds_id)
        if d and crop not in d.get("core_crops", []):
            warn(f"{tag}: crop is not a core crop of {ds_id}")
        if (ds_id, crop) in seen:
            err(f"{tag}: duplicate ds_id/crop_id entry")
        seen.add((ds_id, crop))
        nums = ["cultivated_acres", "yield_kg_per_acre", "supply_kg", "demand_kg", "balance_kg"]
        if not all(is_num(e.get(k)) for k in nums):
            err(f"{tag}: {nums} must all be numbers")
            continue
        if e["cultivated_acres"] < 0 or e["yield_kg_per_acre"] <= 0 or e["supply_kg"] < 0 or e["demand_kg"] < 0:
            err(f"{tag}: acres/supply/demand must be >= 0 and yield > 0")
        if abs(e["supply_kg"] - round(e["cultivated_acres"] * e["yield_kg_per_acre"])) > 1:
            err(f"{tag}: supply_kg {e['supply_kg']} != cultivated_acres x yield_kg_per_acre")
        if e["balance_kg"] != e["supply_kg"] - e["demand_kg"]:
            err(f"{tag}: balance_kg != supply_kg - demand_kg")
        exp = sd_status(e["balance_kg"], e["demand_kg"], meta)
        if e.get("status") != exp:
            err(f"{tag}: status '{e.get('status')}' should be '{exp}'")
        bal[(ds_id, crop)] = e["balance_kg"]
    missing_ds = set(EXPECTED_DS) - {d for d, _ in seen}
    if missing_ds:
        err(f"{f}: no entries for DS {sorted(missing_ds)}")
    for d_id, d in ctx["ds"].items():
        for c in d.get("core_crops", []):
            if (d_id, c) not in seen:
                warn(f"{f}: no entry for core crop {d_id}/{c}")
    for t in doc.get("crop_totals", []):
        c = t.get("crop_id")
        es = [e for e in entries if e.get("crop_id") == c and is_num(e.get("supply_kg"))]
        s, dm = sum(e["supply_kg"] for e in es), sum(e["demand_kg"] for e in es)
        if t.get("supply_kg") != s or t.get("demand_kg") != dm or t.get("balance_kg") != s - dm:
            err(f"{f}.crop_totals[{c}]: totals do not match the sum of entries")
        elif t.get("status") != sd_status(s - dm, dm, meta):
            err(f"{f}.crop_totals[{c}]: status should be '{sd_status(s - dm, dm, meta)}'")
    used = {}
    for i, t in enumerate(doc.get("transfer_suggestions", [])):
        tag = f"{f}.transfer_suggestions[{i}]"
        c, a, b, q = t.get("crop_id"), t.get("from_ds_id"), t.get("to_ds_id"), t.get("qty_kg")
        if bal.get((a, c), 0) <= 0:
            err(f"{tag}: from {a}/{c} has no surplus")
        if bal.get((b, c), 0) >= 0:
            err(f"{tag}: to {b}/{c} has no deficit")
        if not is_num(q) or q <= 0:
            err(f"{tag}: qty_kg must be positive")
            continue
        used[("out", a, c)] = used.get(("out", a, c), 0) + q
        used[("in", b, c)] = used.get(("in", b, c), 0) + q
    for (kind, d_id, c), q in used.items():
        limit = abs(bal.get((d_id, c), 0))
        if q > limit:
            err(f"{f}: transfers {'from' if kind == 'out' else 'to'} {d_id}/{c} total {q} kg exceed its {'surplus' if kind == 'out' else 'deficit'} {limit} kg")
    ds_sum = doc.get("district_summary")
    if ds_sum is not None:
        dist_pairs = {(x.get("district"), x.get("crop_id")) for x in ds_sum}
        expected_pairs = {(d, c) for d in set(EXPECTED_DS.values()) for c in ctx["crop_ids"]}
        if dist_pairs != expected_pairs or len(ds_sum) != 15:
            err(f"{f}.district_summary: must cover all 3 districts x 5 crops (15 entries), missing={sorted(expected_pairs - dist_pairs)}")
        for x in ds_sum:
            if not str(x.get("week", "")).strip() or not is_num(x.get("supply_t")) or not is_num(x.get("demand_t")):
                err(f"{f}.district_summary[{x.get('district')}/{x.get('crop_id')}]: missing week/supply_t/demand_t")


def check_flood_scenario(doc, ctx, farmers, plans, demo_doc, impact_doc):
    f = "flood_scenario.json"
    if not isinstance(doc, dict):
        return
    affected = doc.get("affected_ds_ids") or []
    if not affected:
        err(f"{f}: affected_ds_ids must be a non-empty list")
    for d in affected:
        if d not in EXPECTED_DS:
            err(f"{f}: affected ds_id '{d}' not in pilot")
        elif doc.get("district") and EXPECTED_DS[d] != doc["district"]:
            err(f"{f}: affected ds_id '{d}' is not in district {doc['district']}")
    threshold = (doc.get("trigger") or {}).get("auto_sms_threshold_pct", 80)
    demo_risk = {(r.get("ds_id")): r for r in (demo_doc or {}).get("risk_alerts", []) if r.get("lang") == "si"}
    risks = {}
    for r in doc.get("ds_risks", []):
        d = r.get("ds_id")
        tag = f"{f}.ds_risks[{d}]"
        risks[d] = r
        if d not in affected:
            err(f"{tag}: not listed in affected_ds_ids")
        pct = r.get("risk_pct")
        if not is_int(pct) or not 0 <= pct <= 100:
            err(f"{tag}: risk_pct must be an integer 0-100")
            continue
        if r.get("risk_level") != expected_level(pct):
            err(f"{tag}: risk_level '{r.get('risk_level')}' should be '{expected_level(pct)}'")
        if r.get("auto_sms_eligible") is not (pct >= threshold):
            err(f"{tag}: auto_sms_eligible must be {pct >= threshold} for risk {pct}% (threshold {threshold})")
        dr = demo_risk.get(d)
        if dr and (dr.get("risk_pct") != pct or dr.get("eta_hours") != r.get("eta_hours")):
            warn(f"{tag}: risk/eta ({pct}%, {r.get('eta_hours')}h) differs from demo_inputs.json ({dr.get('risk_pct')}%, {dr.get('eta_hours')}h)")
        pid = r.get("rescue_plan_id")
        if pid not in plans:
            err(f"{tag}: rescue_plan_id '{pid}' not in rescue_plans.json")
        elif r.get("hazard") not in plans[pid].get("applies_to_hazards", [plans[pid].get("hazard")]):
            err(f"{tag}: plan '{pid}' does not cover hazard '{r.get('hazard')}'")
    if set(affected) - set(risks):
        err(f"{f}: ds_risks missing for {sorted(set(affected) - set(risks))}")
    for pid in doc.get("rescue_plan_ids", []):
        if pid not in plans:
            err(f"{f}: rescue_plan_ids '{pid}' not in rescue_plans.json")

    # Geo-filter leak test: only farmers inside affected DS get SMS, and all of them do.
    sent = {}
    for a in doc.get("sms_alerts", []):
        fid = a.get("farmer_id")
        tag = f"{f}.sms_alerts[{fid}]"
        fm = farmers.get(fid)
        if fm is None:
            err(f"{tag}: farmer_id not in sample_farmers.json")
            continue
        sent[fid] = a
        for k in ("ds_id", "phone", "lang"):
            if a.get(k) != fm.get(k):
                err(f"{tag}: {k} '{a.get(k)}' does not match sample_farmers.json ('{fm.get(k)}')")
        if fm.get("ds_id") not in affected:
            err(f"{tag}: GEO-FILTER LEAK: farmer in {fm.get('ds_id')} is outside affected_ds_ids")
        if not SYNTHETIC_PHONE_RE.match(str(a.get("phone", ""))):
            err(f"{tag}: phone is not synthetic")
        check_sms(tag, a.get("sms_text"), a.get("lang"))
        pid = a.get("rescue_plan_id")
        if pid not in plans:
            err(f"{tag}: rescue_plan_id '{pid}' not in rescue_plans.json")
        else:
            crops = {p.get("crop") for p in fm.get("plots", [])}
            if not crops & set(plans[pid].get("crop_ids", [])):
                warn(f"{tag}: plan '{pid}' covers none of the farmer's crops {sorted(crops)}")
            r = risks.get(a.get("ds_id"), {})
            tpl = ((plans[pid].get("fallback_alert") or {}).get(a.get("lang")) or {}).get("sms_template")
            if tpl and r and a.get("sms_text") != render_template(tpl, r.get("risk_pct"), r.get("eta_hours")):
                warn(f"{tag}: sms_text differs from the rendered rescue plan template")
    for fid, fm in farmers.items():
        if fm.get("ds_id") in affected and fid not in sent:
            err(f"{f}: farmer {fid} in affected {fm.get('ds_id')} gets no SMS")
    gf = doc.get("geo_filter_check") or {}
    if gf:
        if sorted(gf.get("must_receive_farmer_ids", [])) != sorted(sent):
            err(f"{f}: geo_filter_check.must_receive_farmer_ids != farmers in sms_alerts")
        outside = sorted(fid for fid, fm in farmers.items() if fm.get("ds_id") not in affected)
        if sorted(gf.get("must_not_receive_farmer_ids", [])) != outside:
            err(f"{f}: geo_filter_check.must_not_receive_farmer_ids should be {outside}")
    # POST /api/alerts/send (backend/routes/alerts.py): body {message, lang}; ds_id from officer JWT.
    seen_ds = set()
    for disp in doc.get("officer_dispatches", []):
        d = disp.get("ds_id")
        tag = f"{f}.officer_dispatches[{d}]"
        if d in seen_ds:
            err(f"{tag}: two dispatches for one DS; backend cooldown returns 429 SMS_COOLDOWN")
        seen_ds.add(d)
        if d not in affected:
            err(f"{tag}: GEO-FILTER LEAK: dispatch for a DS outside affected_ds_ids")
        req = disp.get("request") or {}
        if set(req) != {"message", "lang"}:
            err(f"{tag}: request must be exactly {{message, lang}} (AlertSendRequest), found {sorted(req)}")
        if "ds_id" in req:
            err(f"{tag}: ds_id must not be in the body; backend takes it from the officer JWT")
        if req.get("lang") not in LANGS:
            err(f"{tag}: lang must be si/ta/en")
        msg = req.get("message") or ""
        if len(msg) > 640:
            err(f"{tag}: message longer than 640 chars (AlertSendRequest max_length)")
        check_sms(f"{tag}.message", msg, req.get("lang"))
        if disp.get("officer_code") != f"AGRI-{d}-2026":
            err(f"{tag}: officer_code should be AGRI-{d}-2026")
        recips = sorted(fid for fid, fm in farmers.items() if fm.get("ds_id") == d)
        if sorted(disp.get("expected_recipient_farmer_ids", [])) != recips:
            err(f"{tag}: expected_recipient_farmer_ids should be {recips}")
        if (disp.get("expected_result") or {}).get("recipient_count") != len(recips):
            err(f"{tag}: expected_result.recipient_count should be {len(recips)}")
        for fid in recips:
            fm = farmers[fid]
            if fm.get("lang") != req.get("lang"):
                warn(f"{tag}: farmer {fid} prefers '{fm.get('lang')}' but the DS dispatch is '{req.get('lang')}' "
                     f"(one dispatch per DS because of the cooldown)")
            a = sent.get(fid)
            if a and a.get("sms_text") != msg:
                err(f"{tag}: sms_alerts text for farmer {fid} differs from the dispatched message")
    if set(affected) - seen_ds:
        err(f"{f}: no officer_dispatches for {sorted(set(affected) - seen_ds)}")

    # Farmer actions: POST /api/todo-complete {task_id} and POST /api/damage-report.
    todo_acres = 0.0
    for r in doc.get("farmer_actions", []):
        fid = r.get("farmer_id")
        tag = f"{f}.farmer_actions[{fid}]"
        fm = farmers.get(fid)
        if fm is None:
            err(f"{tag}: farmer_id not in sample_farmers.json")
            continue
        if fid not in sent:
            err(f"{tag}: action from a farmer who got no SMS")
        plots = {p.get("plot_id"): p for p in fm.get("plots", [])}
        kind = r.get("action_type")
        if kind == "todo_complete":
            pa = 0.0
            seen_tids = set()
            for q in r.get("requests", []):
                body = q.get("body") or {}
                if set(body) != {"task_id"}:
                    err(f"{tag}: todo body must be exactly {{task_id}} (TodoCompleteRequest; action/acres retired)")
                tid = body.get("task_id")
                if not is_int(tid) or tid <= 0:
                    err(f"{tag}: todo body task_id must be a positive integer")
                elif tid in seen_tids:
                    err(f"{tag}: duplicate task_id {tid} in todo_complete requests")
                seen_tids.add(tid)
                pl = plots.get(q.get("plot_id"))
                if pl is None:
                    err(f"{tag}: plot_id '{q.get('plot_id')}' is not one of the farmer's plots")
                    continue
                acres = q.get("acres", pl.get("acres"))
                if acres != pl.get("acres"):
                    err(f"{tag}: acres {acres} != plot {q.get('plot_id')} acres {pl.get('acres')}")
                if is_num(acres):
                    pa += acres
                    exp = q.get("expected_impact") or {}
                    per_q = (doc.get("impact_summary") or {}).get("per_acre") or {}
                    for k, v in per_q.items():
                        if exp.get(k) != round(acres * v, 2):
                            err(f"{tag}: expected_impact.{k} {exp.get(k)} != round({acres} x {v}, 2)")
            if abs(pa - (r.get("acres_protected") or 0)) > 1e-6:
                err(f"{tag}: acres_protected != sum of todo acres ({pa})")
            todo_acres += r.get("acres_protected") or 0
        elif kind == "damage_report":
            body = r.get("body") or {}
            extra = set(body) - {"description", "crop_id", "acres_affected", "gn_name"}
            if extra:
                err(f"{tag}: damage-report body has keys the backend does not accept: {sorted(extra)}")
            if not str(body.get("description", "")).strip():
                err(f"{tag}: description is required")
            if body.get("crop_id") not in ctx["crop_ids"]:
                err(f"{tag}: crop_id not in crops.json")
            pl = plots.get(r.get("plot_id"))
            if pl and is_num(body.get("acres_affected")) and body["acres_affected"] > pl["acres"]:
                err(f"{tag}: acres_affected exceeds plot acres")
            resp = r.get("expected_response") or {}
            if resp.get("ds_id") != fm.get("ds_id"):
                err(f"{tag}: expected_response.ds_id must be the farmer's ds_id (taken from JWT)")
            if resp.get("status") != "pending":
                err(f"{tag}: new reports are stored with status 'pending'")
            tri = (r.get("expected_ai_triage") or {}).get("urgency")
            if tri is not None and tri not in URGENCY:
                err(f"{tag}: expected_ai_triage.urgency must be HIGH/MEDIUM/LOW")
        else:
            err(f"{tag}: action_type must be todo_complete or damage_report")
    # Impact summary must equal acres x impact.py per-acre constants.
    imp = doc.get("impact_summary") or {}
    per, totals, acres = imp.get("per_acre") or {}, imp.get("totals") or {}, imp.get("acres_protected")
    if imp.get("basis") != "model_estimate":
        err(f"{f}: impact_summary.basis must be 'model_estimate' (honest labelling)")
    dash = (imp.get("expected_dashboard") or {})
    if dash and dash.get("total_acres_protected") != acres:
        err(f"{f}: expected_dashboard.total_acres_protected != acres_protected")
    if dash and is_num(acres):
        ti = dash.get("total_impact") or {}
        for k, v in per.items():
            if ti.get(k) != round(acres * v, 2):
                err(f"{f}: expected_dashboard.total_impact.{k} {ti.get(k)} != round({acres} x {v}, 2)")
    if not is_num(acres) or abs(acres - todo_acres) > 1e-6:
        err(f"{f}: impact_summary.acres_protected {acres} != acres from todo_complete actions ({todo_acres})")
    elif per:
        for k, v in per.items():
            if not is_num(v) or totals.get(k) != round(acres * v, 2):
                err(f"{f}: impact_summary.totals.{k} {totals.get(k)} != round({acres} x {v}, 2)")
    code = DATA_DIR.parent / "backend" / "impact.py"
    if code.exists():
        try:
            consts = read_impact_constants(code)
        except SyntaxError:
            consts = {}
        mapping = {"water_saved_l": "WATER_SAVED_L_PER_ACRE", "fertilizer_saved_kg": "FERTILIZER_SAVED_KG_PER_ACRE",
                   "cost_saved_lkr": "COST_SAVED_LKR_PER_ACRE", "energy_saved_kwh": "ENERGY_SAVED_KWH_PER_ACRE",
                   "emissions_avoided_kg_co2e": "EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE"}
        for k, c in mapping.items():
            if c in consts and per.get(k) != consts[c]:
                err(f"{f}: impact_summary.per_acre.{k} {per.get(k)} != backend/impact.py {c} {consts[c]}")
    else:
        warn(f"{f}: backend/impact.py not found; per_acre not cross-checked against code")
    co2 = (((impact_doc or {}).get("factors") or {}).get("co2e_kg") or {}).get("value")
    if is_num(co2) and per.get("emissions_avoided_kg_co2e") is not None and co2 != per["emissions_avoided_kg_co2e"]:
        warn(f"{f}: per_acre CO2e {per['emissions_avoided_kg_co2e']} (impact.py) != impact_factors.json co2e_kg {co2}; align one cited grid factor")



def main():
    files = sorted(p for p in DATA_DIR.rglob("*.json") if p.name != "officer_codes.json")
    if not files:
        err(f"No JSON files found under {DATA_DIR}")
    docs = {}
    for p in files:
        doc = load(p)
        if doc is not None:
            docs[p.relative_to(DATA_DIR).as_posix()] = doc
            check_snake(doc, p.relative_to(DATA_DIR).as_posix())

    if "ds_divisions.json" in docs:
        check_ds_divisions(docs["ds_divisions.json"])
    else:
        err("ds_divisions.json is missing")
    crop_ids = check_crops(docs["crops.json"]) if "crops.json" in docs else set()
    if "diseases.json" in docs:
        check_diseases(docs["diseases.json"], crop_ids)
    for name, doc in docs.items():
        if name.startswith("mock/"):
            data = check_envelope(name, doc)
            if data is None:
                continue
            if name.startswith("mock/weather_"):
                check_weather_mock(name, data)
            elif name == "mock/dashboard.json":
                check_dashboard_mock(name, data)
        elif name in ("supply_demand.json", "flood_scenario.json", "rescue_plans.json") \
                and not (isinstance(doc, dict) and doc.get("demo_data") is True):
            err(f"{name}: demo file must contain \"demo_data\": true")
    check_fallback_weather()
    ds_doc = docs.get("ds_divisions.json") or {}
    ds_list = ds_doc.get("ds_divisions", []) if isinstance(ds_doc, dict) else []
    crop_list = (docs.get("crops.json") or {}).get("crops", [])
    dis_list = (docs.get("diseases.json") or {}).get("diseases", [])
    ctx = {
        "crop_ids": crop_ids or CORE_CROPS,
        "diseases": {d.get("disease_id"): d.get("crop_id") for d in dis_list},
        "ds": {d.get("ds_id"): d for d in ds_list},
        "crop_soils": {c.get("crop_id"): set(c.get("soil_types", [])) for c in crop_list},
        "crop_cost": {c.get("crop_id"): (c.get("cost_per_acre_rs") or {}).get("total")
                      for c in crop_list if is_num((c.get("cost_per_acre_rs") or {}).get("total"))},
    }
    ctx["soil_vocab"] = set().union(*ctx["crop_soils"].values(), {d.get("soil_type") for d in ds_list if d.get("soil_type")}) \
        if ctx["crop_soils"] else {d.get("soil_type") for d in ds_list}
    if "demo_inputs.json" in docs:
        check_demo_inputs(docs["demo_inputs.json"], ctx)
    if "impact_factors.json" in docs:
        check_impact_factors(docs["impact_factors.json"])
    farmers = check_sample_farmers(docs["sample_farmers.json"], ctx) if "sample_farmers.json" in docs else {}
    plans = check_rescue_plans(docs["rescue_plans.json"], ctx) if "rescue_plans.json" in docs else {}
    if "supply_demand.json" in docs:
        check_supply_demand(docs["supply_demand.json"], ctx)
    if "flood_scenario.json" in docs:
        check_flood_scenario(docs["flood_scenario.json"], ctx, farmers, plans,
                             docs.get("demo_inputs.json"), docs.get("impact_factors.json"))
    for name in ("sample_farmers.json", "rescue_plans.json", "supply_demand.json", "flood_scenario.json"):
        if name not in docs:
            warn(f"{name} not found (Day 2 deliverable)")

    print(f"Checked {len(files)} JSON file(s) in {DATA_DIR}")
    for w in warnings:
        print(f"  WARN  {w}")
    for e in errors:
        print(f"  FAIL  {e}")
    if errors:
        print(f"RESULT: FAIL ({len(errors)} error(s), {len(warnings)} warning(s))")
        return 1
    print(f"RESULT: PASS ({len(warnings)} warning(s))")
    return 0


if __name__ == "__main__":
    sys.exit(main())
