# Team Nova — Locked API Contract (Day 3 Core-16 Gate)

> **Owner:** Member 4 (Data / QA / Pitch) · **Last Synced:** 2026-12-08 against `backend/main.py`, `backend/routes/*.py` (`auth.py`, `weather.py`, `plots.py`, `todos.py`, `features.py`, `alerts.py`, `ai_features.py`, `officer.py`, `demo.py`), `backend/*.py` (`envelope.py`, `deps.py`, `weather_service.py`, `impact.py`, `sms.py`, `crop_balance.py`, `flood_simulation.py`, `dashboard.py`, `risk.py`, `tasks.py`, `todo_rules.py`, `phone.py`, `rain_guard.py`, `rescue_plans.py`), `ai/nova_ai/schemas.py`, and `frontend/src/api/client.js`.  
> **Contract Change Rule:** Any route, key, status code, or schema change requires a `CONTRACT CHANGE:` note here, alignment in affected `data/` / `docs/` artifacts, and sign-off from Technical Lead (M1) and affected owners (M2/M3/M4).

---

## 1. JSON Envelope, Headers & Security Rules

All request and response JSON keys MUST use **`snake_case`**.

### Success Envelope (`backend/envelope.py: ok(data)`)
```json
{
  "status": "ok",
  "data": {},
  "error": null
}
```

### Error Envelope (`backend/envelope.py: error(code, message)`)
```json
{
  "status": "error",
  "data": null,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error description"
  }
}
```

### Auth & Jurisdiction Guardrails
- **Auth Header:** `Authorization: Bearer <jwt>` (`get_current_user()`, `require_farmer()`, `require_officer()`).
- **Jurisdiction Rule:** Never trust `ds_id` from a client request body after registration — every authenticated endpoint derives `user_id`, `role`, `ds_id`, and `is_demo` from the verified JWT and re-checks the SQLite `users` row.
- **Identity Isolation (`is_demo`):** Demo accounts (`is_demo = 1`) and production accounts (`is_demo = 0`) never mix in dashboards, SMS recipient queries, relief queues, or flood simulations.
- **Auth Failure Uniformity:** Missing, malformed, expired, tampered, or mode-disallowed JWTs all return HTTP `401 UNAUTHORIZED` (`WWW-Authenticate: Bearer`).
- **Phone Normalization (`backend/phone.py`):** Sri Lankan mobile numbers (`07XXXXXXXX`, `7XXXXXXXX`, `+947XXXXXXXX`, `947XXXXXXXX`, spaces/hyphens allowed) normalize to canonical E.164 `+947XXXXXXXX`.

---

## 2. Pilot Geo Scope (`ds_id`) & Officer Provisioning

### Valid `ds_id` Values (12 Pilot DS Divisions)
| District | `ds_id` Values |
| :--- | :--- |
| Kalutara (`KAL`) | `KAL-BUL`, `KAL-AGA`, `KAL-PAL`, `KAL-BER` |
| Anuradhapura (`ANU`) | `ANU-NUW`, `ANU-KEK`, `ANU-THA`, `ANU-MED` |
| Nuwara Eliya (`NUE`) | `NUE-NUE`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT` |

### Provisioning Rules (Core-16 Area `a`)
- **Demo Officer Claim (`DEMO_MODE=1`):** `claim_code` matches `AGRI-{DISTRICT}-{DS}-2026` (verified against `data/officer_codes.json` when present, else regex + `VALID_DS_IDS`). Creates `is_demo=1, provenance="demo_claim"`.
- **Production Officer Invite (`OFFICER_INVITES_ENABLED=1`):** Single-use expiring `NOVA-INV-...` invitation bound to a `ds_id`. Creates `is_demo=0, provenance="invite"`. When disabled (`503`), demo claim codes are also rejected if `DEMO_MODE=0`.
- **Farmer Self-Registration (`DEMO_MODE=1` only):** Creates `is_demo=1, provenance="self_registered_unverified"`, returning `verification_status: "unverified"`. When `DEMO_MODE=0`, returns `503 SERVICE_UNAVAILABLE` until verified farmer registration (OTP / officer approval) is enabled.

---

## 3. Implemented Backend Endpoints (19 Routes)

| # | Method & Path | Auth / Role | Status Codes |
| :--- | :--- | :--- | :--- |
| 0 | `GET /health` | Public | `200` |
| 1 | `POST /api/auth/officer-claim` | Public (Claim / Invite Code) | `201`, `400`, `403`, `409`, `422`, `429`, `503` |
| 2 | `POST /api/auth/farmer-register` | Public (`DEMO_MODE=1` only) | `201`, `400`, `409`, `422`, `429`, `503` |
| 3 | `POST /api/auth/login` | Public | `200`, `401`, `422`, `429` |
| 4 | `GET /api/weather/{ds_id}` | Public | `200`, `404`, `503` |
| 5 | `GET /api/weather/{ds_id}/spray-window` | Public | `200`, `404`, `503` |
| 6 | `GET /api/plots` | Farmer (JWT) | `200`, `401`, `403` |
| 7 | `POST /api/plots` | Farmer (JWT) | `201`, `400`, `401`, `403`, `409`, `422` |
| 8 | `GET /api/todos/{plot_id}?lang=si\|ta\|en` | Farmer (JWT) | `200`, `401`, `403`, `404`, `422` |
| 9 | `POST /api/todo-complete` | Farmer (JWT) | `200`, `401`, `403`, `404`, `409`, `422` |
| 10 | `GET /api/impact/me` | Farmer (JWT) | `200`, `401`, `403` |
| 11 | `POST /api/plant-doctor` | Farmer (JWT, multipart) | `200`, `400`, `401`, `403`, `422`, `503` |
| 12 | `POST /api/crop-plan` | Farmer (JWT, multipart) | `200`, `400`, `401`, `403`, `422`, `503` |
| 13 | `POST /api/damage-report` | Farmer (JWT, JSON or multipart) | `201`, `400`, `401`, `403`, `422` |
| 14 | `GET /api/damage-report/{report_id}` | Farmer owner or same-DS Officer | `200`, `401`, `403`, `404` |
| 15 | `POST /api/alerts/send` | Officer (JWT) | `200`, `401`, `403`, `422`, `429`, `503` |
| 16 | `GET /api/officer/dashboard` | Officer (JWT) | `200`, `401`, `403` |
| 17 | `GET /api/officer/supply-demand` | Officer (JWT) | `200`, `401`, `403`, `503` |
| 18 | `POST /api/demo/simulate-flood` | Demo Officer (`DEMO_MODE=1`) | `200`, `401`, `403`, `503` |
| 19 | `POST /api/demo/reset` | Demo Officer (`DEMO_MODE=1`) | `200`, `401`, `403`, `503` |

---

### Area (a) & (b): Auth, Officer Claim, Farmer Register & Plots

#### `GET /health` — Public
```json
{
  "service": "nova-api",
  "status": "healthy",
  "sms_dry_run": true,
  "demo_mode": true,
  "ai_mode": "cache"
}
```

#### `POST /api/auth/officer-claim` — Public (`201`)
**Request JSON (`OfficerClaimRequest`):**
```json
{
  "phone": "+94770000101",
  "password": "OfficerPass#2026",
  "claim_code": "AGRI-KAL-BUL-2026"
}
```
**Response `201` (`data`):**
```json
{
  "token": "<jwt>",
  "role": "officer",
  "ds_id": "KAL-BUL",
  "account_type": "demo"
}
```
**Errors:** `400 BAD_REQUEST`, `403 DS_ALREADY_CLAIMED`, `409 BAD_REQUEST` (duplicate phone), `422 VALIDATION_ERROR`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE`.

#### `POST /api/auth/farmer-register` — Public (`DEMO_MODE=1` only, `201`)
**Request JSON (`FarmerRegisterRequest`):**
```json
{
  "phone": "+94700000099",
  "password": "NovaFarmer#2026",
  "ds_id": "KAL-BUL",
  "name": "K. Perera"
}
```
(`name` is optional; `ds_id` is validated against the 12 pilot DS IDs at registration only.)  
**Response `201` (`data`):**
```json
{
  "token": "<jwt>",
  "role": "farmer",
  "ds_id": "KAL-BUL",
  "account_type": "demo",
  "verification_status": "unverified",
  "note": "Demo identity. Verified farmer registration is pending the production registration contract."
}
```
**Errors:** `400 BAD_REQUEST`, `409 BAD_REQUEST` (duplicate phone), `422 VALIDATION_ERROR`, `429 RATE_LIMITED`, `503 SERVICE_UNAVAILABLE` (when `DEMO_MODE=0`).

#### `POST /api/auth/login` — Public (`200`)
**Request JSON (`LoginRequest`):**
```json
{
  "phone": "+94700000001",
  "password": "NovaDemo#2026"
}
```
**Response `200` (`data`):**
```json
{
  "token": "<jwt>",
  "role": "farmer",
  "ds_id": "KAL-BUL",
  "account_type": "demo"
}
```
**Errors:** `401 UNAUTHORIZED`, `422 VALIDATION_ERROR`, `429 RATE_LIMITED`.

#### `GET /api/plots` — Farmer JWT (`200`)
**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "plots": [
    {
      "plot_id": 1,
      "name": "East Paddy Plot",
      "crop_id": "paddy",
      "acres": 2.5,
      "ds_id": "KAL-BUL",
      "created_at": "2026-12-08T08:30:00Z"
    }
  ],
  "plot_count": 1,
  "total_acres": 2.5
}
```

#### `POST /api/plots` — Farmer JWT (`201`)
**Request JSON:**
```json
{
  "name": "East Paddy Plot",
  "crop_id": "paddy",
  "acres": 2.5
}
```
(`crop_id` must exist in `data/crops.json`; `0 < acres <= 1000.0`; max 50 plots per farmer; duplicate plot name for same farmer returns `409 BAD_REQUEST`.)  
**Response `201` (`data`):** Same object shape as an item in `GET /api/plots` (`plot_id`, `name`, `crop_id`, `acres`, `ds_id`, `created_at`).

---

### Area (c) & (d): Deterministic To-Do Issuance, Task Completion & Impact Counter

#### `GET /api/todos/{plot_id}?lang=si|ta|en` — Farmer JWT (`200`)
Issues deterministic weather- and crop-gated tasks for a farmer-owned plot (`backend/todo_rules.py` + `backend/tasks.py`) and returns integer `task_id` values needed by `POST /api/todo-complete`. Returns `404 NOT_FOUND` if `plot_id` is absent or belongs to another user.

**Response `200` (`data`):**
```json
{
  "plot_id": 1,
  "plot_name": "East Paddy Plot",
  "crop_id": "paddy",
  "acres": 2.5,
  "ds_id": "KAL-BUL",
  "tasks": [
    {
      "task_id": 1,
      "action": "clear_drainage",
      "title": "...",
      "reason": "...",
      "status": "open",
      "completed_at": null,
      "completed": false
    }
  ],
  "task_count": 1,
  "open_task_count": 1,
  "status": "tasks_issued",
  "rain_guard": { "active": true, "reason": "...", "max_rain_prob_48h_pct": 84, "total_rain_48h_mm": 12.4, "threshold_prob_pct": 60, "threshold_mm": 5.0 },
  "ruleset_version": "...",
  "ruleset_basis": "...",
  "potential_impact_if_completed": {
    "water_saved_l": 10000.0,
    "fertilizer_saved_kg": 37.5,
    "cost_saved_lkr": 11250.0,
    "energy_saved_kwh": 6.25,
    "emissions_avoided_kg_co2e": 115.5,
    "basis": "model_estimate",
    "note": "Estimates based on approved per-acre coefficients (not measured values)"
  },
  "impact_basis": "model_estimate",
  "repeat_policy": "one_credit_per_issued_task_until_repeat_policy_approved",
  "lang": "si"
}
```

#### `POST /api/todo-complete` — Farmer JWT (`200`)
**Optional Header:** `Idempotency-Key` (`^[A-Za-z0-9_.:-]{8,64}$`, scoped to one `task_id`; re-using the same key for a different `task_id` returns `409 BAD_REQUEST`).

**Request JSON (`TodoCompleteRequest`):**
```json
{
  "task_id": 1
}
```
> **IMPORTANT (`CONTRACT CHANGE:` QA-007 P0-A):** `action`, `acres`, and `plot_id` are **retired** client inputs. Supplying any of them returns **`422 VALIDATION_ERROR`**. Acreage and action are always resolved server-side from the issued task + plot record. Repeat submissions for an already completed `task_id` are idempotent (`already_completed: true`) and never double-credit impact.

**Response `200` (`data`):**
```json
{
  "task_id": 1,
  "todo_log_id": 1,
  "action": "clear_drainage",
  "acres": 2.5,
  "acres_source": "plot_record",
  "plot_id": 1,
  "completed_at": "2026-12-08T08:40:00Z",
  "impact": {
    "water_saved_l": 10000.0,
    "fertilizer_saved_kg": 37.5,
    "cost_saved_lkr": 11250.0,
    "energy_saved_kwh": 6.25,
    "emissions_avoided_kg_co2e": 115.5,
    "basis": "model_estimate",
    "note": "Estimates based on approved per-acre coefficients (not measured values)"
  },
  "impact_basis": "model_estimate",
  "already_completed": false,
  "repeat_policy": "one_credit_per_issued_task_until_repeat_policy_approved"
}
```
**Impact Formula (`backend/impact.py`, deterministic per acre):** `4000 L` water, `15 kg` fertilizer, `Rs. 4500`, `2.5 kWh`, `round(15*3.0 + 2.5*0.5, 1) = 46.2 kg CO2e/acre` (`115.5 kg` for `2.5 acres`; `161.7 kg` for `3.5 acres`).

#### `GET /api/impact/me` — Farmer JWT (`200`)
**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "completed_task_count": 2,
  "excluded_invalid_tasks": 0,
  "server_issued_task_count": 2,
  "legacy_task_count": 0,
  "plot_count": 2,
  "total_acres_protected": 3.5,
  "total_impact": {
    "water_saved_l": 14000.0,
    "fertilizer_saved_kg": 52.5,
    "cost_saved_lkr": 15750.0,
    "energy_saved_kwh": 8.75,
    "emissions_avoided_kg_co2e": 161.7,
    "basis": "model_estimate",
    "note": "Estimates based on approved per-acre coefficients (not measured values)"
  },
  "impact_basis": "model_estimate",
  "recent_completions": [
    {
      "todo_log_id": 2,
      "task_id": 2,
      "action": "clear_drainage",
      "acres": 1.0,
      "plot_id": 2,
      "completed_at": "2026-12-08T08:42:00Z"
    }
  ]
}
```

---

### Area (e) & (h): Weather, Spray Window, Plant Doctor, Soil Crop Plan & Crop Explorer

#### `GET /api/weather/{ds_id}` — Public (`200`)
Fetches live Open-Meteo data (6h cache TTL in SQLite) with automatic stale/offline fallback from `data/fallback/weather_{ds_id}.json`. **STALE_TTL_S = 21600s (6 hours)**; expired fallback files (> 6h old or non-contiguous hourly timestamps) return `503 SERVICE_UNAVAILABLE`.

**Response `200` (`data`):** Includes `ds_id`, `district`, `name_en`, `coordinates`, `timezone: "Asia/Colombo"`, `units`, `source` (`live` | `cached` | `stale_cache` | `fallback`), `fetched_at`, `data_age_s`, `forecast_coverage_hours`, `current` (`observed_at`, `temp_c`, `humidity_pct`, `rain_mm`, `wind_kmh`, `weather_code`, `condition`), `hourly_72h[]` (`time` with `+05:30`, `temp_c`, `humidity_pct`, `rain_mm`, `rain_prob_pct`, `wind_kmh`), `daily[]` (`date`, `rain_mm`, `rain_prob_max_pct`, `temp_max_c`, `temp_min_c`), `spray_window_48h`, `history_source`, `history_summary`, `risk_pct: null`, `risk_level: null`, `hazard: null`, `eta_hours: null`, `risk_status: "formula_pending_approval"`.

#### `GET /api/weather/{ds_id}/spray-window` — Public (`200`)
Projection of `GET /api/weather/{ds_id}` without the 10-year archive lookup so both endpoints always agree on the 48h Rain Guard / spray window.
**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "source": "live",
  "data_age_s": 0.4,
  "timezone": "Asia/Colombo",
  "forecast_coverage_hours": 72,
  "spray_window_48h": {
    "is_safe_now": false,
    "safe_windows": [],
    "next_safe_window": null,
    "blocked_hours": 18,
    "reason": "..."
  }
}
```

#### `POST /api/plant-doctor` — Farmer JWT (`multipart/form-data`, `200`)
**Form Fields:** `image` (file, JPEG/PNG/WEBP <= `MAX_UPLOAD_BYTES`), `crop` (e.g. `"paddy"` — validated against `data/crops.json`), `lang` (`"si"|"ta"|"en"`, default `"si"`).  
**Rain Guard Authority:** `backend/weather_service.py` + `backend/rain_guard.py` always override AI spray advice when rain guard is active OR weather is unknown/stale (`ai_treatment_steps_suppressed: true`, `treatment_steps_source: "deterministic_rain_guard_hold"`, `rain_warning_source: "deterministic_rain_guard_hold"`, `spray_now: false`).

**Response `200` (`data`):**
`disease_id`, `name`, `confidence`, `diagnosis_status` (`likely` | `uncertain` | `unknown`), `confirmed: false`, `spray_now`, `rain_warning`, `rain_warning_source`, `treatment_steps[]`, `treatment_steps_source`, `ai_treatment_steps_suppressed`, `treatment_hold_reason`, `ai_spray_now`, `advisory`, `is_fallback`, `crop`, `lang`, `rain_guard`, `crop_catalog_source`, `ai_mode`.

#### `POST /api/crop-plan` — Farmer JWT (`multipart/form-data`, `200`)
**Form Fields:** `image` (soil photo), `budget_rs` (`> 0`), `acres` (`> 0`), `lang` (`"si"|"ta"|"en"`, default `"si"`).  
**Response `200` (`data`):** `ds_id`, `soil_type`, `soil_type_basis: "ai_visual_estimate_not_lab_test"`, `top_crops[]` (`crop_id`, `suitability_pct`, `est_cost_rs`, `within_budget`, `reason`), `cost_plan` (dict of floats), `cost_plan_complete`, `cost_plan_crop_id`, `cost_source`, `budget_rs`, `acres`, `is_fallback`, `lang`, `ai_mode`.

#### `POST /api/crop-explorer` — Planned Integration Gap (Core-16 Area `e`)
- **Status in Codebase (`2026-12-08`):**
  1. **AI Module Ready (`ai/nova_ai/agents/crop_explorer_agent.py` + `ai/nova_ai/schemas.py`):** Exposes `CropExplorerOut` (`{crop: str, verified: bool, guide: str, sources: list[str], is_fallback: bool}`). Exact normalized matches to the 5 core crops (`paddy`, `chilli`, `tomato`, `carrot`, `potato` + `si`/`ta`/English aliases) are served deterministically from `data/crops.json` + `data/diseases.json` (`verified: true`); other crops use grounded `google_search` (`verified: false`).
  2. **Backend (`backend/routes/ai_features.py`):** **NOT YET WIRED** (currently returns `404 NOT_FOUND`).
  3. **Frontend Mock (`frontend/src/api/client.js`):** Currently mocks **`POST /api/crop-explore`** (missing trailing `r`) with `{query, lang}` instead of Document 00's **`POST /api/crop-explorer`** `{crop_name, lang}`.
- **Recommended Locked Shape (for M2/M3 alignment):** `POST /api/crop-explorer` (Farmer JWT, JSON `{ "crop_name": "brinjal", "lang": "si" }`) returning `CropExplorerOut`.

---

### Area (f), (g) & (i): Damage Report, Officer Dashboard, Supply-Demand & Flood Simulation

#### `POST /api/damage-report` — Farmer JWT (`201`)
Accepts **either** `application/json` **or** `multipart/form-data` (with optional `photo` JPEG/PNG/WEBP; bytes are validated, SHA-256 hashed, and discarded — never written to disk). `ds_id` is always taken from JWT.

**Request Fields (`DamageReportRequest`):**
```json
{
  "description": "Bund breached; paddy flooded at east corner.",
  "crop_id": "paddy",
  "acres_affected": 2.5,
  "gn_name": "Delmella",
  "lat": 6.6525,
  "lon": 80.1776
}
```
(`lat` and `lon` must either both be supplied within Sri Lanka bounds or both omitted.)

**Response `201` (`data`):** `report_id`, `ds_id`, `description`, `crop_id`, `acres_affected`, `gn_name`, `status` (`"pending"`), `reported_at`, `lat`, `lon`, `has_photo`, `photo_sha256`, `assessment_status` (`"unverified"`).

#### `GET /api/damage-report/{report_id}` — Owner Farmer or Same-DS Officer (`200`)
Cross-DS, cross-farmer, or cross-identity-class (`is_demo`) lookups return **`404 NOT_FOUND`**. Never returns officer claim codes.  
**Response `200` (`data`):** Includes `_report_row_to_dict` fields plus `claim_slip`:
```json
{
  "report_id": 1,
  "...": "...",
  "claim_slip": {
    "report_id": 1,
    "farmer_name": "Nimal Perera",
    "ds_id": "KAL-BUL",
    "ds_name_en": "Bulathsinhala",
    "ds_name_si": "බුලත්සිංහල",
    "ds_name_ta": "புலத்சிங்கள",
    "gn_name": "Delmella",
    "crop_id": "paddy",
    "acres_affected": 2.5,
    "hazard": null,
    "triage_priority": null,
    "assessment_status": "unverified",
    "reported_at": "2026-12-08T08:45:00Z",
    "slip_status": "requires_officer_verification"
  }
}
```
**Triage Sync Gap (Core-16 Area `f`):** `ai/nova_ai/agents/triage_agent.py` + `TriageResult` (`urgency`, `reason`, `priority_score`, `is_fallback`) are implemented in `ai/`, while `backend/dashboard.py` & `backend/routes/features.py` currently return `triage_priority: null` and `triage_reason: null` (`relief_queue_order: "reported_at_asc_id_asc"` — chronological FIFO pending backend triage integration).

#### `GET /api/officer/dashboard` — Officer JWT (`200`)
Everything is scoped to the officer's verified `ds_id` and `is_demo` class (except `ds_markers`, which shows all 12 DS map pins).
**Response `200` (`data`) Top-Level Keys:**
- `ds_id`, `account_type` (`"demo"` | `"production"`), `registered_farmers`
- `damage_reports[]`, `relief_queue[]`, `relief_queue_order` (`"reported_at_asc_id_asc"`)
- `completed_tasks[]`, `total_acres_protected`, `total_impact`, `excluded_invalid_tasks`
- `impact_totals` (`actions_completed`, `farmers_protected`, `acres_protected`, `water_l`, `fertilizer_kg`, `money_rs`, `energy_kwh`, `co2e_kg`, `basis`, `label`)
- `sms_history[]`, `sms_stats` (`total_dispatches`, `dry_run_dispatches`, `total_recipients`, `total_sent`, `total_failed`, `total_delivered: null`, `total_replies: null`, `reply_1_confirmed: null`, `reply_2_damage_sos: null`, `delivery_receipts_status: "not_integrated"`, `two_way_status: "not_enabled"`, `active_cooldowns[]`)
- `risk_pct`, `risk_level`, `hazard`, `eta_hours`, `risk_status` (from `backend/risk.py`; `null` / `"formula_pending_approval"` unless overlaid by an active simulation for a demo officer)
- `ds_markers[12]`, `risk_summary`, `simulation`, `map_coordinate_source` (from `backend/dashboard.py`)

#### `GET /api/officer/supply-demand` — Officer JWT (`200`)
Implemented in `backend/routes/officer.py` + `backend/crop_balance.py` using `data/supply_demand.json` and `data/ds_divisions.json`.
**Response `200` (`data`):**
- `officer_ds_id`, `demo_data: true`
- `entries[]` (22 rows flagged with `in_jurisdiction: bool`, `matches_dataset_record: bool`)
- `crop_totals[]` (5 crops)
- `salvage`: `{ transfers[], unmatched_deficits[], undefined_zero_demand[], allocation_status: "proposed_pending_approval", matches_dataset_suggestions: bool }` (`involves_jurisdiction: bool` on each transfer; distance = haversine straight-line km)
- `provenance`: `{ dataset: "data/supply_demand.json", version, season, disclaimer, yield_basis: "assumption", yield_status: "needs_check", basis: "demo_estimate", classification_rule: "surplus if balance/demand >= 0.10, deficit if <= -0.10", classification_status: "proposed_pending_approval", distance_basis, coordinate_source, dataset_record_mismatches, not_included }`

#### `POST /api/demo/simulate-flood` — Demo Officer Only (`DEMO_MODE=1`, `200`)
Loads `data/flood_scenario.json` via `backend/flood_simulation.py`. Idempotent (`already_active`). **Never sends SMS automatically** (`automatic_dispatch: false`, `real_sms_possible: false`). Returns simulated DS risk overlay (`ds_risks[]`), `own_ds_affected`, `own_ds_prefilled_alert` (for optional officer-triggered dry-run `POST /api/alerts/send`), and `rescue_plans` review status (`review_status`, `publishable`). Returns `503` when `DEMO_MODE=0` and `403 FORBIDDEN_ROLE` for production officers.

#### `POST /api/demo/reset` — Demo Officer Only (`DEMO_MODE=1`, `200`)
Marks the active `demo_simulations` row as `ended` without erasing `users`, `plots`, `issued_tasks`, `todo_log`, `damage_reports`, or `sms_log` (including active SMS cooldowns).
**Response `200` (`data`):**
```json
{
  "reset": true,
  "simulation_id": 1,
  "ended_at": "2026-12-08T09:00:00Z",
  "already_reset": false,
  "preserved": ["users", "plots", "issued_tasks", "todo_log", "damage_reports", "sms_log"]
}
```

---

### Area (j): Approved SMS Behaviour & No Two-Way Reply (`Reply 1 / 2` Retired)

#### `POST /api/alerts/send` — Officer JWT (`200`)
**Request JSON (`AlertSendRequest`):**
```json
{
  "message": "ගංවතුර අවදානම 92%, පැය 6කින්. කාණු පිරිසිදු කර පොහොර යොදන්න එපා. Farmer App හි Done/SOS බලන්න.",
  "lang": "si"
}
```
- **Segment & Content Validation (`backend/sms.py`):** Max 2 segments (**<= 96 UTF-16 code units** for UCS-2 Sinhala/Tamil; **<= 159 GSM-7 septets** for ASCII/English). Raw rainfall units (`mm`, `millimetres`, `මි.මී.`, `මිලිමීටර`, `மி.மீ.`, `மில்லிமீட்டர்`) are rejected with **`422 VALIDATION_ERROR`**.
- **Dry-Run & Production Gates:** `real_sms_allowed()` returns `True` **ONLY** when `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE!=1`, and the caller is a production officer (`is_demo=0`). Even then, each recipient must have both `phone_verified_at` and `sms_consent_at` set and a non-synthetic canonical SL number (`real_eligible_count`, `real_ineligible_reasons`).
- **Cooldown:** Enforced atomically per `(ds_id, is_demo)` via `BEGIN IMMEDIATE` in SQLite; active cooldown returns **`429 SMS_COOLDOWN`**.

#### No Inbound Two-Way SMS Webhook (`POST /api/sms/inbound` Does Not Exist)
> **APPROVED POLICY (`2026-12-08`):** `POST /api/sms/inbound` is **NOT implemented** (`two_way_status: "not_enabled"`). Outbound SMS alerts MUST NOT instruct farmers to `"Reply 1"` or `"Reply 2"`.
- SMS is **one-way outbound advisory only**.
- Farmers confirm task completion and credit Impact Counter points via the **Farmer PWA (`GET /api/todos/{plot_id}` + `POST /api/todo-complete`)** and report crop damage via **Farmer PWA SOS (`POST /api/damage-report`)**.

---

## 4. Standard Error Codes

| HTTP Status | `error.code` | Emitted By |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Invalid claim/invite code, weak password, invalid/oversized image upload |
| `401` | `UNAUTHORIZED` | Missing/invalid/expired JWT or wrong login credentials |
| `403` | `DS_ALREADY_CLAIMED` | `ds_id` already claimed for this identity class |
| `403` | `FORBIDDEN_ROLE` | Farmer calling officer endpoint, officer calling farmer endpoint, or production officer calling demo route |
| `404` | `NOT_FOUND` | Unknown route, out-of-scope `ds_id`, unknown `plot_id` / `task_id` / `report_id` |
| `405` | `METHOD_NOT_ALLOWED` | Wrong HTTP method on valid route |
| `409` | `BAD_REQUEST` | Duplicate phone on `/officer-claim` or `/farmer-register`, duplicate plot name, or `Idempotency-Key` reused on different `task_id` |
| `422` | `VALIDATION_ERROR` | Pydantic schema error, retired `{action, acres, plot_id}` on `/api/todo-complete`, invalid `Idempotency-Key`, raw `mm` or `>2` segments in SMS |
| `429` | `RATE_LIMITED` | IP claim/login rate limit or per-phone failed login limit exceeded |
| `429` | `SMS_COOLDOWN` | DS SMS cooldown active (`SMS_COOLDOWN_MIN`) |
| `500` | `INTERNAL_ERROR` | Unhandled server exception |
| `503` | `SERVICE_UNAVAILABLE` | Weather/AI/SMS provider unavailable, expired/missing fallback weather (>6h), or `DEMO_MODE=0` on demo/unverified routes |

---

## 5. Frontend (`frontend/src/api/client.js` @ `28b9f01`) vs Backend (`backend/`) Sync Status

| Feature | Frontend (`28b9f01`) | Backend (`backend/routes/`) | Status / Action Needed |
| :--- | :--- | :--- | :--- |
| **Todo Complete** | **Fixed (`28b9f01`):** `FarmerHome.jsx` fetches `/api/todos/${firstPlotId}` and sends `{task_id}` | `POST /api/todo-complete` requires `{task_id}` (`422` otherwise) | **ALIGNED** |
| **Crop Explorer** | **Fixed (`28b9f01`):** Calls `POST /api/crop-explorer` `{crop_name, lang}` (mock fallback on `NETWORK_ERROR` only) | Not yet wired in `ai_features.py` (currently returns `404`) | **M2 Pending:** Wire `POST /api/crop-explorer` using `ai/nova_ai/agents/crop_explorer_agent.py` |
| **Damage Triage UI** | **Updated (`28b9f01`):** `TriageList.jsx` displays `UNTRIAGED (Unverified)` when null; reads `priority_score`, `triage_priority`, `triage_reason` | Returns `triage_priority: null`, `triage_reason: null` (`triage_agent.py` not wired) | **ALIGNED FOR SAFE FALLBACK** (M2 optional wiring of `triage_agent.py`) |
| **Upload Hashing** | **Fixed (`28b9f01`):** `image.js` preserves JPEG/PNG/WEBP `<= 2 MB` untouched | Hashes / passes image bytes to `nova_ai` cache | **ALIGNED** (demo test images hit exact SHA cache keys) |
| **Officer Claim** | `client.js` mock expects `{code, name, phone, password}` | `POST /api/auth/officer-claim` expects `{phone, password, claim_code}` | Update live frontend request payload to `{phone, password, claim_code}` |
| **Login** | `client.js` mock checks `role`, `phone`, `pin \| password` | `POST /api/auth/login` expects `{phone, password}` | Send `{phone, password}` |
| **Farmer Register** | `GET/POST` not mocked in `client.js` (`demo/api.ts` only) | `POST /api/auth/farmer-register` | Wire live registration form to `/api/auth/farmer-register` |
| **Impact Summary** | `client.js` bundles inside `GET /api/plots` | Separate `GET /api/impact/me` | Call `/api/impact/me` on live backend |
| **Spray Window** | Not called separately | `GET /api/weather/{ds_id}/spray-window` | Optional projection supported |
| **Supply-Demand** | `client.js` calls `/api/supply-demand` | `GET /api/officer/supply-demand` | Update frontend path to `/api/officer/supply-demand` |
| **Demo Reset** | `client.js` calls `/api/demo/reset-flood` | `POST /api/demo/reset` | Update frontend path to `/api/demo/reset` |
| **Damage Report Get** | Not mocked in `client.js` | `GET /api/damage-report/{report_id}` | Wire claim slip view |

---

## 6. `CONTRACT CHANGE:` & Alignment Log

1. **`a76b601` — `DS_ALREADY_CLAIMED`:** Resolved to **`403 DS_ALREADY_CLAIMED`**.
2. **`7494d20` — Production Officer Invites:** `OFFICER_INVITES_ENABLED=1` (`NOVA-INV-...`) added; `AGRI-{DISTRICT}-{DS}-2026` restricted to `DEMO_MODE=1`.
3. **`DEV-009` (`cab852f..3cb3a77`) — Server-Issued Integer `task_id`:** `POST /api/todo-complete` now requires `{task_id}` from `GET /api/todos/{plot_id}` and rejects retired `action`/`acres`/`plot_id` with `422 VALIDATION_ERROR` (updated in `data/flood_scenario.json`, `data/scripts/validate_data.py`, and `frontend` `28b9f01`).
4. **`DEV-009` — Day-3 Endpoints Added:** `POST /api/auth/farmer-register`, `GET/POST /api/plots`, `GET /api/todos/{plot_id}`, `GET /api/impact/me`, `GET /api/weather/{ds_id}/spray-window`, `GET /api/damage-report/{report_id}`, `GET /api/officer/supply-demand`, `POST /api/demo/simulate-flood`, `POST /api/demo/reset`.
5. **`DEV-009` — SMS Verification, Consent & No Two-Way Reply:** `backend/sms.py` requires `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE!=1`, non-demo officer, and per-recipient `phone_verified_at` + `sms_consent_at`. `POST /api/sms/inbound` is not enabled (`two_way_status: "not_enabled"`), so `"Reply 1"` / `"Reply 2"` removed from `data/rescue_plans.json`, `data/flood_scenario.json`, and `docs/`.
6. **`28b9f01` (`origin/dev` `bfd7ae0`) — Frontend Alignment Fixes:** Updated Crop Explorer path to `POST /api/crop-explorer`, replaced hardcoded `/api/todos/1` & `{action, acres, plot_id}` with dynamic `plot_id` + `{task_id}`, preserved `<= 2 MB` JPEG/PNG/WEBP image bytes for cache hits, and added honest `UNTRIAGED (Unverified)` display in `TriageList.jsx`.
7. **`487ce7c` — Deterministic Weather Risk Formula (`BLOCKED`):** `GET /api/weather/{ds_id}` & `/api/officer/dashboard` return `risk_pct: null`, `risk_status: "formula_pending_approval"` unless overlaid by an active simulation (`flood_simulation.py`) for a demo officer.
8. **`data/fallback/` Normalized 78h Schema (`2026-12-08`):** Live Open-Meteo refresh (`data/scripts/fetch_fallback_weather.py`) upgraded all 12 fallback files to include 78 contiguous `+05:30` `hourly_72h` entries + 5 `daily` entries so `spray_window_48h` and `PlantDoctor` Rain Guard remain deterministic offline within the 6h `STALE_TTL_S`.
9. **`manage.py` vs `data/sample_farmers.json`:** `backend/manage.py` now reads `data/sample_farmers.json` as primary seed source and aligned `DEMO_FARMERS` fallback `+94700000002` to `KAL-AGA`.

---

## 7. Sign-Off
- [x] **M4 (Data/QA):** Synchronized with `DEV-009` backend (`b4b9ee6`), M1 AI (`c2f08d4`), M3 Frontend (`28b9f01` / `bfd7ae0`), and Day-3 Core-16 dataset updates (`2026-12-08`).
- [ ] **M1 (AI / Team Lead):** Formal sign-off on `POST /api/crop-explorer` backend wiring, `triage_agent.py` wiring, `rescue_plans.json` DOA review, and deterministic risk formula.
- [ ] **M2 (Backend) & M3 (Frontend):** Sign-off on remaining Section 5 routes (`officer-claim`, `login`, `/api/officer/supply-demand`, `/api/demo/reset`, `POST /api/crop-explorer`).
