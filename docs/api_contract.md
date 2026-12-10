# Team Nova — Locked API Contract (Day 3 Core-16 Gate)

> **Owner:** Member 4 (Data / QA / Pitch) · **Last Synced:** 2026-12-09 (`479d694` / `DEV-010`–`DEV-013`, Notify.lk SMS & Scoped Officer Farmers/Plots) against `backend/main.py`, `backend/routes/*.py` (`auth.py`, `weather.py`, `plots.py`, `todos.py`, `features.py`, `alerts.py`, `ai_features.py`, `officer.py`, `demo.py`, `rescue.py`, `sms_inbound.py`), `backend/*.py` (`envelope.py`, `deps.py`, `config.py`, `weather_service.py`, `impact.py`, `sms.py`, `crop_balance.py`, `flood_simulation.py`, `dashboard.py`, `risk.py`, `tasks.py`, `todo_rules.py`, `phone.py`, `rain_guard.py`, `rescue_plans.py`, `triage_service.py`, `body_limit.py`, `auto_alerts.py`), `ai/nova_ai/schemas.py`, `frontend/src/api/client.js`, `frontend/src/lib/liveAdapter.ts`, and `frontend/src/pages/OfficerPortal.tsx`.  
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

## 3. Implemented Backend Endpoints (22 Routes + Hidden `/api/crop-explore` Alias)

| # | Method & Path | Auth / Role | Status Codes |
| :--- | :--- | :--- | :--- |
| 0 | `GET /health` | Public | `200` |
| 1 | `POST /api/auth/officer-claim` | Public (Claim / Invite Code) | `201`, `400`, `403`, `409`, `422`, `429`, `503` |
| 2 | `POST /api/auth/farmer-register` | Public (`DEMO_MODE=1` only; optional `sms_consent`) | `201`, `400`, `409`, `422`, `429`, `503` |
| 3 | `POST /api/auth/login` | Public | `200`, `401`, `422`, `429` |
| 4 | `GET /api/weather/{ds_id}` | Public (computed risk + 10y baseline) | `200`, `404`, `503` |
| 5 | `GET /api/weather/{ds_id}/spray-window` | Public | `200`, `404`, `503` |
| 6 | `GET /api/plots` | Farmer (JWT) | `200`, `401`, `403` |
| 7 | `POST /api/plots` | Farmer (JWT) | `201`, `400`, `401`, `403`, `409`, `422` |
| 8 | `GET /api/todos/{plot_id}?lang=si\|ta\|en` | Farmer (JWT; daily `task_id`/`todo_id` + UTC date) | `200`, `401`, `403`, `404`, `422` |
| 9 | `POST /api/todo-complete` | Farmer (JWT; `{task_id \| todo_id, plot_id?}`) | `200`, `401`, `403`, `404`, `409`, `422` |
| 10 | `GET /api/impact/me` | Farmer (JWT) | `200`, `401`, `403` |
| 11 | `POST /api/plant-doctor` | Farmer (JWT, multipart; 30/5m rate limit) | `200`, `400`, `401`, `403`, `413`, `422`, `429`, `503` |
| 12 | `POST /api/crop-plan` | Farmer (JWT, multipart; 30/5m rate limit) | `200`, `400`, `401`, `403`, `413`, `422`, `429`, `503` |
| 13 | `POST /api/crop-explorer` *(+ hidden alias `/api/crop-explore`)* | Farmer (JWT, JSON; 30/5m rate limit) | `200`, `401`, `403`, `422`, `429`, `503` |
| 14 | `GET /api/rescue-plan/{ds_id}?lang=&crop=&hazard=` | Signed-in user (own `ds_id` only) | `200`, `401`, `403`, `404`, `422`, `503` |
| 15 | `POST /api/damage-report` | Farmer (JWT, JSON or multipart + AI triage) | `201`, `400`, `401`, `403`, `413`, `422` |
| 16 | `GET /api/damage-report/{report_id}` | Farmer owner or same-DS Officer | `200`, `401`, `403`, `404` |
| 17 | `POST /api/alerts/send` | Officer (JWT) | `200`, `401`, `403`, `422`, `429`, `503` |
| 18 | `POST /api/sms/inbound` | Twilio Signature (`X-Twilio-Signature` + `SMS_INBOUND_URL`) | `200` (TwiML), `401`, `422`, `503` |
| 19 | `GET /api/officer/dashboard` | Officer (JWT) | `200`, `401`, `403` |
| 20 | `GET /api/officer/supply-demand` | Officer (JWT) | `200`, `401`, `403`, `503` |
| 21 | `POST /api/demo/simulate-flood` | Demo Officer (`DEMO_MODE=1`) | `200`, `401`, `403`, `503` |
| 22 | `POST /api/demo/reset` | Demo Officer (`DEMO_MODE=1`) | `200`, `401`, `403`, `503` |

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
  "name": "K. Perera",
  "sms_consent": false
}
```
(`name` is optional; `sms_consent` is an optional strict boolean defaulting to `false`; `ds_id` is validated against the 12 pilot DS IDs at registration only.)  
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
      "todo_id": 1,
      "task_date": "2026-12-08",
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
  "repeat_policy": "one_credit_per_plot_action_per_utc_day",
  "task_date": "2026-12-08",
  "task_date_timezone": "UTC",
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
*(Also accepts `todo_id` as an alias of `task_id`, plus optional `plot_id` consistency check — returns `409 BAD_REQUEST` if `plot_id` mismatches the issued task or if the task belongs to an earlier UTC day.)*
> **IMPORTANT (`CONTRACT CHANGE:` QA-007 P0-A + DEV-012):** `action` and `acres` are **retired** client inputs (`422 VALIDATION_ERROR` if supplied). Tasks renew daily (`one_credit_per_plot_action_per_utc_day`), and repeat submissions for the same day's already-completed `task_id` are idempotent (`already_completed: true`).

**Response `200` (`data`):**
```json
{
  "task_id": 1,
  "todo_id": 1,
  "task_date": "2026-12-08",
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
  "repeat_policy": "one_credit_per_plot_action_per_utc_day"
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

**Response `200` (`data`):** Includes `ds_id`, `district`, `name_en`, `coordinates`, `timezone: "Asia/Colombo"`, `units`, `source` (`live` | `cached` | `stale_cache` | `fallback`), `fetched_at`, `data_age_s`, `forecast_coverage_hours`, `current` (`observed_at`, `temp_c`, `humidity_pct`, `rain_mm`, `wind_kmh`, `weather_code`, `condition`), `hourly_72h[]` (`time` with `+05:30`, `temp_c`, `humidity_pct`, `rain_mm`, `rain_prob_pct`, `wind_kmh`), `daily[]` (`date`, `rain_mm`, `rain_prob_max_pct`, `temp_max_c`, `temp_min_c`), `spray_window_48h`, `history_source`, `history_summary` (incl. `monthly_avg_rain_mm`, `monthly_baseline_*`), `risk_pct`, `risk_level`, `hazard`, `eta_hours`, `risk_status` (`computed` | `stale` | `unavailable` | `simulated`), and `risk_detail` (`backend/risk.py` `nova_prototype_risk_v1` — replaces legacy `formula_pending_approval`).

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

#### `POST /api/crop-explorer` *(+ hidden alias `/api/crop-explore`)* — Farmer JWT (`200`)
**WIRED (`DEV-012` / `b536b8f`):** Rate-limited to `30` requests / `5` min per farmer (`429 RATE_LIMITED`). Accepts JSON `{ "crop_name": "paddy", "lang": "si" }` (`query` is also accepted as an alias; if both are supplied they must agree).
- Exact normalized matches to the 5 core crops (`paddy`, `chilli`, `tomato`, `carrot`, `potato` + `si`/`ta`/English aliases) are served deterministically from `data/crops.json` + `data/diseases.json` (`verified: true`, `verification_basis: "team_dataset"`).
- Other crops invoke `crop_search_agent` via `ai/nova_ai` (Google Search Grounding / cache fallback: `verified: false`, `verification_basis: "unverified_web_guide" | "no_information_available"`).

**Response `200` (`data`):** `crop`, `crop_name`, `verified`, `verification_basis`, `guide`, `sources[]`, `is_fallback`, `advisory`, `lang`, `ds_id`, `ai_mode`.

#### `GET /api/rescue-plan/{ds_id}?lang=si|ta|en&crop=&hazard=` — Signed-In User (`200`)
**WIRED (`DEV-012` / `b536b8f`):** Own DS only (`403 FORBIDDEN` cross-DS). Reads `data/rescue_plans.json`, deterministically strips legacy `"Reply 2"` / SMS template strings, pairs computed/simulated DS risk + `risk_alert` explanation, and returns `guidance` (`label: "illustrative_prototype_guidance"`, `approval: "technical_lead_prototype_approval"`, `expert_certified: false`, `dataset_review_status`).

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

**Response `201` (`data`):** `report_id`, `ds_id`, `description`, `crop_id`, `acres_affected`, `gn_name`, `status` (`"pending"`), `reported_at`, `lat`, `lon`, `has_photo`, `photo_sha256`, `assessment_status` (`"completed"` | `"unavailable"` | `"pending"`), `urgency` (`"HIGH"` | `"MEDIUM"` | `"LOW"` | `null`), `reason` (string), `priority_score` (`0–100` | `null`).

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
    "triage_priority": "HIGH",
    "assessment_status": "completed",
    "reported_at": "2026-12-08T08:45:00Z",
    "slip_status": "requires_officer_verification"
  }
}
```
**AI Triage Wired (`backend/triage_service.py`):** `POST /api/damage-report` commits the report first (`assessment_status: "pending"`), then runs `ai_adapter.triage()`. Fallback results or AI errors store `assessment_status: "unavailable"`, `urgency: null`, `priority_score: null`. Officer `relief_queue[]` sorts `HIGH` -> unassessed (`pending`/`unavailable`) -> `MEDIUM` -> `LOW`, then `priority_score DESC`, then oldest first.

#### `GET /api/officer/dashboard` — Officer JWT (`200`)
Everything is scoped to the officer's verified `ds_id` and `is_demo` class (except `ds_markers`, which shows all 12 DS map pins).
**Response `200` (`data`) Top-Level Keys:**
- `ds_id`, `account_type` (`"demo"` | `"production"`), `registered_farmers`
- `farmers[]` (`id`, `name`, `phone_masked` [`"••••" + last 4 digits` via `mask_phone()`], `ds_id`, `registered_at`, `crops[]`, `plot_count`, `acres` — strictly scoped by `_scoped_farmers_and_plots` to own DS + `is_demo` class)
- `plots[]` (`id`, `user_id`, `name`, `crop_id`, `acres`, `season: null`, `growth_stage: null`, `irrigation_method: null`, `gn_division_id: null`)
- `damage_reports[]`, `relief_queue[]` (`triage_priority`, `triage_reason`, `priority_score`, `assessment_status`), `relief_queue_order`
- `completed_tasks[]`, `total_acres_protected`, `total_impact`, `excluded_invalid_tasks`
- `impact_totals` (`actions_completed`, `farmers_protected`, `acres_protected`, `water_l`, `fertilizer_kg`, `money_rs`, `energy_kwh`, `co2e_kg`, `basis`, `label`)
- `sms_history[]`, `sms_replies[]`, `sms_stats` (`total_dispatches`, `dry_run_dispatches`, `total_recipients`, `total_sent`, `total_failed`, `total_delivered: null`, `total_replies`, `reply_1_confirmed`, `reply_2_damage_sos`, `delivery_receipts_status: "not_integrated"`, `two_way_status: "webhook_configured" | "not_enabled"`, `two_way_mode: "labelled_simulation"`, `active_cooldowns[]`)
- `risk_pct`, `risk_level`, `hazard`, `eta_hours`, `risk_status` (`computed` | `stale` | `unavailable` | `simulated`)
- `ds_markers[12]`, `risk_summary`, `simulation`, `map_coordinate_source`
*(UI Mapping in `OfficerPortal.tsx` + `liveAdapter.ts`: populates `plot_records_shared: true`, localized Crops & Farmers tables, donut chart breakdown, and Overview KPI cards for `registered_farmers` + `Active: N (7d)` and `N plots, X ac`.)*

#### `GET /api/officer/supply-demand` — Officer JWT (`200`)
Implemented in `backend/routes/officer.py` + `backend/crop_balance.py` using `data/supply_demand.json` and `data/ds_divisions.json`.
**Response `200` (`data`):**
- `officer_ds_id`, `demo_data: true`
- `entries[]` (22 rows flagged with `surplus_pct`, `salvage_triggered` [ratified: `surplus_pct > 20`], `in_jurisdiction: bool`, `matches_dataset_record: bool`)
- `crop_totals[]` (5 crops)
- `salvage`: `{ transfers[], unmatched_deficits[], undefined_zero_demand[], allocation_status: "proposed_pending_approval", matches_dataset_suggestions: bool }` (`involves_jurisdiction: bool` on each transfer; distance = haversine straight-line km)
- `provenance`: `{ dataset: "data/supply_demand.json", version, season, disclaimer, yield_basis: "assumption", yield_status: "needs_check", basis: "demo_estimate", classification_rule, classification_status: "proposed_pending_approval", distance_basis, coordinate_source, dataset_record_mismatches, not_included }`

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
- **Selectable SMS Providers (`SMS_PROVIDER` in `backend/config.py` + `backend/sms.py`):**
  - `twilio` *(default)*: Requires `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (`15s` client timeout, no retries).
  - `notify_lk` *(`0b21663`)*: Sends HTTP `POST https://app.notify.lk/api/v1/send` via form body (`NOTIFY_USER_ID`, `NOTIFY_API_KEY`, case-sensitive `NOTIFY_SENDER_ID` default `NotifyDEMO`, `to = 947XXXXXXXX`, `type = "unicode"` when non-GSM-7; `15s` timeout, no retry; counts `sent` only on HTTP `200` + `body.status == "success"`). Any other `SMS_PROVIDER` value fails startup.
- **Dry-Run & Production Gates (Enforced Equally on Both Providers):** `real_sms_allowed()` returns `True` **ONLY** when `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE!=1`, and the caller is a production officer (`is_demo=0`). Even then, each recipient must have both `phone_verified_at` and `sms_consent_at` set and a non-synthetic canonical SL number (`real_eligible_count`, `real_ineligible_reasons`).
- **Cooldown:** Enforced atomically per `(ds_id, is_demo)` via `BEGIN IMMEDIATE` in SQLite; active cooldown returns **`429 SMS_COOLDOWN`**.

#### Inbound Two-Way SMS Simulation Webhook (`POST /api/sms/inbound`)
> **APPROVED POLICY (`DEV-010`–`DEV-013`):** `POST /api/sms/inbound` is implemented for **signed Twilio webhook simulation only** (`two_way_mode: "labelled_simulation"`), because Twilio does not support two-way inbound SMS for Sri Lanka. Outbound alerts MUST still avoid `"Reply 1"` / `"Reply 2"` prompts (`backend/routes/rescue.py` strips any legacy reply wording).
- Requires `X-Twilio-Signature` validated against `TWILIO_AUTH_TOKEN` + exact `SMS_INBOUND_URL`; returns `503 SERVICE_UNAVAILABLE` when unconfigured, `401` on invalid signature, and empty `<Response></Response>` TwiML XML on valid requests.
- `Body="1"` logs an acknowledgement (`sms_replies`) and **credits NO impact** (Impact Counter credits require server-issued `task_id` via `POST /api/todo-complete`). `Body="2"` opens a bare damage report (`damage_reports`, max 1 per farmer per 24h) correlated to the farmer's stored `ds_id`.

---

## 4. Standard Error Codes

| HTTP Status | `error.code` | Emitted By |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Invalid claim/invite code, weak password, invalid/oversized image upload |
| `401` | `UNAUTHORIZED` | Missing/invalid/expired JWT, wrong login credentials, or invalid `X-Twilio-Signature` |
| `403` | `DS_ALREADY_CLAIMED` | `ds_id` already claimed for this identity class |
| `403` | `FORBIDDEN` / `FORBIDDEN_ROLE` | Role mismatch, production officer on demo route, or cross-DS `/api/rescue-plan/{ds_id}` |
| `404` | `NOT_FOUND` | Unknown route, out-of-scope `ds_id`, unknown `plot_id` / `task_id` / `report_id` |
| `405` | `METHOD_NOT_ALLOWED` | Wrong HTTP method on valid route |
| `409` | `BAD_REQUEST` | Duplicate phone, duplicate plot name, mismatched `plot_id`, expired yesterday's task, or `Idempotency-Key` reused on different `task_id` |
| `413` | `PAYLOAD_TOO_LARGE` | Request body exceeds `MAX_UPLOAD_BYTES` (`BodySizeLimit`, CORS-readable) |
| `422` | `VALIDATION_ERROR` | Pydantic schema error, retired `{action, acres}` on `/api/todo-complete`, invalid `Idempotency-Key`, raw `mm` or `>2` segments in SMS |
| `429` | `RATE_LIMITED` | IP claim/login limit, per-phone failed login limit, or AI route farmer rate limit (`30 / 5 min`) |
| `429` | `SMS_COOLDOWN` | DS SMS cooldown active (`SMS_COOLDOWN_MIN`) |
| `500` | `INTERNAL_ERROR` | Unhandled server exception |
| `503` | `SERVICE_UNAVAILABLE` | Weather/AI/SMS provider unavailable, expired/missing fallback weather (>6h), unconfigured `/api/sms/inbound`, or `DEMO_MODE=0` on demo/unverified routes |

---

## 5. Frontend (`liveAdapter.ts` @ `479d694`) vs Backend Sync & Remaining Open Items

All primary TypeScript PWA flows (`App.tsx`, `FarmerPortal.tsx`, `OfficerPortal.tsx` via `frontend/src/lib/liveAdapter.ts`) are now aligned with the FastAPI backend, including `POST /api/crop-explorer`, `GET /api/rescue-plan/{ds_id}`, AI triage on `/api/damage-report` & `relief_queue`, Soil Vision `cost_breakdown_per_acre_lkr`, plot quick-pick + SOS auto-fill (`sosMessage.ts`), `ROLE_MISMATCH` auth enforcement, and live scoped officer `farmers[]` / `plots[]` / KPI cards. Only these concrete integration/documentation gaps remain open:

| Area | Current State | Owner / Action Needed |
| :--- | :--- | :--- |
| **Upload Cache Threshold (`leaf_08.jpg`)** | `frontend/src/utils/image.js` keeps JPEG/PNG/WEBP originals `<= 2 MB`; `data/test_images/leaf_08.jpg` is `2.47 MB`, so canvas re-compression alters bytes and misses cache | **M3:** Raise `MAX_PASSTHROUGH_BYTES` to `5 MB` (matching backend `MAX_UPLOAD_BYTES`) |
| **Officer Invite Code Casing in UI** | `AuthPage.tsx` / claim UI uppercases `claim_code`, preventing case-sensitive `NOVA-INV-...` production tokens from claiming via UI | **M3:** Preserve original casing for `NOVA-INV-...` codes |
| **Legacy JSX Portal (`client.js`)** | `liveAdapter.ts` (used by TS `App.tsx`) is synced, while older JSX screens (`AlertBanner.jsx` green risk fallback, `Plots.jsx:64`, `client.js` `/api/supply-demand` & `/api/demo/reset-flood`) retain `DEV-013` section L discrepancies if invoked directly | **M3 / Lead:** Confirm TS portal as canonical demo UI or patch remaining JSX routes |
| **Root `.env.example` Keys** | Omits `DB_PATH`, `NOVA_AI_PATH`, `NOVA_SKIP_DOTENV`, `OFFICER_INVITES_ENABLED`, `SMS_MAX_SEGMENTS`, `SMS_REAL_SEND_APPROVED`, `SMS_PROVIDER`, `NOTIFY_*`, `AUTO_ALERTS_*`, `SMS_INBOUND_URL`, `WEATHER_TIMEOUT_S`, `MAX_UPLOAD_BYTES` | **M2 / M4:** Sync `.env.example` with `backend/config.py` |

---

## 6. `CONTRACT CHANGE:` & Alignment Log

1. **`a76b601` — `DS_ALREADY_CLAIMED`:** Resolved to **`403 DS_ALREADY_CLAIMED`**.
2. **`7494d20` — Production Officer Invites:** `OFFICER_INVITES_ENABLED=1` (`NOVA-INV-...`) added; `AGRI-{DISTRICT}-{DS}-2026` restricted to `DEMO_MODE=1`.
3. **`DEV-009` (`b4b9ee6`) — Day-3 Endpoints & Server-Issued `task_id`:** Added `/farmer-register`, `/plots`, `/todos/{plot_id}`, `/impact/me`, `/spray-window`, `/damage-report/{id}`, `/officer/supply-demand`, `/demo/simulate-flood`, `/demo/reset`; retired `{action, acres}` on `/todo-complete`.
4. **`28b9f01` (Frontend):** Crop Explorer path aligned to `/api/crop-explorer`, dynamic `plot_id` + `{task_id}`, `<= 2 MB` passthrough in `image.js`, `UNTRIAGED` safe UI state.
5. **`DEV-010`–`DEV-013` (`b536b8f`) — Ratified Feature Completion & Hardening:**
   - Added `POST /api/crop-explorer` (+ `/api/crop-explore` alias), `GET /api/rescue-plan/{ds_id}`, `POST /api/sms/inbound` (signed Twilio webhook simulation; `"1"` credits NO impact; `sms_stats.two_way_mode: "labelled_simulation"`), and `backend/triage_service.py` on damage reports.
   - Activated deterministic risk engine (`backend/risk.py` `nova_prototype_risk_v1` — `risk_status: computed|stale|unavailable|simulated`), daily task repeat policy (`one_credit_per_plot_action_per_utc_day`), optional `sms_consent` on registration, `surplus_pct > 20` salvage trigger (`salvage_triggered`), `BodySizeLimit` (`413`), and AI rate limits (`429`, 30 req/5m).
   - Added root `Dockerfile` + `.dockerignore`.
6. **`0b21663` — Selectable `SMS_PROVIDER=notify_lk`:** Added `notify_lk` (`https://app.notify.lk/api/v1/send`, `NOTIFY_USER_ID`, `NOTIFY_API_KEY`, `NOTIFY_SENDER_ID`) behind the exact same dry-run, production, consent, and cooldown gates as `twilio`.
7. **`07981e5` & `479d694` — Scoped Officer Farmers/Plots & KPI Cards:** `GET /api/officer/dashboard` additively returns `_scoped_farmers_and_plots` (`farmers[]` with masked phones `••••XXXX` and `plots[]`); `liveAdapter.ts` + `OfficerPortal.tsx` render live `plot_records_shared` crops/farmers tables and clearer KPI labels (`N plots, X ac`, `Active: N (7d)`).
8. **`data/fallback/` Normalized 78h Schema (`2026-12-09`):** Refreshed at `10:45+05:30` for Dec 9 QA (`647` backend tests pass with `NOVA_M4_FALLBACK_DIR=data/fallback`).

---

## 7. Sign-Off
- [x] **M4 (Data/QA):** Final-synced with `479d694` (`DEV-010`–`DEV-013`, Notify.lk `0b21663`, Scoped Officer `07981e5`/`479d694`, `liveAdapter.ts`, `rescue.py`, `sms_inbound.py`, `triage_service.py`, `crop-explorer`).
- [ ] **M1 (AI / Team Lead):** Formal sign-off on `DEV-012` open rules `R1–R7` & `rescue_plans.json` DOA expert review.
- [ ] **M2 (Backend) & M3 (Frontend):** Sign-off on Section 5 remaining minor items (`5 MB` passthrough, `NOVA-INV` case handling).
