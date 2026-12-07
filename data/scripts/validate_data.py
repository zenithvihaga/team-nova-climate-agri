#!/usr/bin/env python3
"""Team Nova data validator (Member 4).

Run before every commit:
    python data/scripts/validate_data.py

Exit code 0 = all checks pass (warnings allowed), 1 = at least one error.
Uses only the Python standard library.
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
SYNTHETIC_PHONE_RE = re.compile(r"^\+9470000000\d{1,2}$")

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


def check_sample_farmers(doc):
    f = "sample_farmers.json"
    if not isinstance(doc, dict) or doc.get("demo_data") is not True:
        err(f"{f}: top level must contain \"demo_data\": true")
    farmers = doc.get("farmers") if isinstance(doc, dict) else doc
    if not isinstance(farmers, list):
        err(f"{f}: farmer list not found (expected key 'farmers')")
        return
    if len(farmers) != 15:
        warn(f"{f}: expected 15 farmers, found {len(farmers)}")
    ids, real_phones = set(), 0
    for i, fm in enumerate(farmers):
        tag = f"{f}[{fm.get('farmer_id', i)}]"
        for k in FARMER_REQUIRED_KEYS:
            if k not in fm:
                err(f"{tag}: missing key '{k}'")
        if fm.get("farmer_id") in ids:
            err(f"{tag}: duplicate farmer_id")
        ids.add(fm.get("farmer_id"))
        if fm.get("ds_id") not in EXPECTED_DS:
            err(f"{tag}: ds_id '{fm.get('ds_id')}' is not one of the 12 pilot DS")
        phone = str(fm.get("phone", ""))
        if not SYNTHETIC_PHONE_RE.match(phone):
            real_phones += 1
            err(f"{tag}: phone '{phone[:5]}...' is not synthetic (+9470000000x). Put real team numbers in .env only")
        for j, p in enumerate(fm.get("plots", [])):
            for k in PLOT_REQUIRED_KEYS:
                if k not in p:
                    err(f"{tag}.plots[{j}]: missing key '{k}'")
            crop = p.get("crop")
            if crop in KNOWN_MISSPELLINGS:
                err(f"{tag}.plots[{j}]: crop '{crop}' should be '{KNOWN_MISSPELLINGS[crop]}'")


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
    if "sample_farmers.json" in docs:
        check_sample_farmers(docs["sample_farmers.json"])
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
        elif name in ("supply_demand.json", "flood_scenario.json") \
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
