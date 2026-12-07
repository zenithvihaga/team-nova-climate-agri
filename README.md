<h1 align="center">AgriNova — Climate-Smart Agri &amp; Disaster AI (Team Nova)</h1>

<p align="center">
  <strong>AI Kasthiram Buildathon 2026 · DevFest Sri Lanka · Track 2 — Sustainability</strong><br/>
  Dual-Portal PWA + DS/GN Geo-Targeted Normal SMS Engine for Sri Lankan Farmers &amp; Government Officers
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Google%20AI-Gemini%20%2B%20ADK-14532d?style=for-the-badge&amp;logo=google" alt="Google Gemini + ADK" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20Twilio%20SMS-b45309?style=for-the-badge&amp;logo=fastapi" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Frontend-React%20PWA%20%2B%20Leaflet-1d4ed8?style=for-the-badge&amp;logo=react" alt="React PWA" />
  <img src="https://img.shields.io/badge/Languages-සිංහල%20|%20தமிழ்%20|%20EN-065f46?style=for-the-badge" alt="Trilingual" />
</p>

> **Prototype Scope:** Built as a **12 Divisional Secretariat (DS) Division pilot** across **Kalutara**, **Anuradhapura**, and **Nuwara Eliya** (`3 districts × 4 DS`). All demo datasets are transparently tagged `"demo_data": true` and per-acre impact savings are clearly labeled as deterministic `model_estimate` values.

---

## 1. Project Overview

**AgriNova** connects smallholder farmers (using smartphones or basic button phones) and government agriculture/disaster officers on one coordinated network. Instead of exposing raw meteorological `mm` bulletins or leaving AI to guess safety-critical thresholds, AgriNova wraps **Google Gemini + ADK** inside deterministic Python guardrails (48h Rain Guard, DS jurisdiction zone-locks, SMS segment/unit enforcement, and sourced per-acre impact accounting).

### Pitch & Documentation
- **Pitch Deck (PDF):** [`docs/AgriNova_Pitch_Deck.pdf`](docs/AgriNova_Pitch_Deck.pdf) (10 slides)
- **Pitch Deck (Markdown):** [`docs/pitch_deck.md`](docs/pitch_deck.md)
- **Locked API Contract:** [`docs/api_contract.md`](docs/api_contract.md)
- **QA Gate Logs:** [`docs/qa/test1_dec06.md`](docs/qa/test1_dec06.md) · [`docs/qa/test2_dec07.md`](docs/qa/test2_dec07.md)

---

## 2. Problem & Solution

| Problem in Sri Lankan Smallholder Farming | AgriNova Solution |
| :--- | :--- |
| Technical rainfall forecasts (`45 mm`) don't tell farmers when to spray or drain fields. | Plain-language **Risk % + ETA** alerts in **Sinhala, Tamil & English** + **48h Safe Spray Window**. |
| Spraying agrochemicals before unannounced rain causes costly runoff and water pollution. | **Rain-Safe Plant Doctor** blocks spray recommendations when 48h rain probability `>= 60%` or rainfall `>= 15 mm`, with zero specific chemical dosages. |
| Rural button-phone farmers are excluded from smartphone/internet-only apps. | **DS/GN Geo-Targeted Normal SMS** (`<= 96` UTF-16 SI/TA, `<= 159` GSM-7 EN) with two-way `Reply 1 = Done` & `Reply 2 = Damage SOS`. |
| Officers lack DS-scoped SOS triage and cross-district crop balance visibility. | **Zone-Locked Officer Portal** (`AGRI-KAL-BUL-2026`), cooldown-protected broadcasts, AI-ranked triage, and Zero-Waste Crop Balance routing. |

---

## 3. Key Features

### Farmer Portal (Trilingual Mobile-First PWA + Feature-Phone SMS)
- **Live + 10-Year Weather & 48h Safe Spray Window:** Fetches Open-Meteo 72h forecast + 10-year historical anomaly (`GET /api/weather/{ds_id}`) and surfaces safe 3h+ daylight spray blocks (`wind < 15 km/h`, `rain = 0 mm`).
- **Rain-Safe Vision Plant Doctor (`POST /api/plant-doctor`):** Leaf photo check across 8 common Sri Lankan diseases (`data/diseases.json`) paired with deterministic 48h Rain Guard and non-dosage DOA IPM steps.
- **Beginner Soil Mode (`POST /api/crop-plan`):** Soil photo + budget check against 5 DOA-referenced core crops (`paddy`, `chilli`, `tomato`, `carrot`, `potato` in `data/crops.json`).
- **72h Pre-Disaster Rescue Plans (`data/rescue_plans.json`):** Action checklists for `flood`, `drought`, and `heavy_rain` across `0-6h`, `6-24h`, and `24-72h` windows in `si`, `ta`, and `en`.
- **Deterministic Impact Counter (`POST /api/todo-complete`):** Tracks action-triggered savings (`4,000 L` water, `15 kg` fertilizer, `Rs. 4,500`, `2.5 kWh` energy, `46.2 kg CO2e` per acre protected).

### Government Officer Portal (DS Zone-Locked)
- **Officer Zone-Lock (`POST /api/auth/officer-claim`):** Special DS codes (`AGRI-{DISTRICT}-{DS}-2026`) or single-use invites (`NOVA-INV-...`) bind one officer per DS division (`403 DS_ALREADY_CLAIMED` on duplicates).
- **DS-Scoped Broadcasts & Cooldown (`POST /api/alerts/send`):** Derives `ds_id` strictly from verified JWT—never from request bodies—and enforces a 30-minute per-DS cooldown (`429 SMS_COOLDOWN`).
- **Damage Reports & Officer Dashboard (`POST /api/damage-report`, `GET /api/officer/dashboard`):** Aggregates DS-isolated damage reports, completed farmer actions, impact totals, and SMS logs.
- **Kalutara Monsoon Flood Demo (`data/flood_scenario.json`):** Demonstrates `KAL-BUL` **92% risk / ETA 6h** override, **8/8** Kalutara farmer delivery with **0/16** leak to Anuradhapura/Nuwara Eliya, and **3.5 acres → `161.7 kg CO2e` saved** (`@ 46.2 kg/acre`).

---

## 4. Tech Stack & Architecture

- **AI & Agents (`ai/`):** Python, Google Gemini (`google-genai`), Google ADK (`google-adk`), Pydantic v2 (`RiskAlertOut`, `PlantDiagnosis`, `SoilCropPlan`, `CropExplorerOut`, `TriageResult`), `AI_MODE=auto|live|cache`.
- **Backend & Data (`backend/`, `data/`):** Python 3.11+, FastAPI, SQLite (`backend/db.py` + migrations), PyJWT (`HS256`), `bcrypt`, Open-Meteo API + 12 offline DS JSON fallbacks, Twilio SMS + dry-run engine.
- **Frontend (`frontend/`):** React 18 + Vite + Tailwind + Leaflet PWA *(scaffolded; UI integration scheduled for Day 3)*.

```text
Farmer PWA (SI/TA/EN) ──┐                      ┌──► Open-Meteo Forecast & 10y Archive
Officer Map (Zone-Lock) ┼─► FastAPI (backend/) ┼──► Offline Fallback JSON (12 DS files)
Feature Phone (SMS 1/2) ┘   (JWT, SQLite,      └──► nova_ai (ai/ — Gemini + ADK)
                             Rain Guard,            └─► AI_MODE=auto|live|cache
                             Impact Counter)
```

---

## 5. Dataset & Validation Summary

All datasets live in `data/` using strict `snake_case` keys and `KAL-BUL` `ds_id` format:

| Dataset / Script | Contents & Coverage |
| :--- | :--- |
| [`data/ds_divisions.json`](data/ds_divisions.json) | **12 DS Divisions** (`KAL-BUL/AGA/PAL/BER`, `ANU-NUW/KEK/THA/MED`, `NUE-NUE/WAL/HAN/KOT`), trilingual names, lat/lon, DOA soil zones, GN samples, core crops |
| [`data/crops.json`](data/crops.json) & [`data/diseases.json`](data/diseases.json) | **5 core crops** (`paddy`, `chilli`, `tomato`, `carrot`, `potato`) + **8 diseases** (DOA-style, zero chemical dosages, `rain_sensitive`) |
| [`data/sample_farmers.json`](data/sample_farmers.json) | **24 synthetic demo farmers** (`+94700000001`–`+94700000024`), 2 per DS across all 12 DS (`"demo_data": true`) |
| [`data/fallback/`](data/fallback) & [`data/mock/`](data/mock) | **12 offline weather JSONs** + API envelope mocks (`weather_KAL-BUL.json`, `dashboard.json`) |
| [`data/test_images/`](data/test_images) | **11 labeled test images** (`leaf_01..08.jpg`, `soil_01..03.jpg`) + [`LABELS.md`](data/test_images/LABELS.md) |
| [`data/impact_factors.json`](data/impact_factors.json) | Per-acre factors (`4000 L`, `15 kg`, `Rs. 4500`, `2.5 kWh`, `46.2 kg CO2e`) with explicit `assumption` & `source` |
| [`data/rescue_plans.json`](data/rescue_plans.json) | **3 hazards (`flood`, `drought`, `heavy_rain`) × 3 windows (`0-6h`, `6-24h`, `24-72h`) × 3 languages** + `rp_disease_rain` |
| [`data/supply_demand.json`](data/supply_demand.json) | **22 DS entries + 15 district summaries (`5 crops × 3 districts`)** + salvage transfer matches (`"demo_data": true`) |
| [`data/flood_scenario.json`](data/flood_scenario.json) | Kalutara 4-DS flood override (`KAL-BUL` 92% / ETA 6h), geo-filter proof (8 KAL vs 16 ANU/NUE), 3.5-acre impact summary |
| [`data/demo_inputs.json`](data/demo_inputs.json) | **63 deterministic AI inputs** (`8` leaf, `3` soil, `36` risk alerts, `10` crop explorer, `6` triage) |

### Verified Automated Checks
- `python data/scripts/validate_data.py` → **24 JSON files checked · `RESULT: PASS` (0 errors, 8 existing warnings)**
- `pytest ai/tests -q` (with `PYTHONPATH=ai`) → **96 passed**
- `pytest backend/tests -q` → **174 passed, 1 skipped** (`test_real_nova_ai_cache_mode` skipped when `nova_ai` is not co-installed)

---

## 6. Quick Setup & Run Instructions

Run from the repository root (`team-nova-climate-agri/`):

```powershell
# 1. Create virtual environment & install backend dependencies
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend\requirements.txt

# 2. Validate all datasets (stdlib only — no extra deps needed)
python data\scripts\validate_data.py

# 3. Run automated test suites
$env:PYTHONPATH = "ai"
pytest ai\tests -q
pytest backend\tests -q

# 4. Initialize isolated demo DB & start FastAPI server (PowerShell)
$env:NOVA_SKIP_DOTENV = "1"
$env:JWT_SECRET = "local-dev-secret-at-least-32-bytes-long-12345"
$env:DEMO_MODE = "1"
$env:SMS_DRY_RUN = "1"
$env:AI_MODE = "cache"
$env:NOVA_DATA_DIR = "data"
$env:NOVA_AI_PATH = "ai"
python -m backend.manage init-db
python -m backend.manage seed-demo
uvicorn backend.main:app --reload --port 8000
```

> Open Swagger UI at `http://127.0.0.1:8000/docs` or `GET http://127.0.0.1:8000/health`. See [`backend/MANUAL_TESTING.md`](backend/MANUAL_TESTING.md) for full curl/PowerShell walkthroughs.

---

## 7. Team Nova Roles

| Member | Ownership | Scope |
| :--- | :--- | :--- |
| **Member 1 (Team Lead)** | `ai/` | Google Gemini + ADK agents, Pydantic v2 schemas, prompts, smoke runner & AI cache |
| **Member 2** | `backend/` | FastAPI endpoints, SQLite migrations, PyJWT/bcrypt auth, Open-Meteo, Rain Guard, Impact Counter & Twilio SMS |
| **Member 3** | `frontend/` | Mobile-first React 18 PWA, Leaflet DS Risk Map, trilingual UI & voice playback *(in progress)* |
| **Member 4** | `data/`, `docs/`, `README.md` | 12-DS truth datasets, data validator, API contract sync, QA test gates & Pitch Deck |
