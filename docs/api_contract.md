# Team Nova — Locked API Contract

> **Owner:** Member 4 (Data / QA / Pitch) · **Last Synced:** 2026-12-07 against `backend/main.py`, `backend/routes/*.py`, `backend/envelope.py`, `backend/deps.py`, `backend/weather_service.py`, `backend/impact.py`, `backend/sms.py`, and `ai/nova_ai/schemas.py`.  
> **Contract Change Rule:** Any route, key, status code, or schema change requires a `CONTRACT CHANGE:` announcement in team chat, an update here, and Team Lead (M1) + affected owner sign-off.

---

## 1. JSON Envelope, Headers & Naming Convention

All request/response JSON keys MUST use **`snake_case`**.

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

### Auth & Security Rules
- **Auth Header:** `Authorization: Bearer <jwt>` (Swagger `BearerAuth`).
- **Jurisdiction Rule:** Never trust `ds_id` from a client request body for officers or farmers — `get_current_user()` always reads `user_id`, `role`, `ds_id`, and `is_demo` from the verified JWT and re-checks the SQLite `users` row.
- **Auth Failure Uniformity:** Missing, malformed, expired, tampered, or demo-disallowed JWTs all return the identical `401` envelope (`{"status": "error", "data": null, "error": {"code": "UNAUTHORIZED", "message": "Authentication required"}}`) with `WWW-Authenticate: Bearer`.

---

## 2. Pilot Geo Scope (`ds_id`) & Officer Special Code Format

### Valid `ds_id` Values (12 Pilot DS Divisions)
| District | `ds_id` Values |
| :--- | :--- |
| Kalutara (`KAL`) | `KAL-BUL`, `KAL-AGA`, `KAL-PAL`, `KAL-BER` |
| Anuradhapura (`ANU`) | `ANU-NUW`, `ANU-KEK`, `ANU-THA`, `ANU-MED` |
| Nuwara Eliya (`NUE`) | `NUE-NUE`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT` |

### Officer Claim Codes
- **Demo Mode (`DEMO_MODE=1`):** `AGRI-{DISTRICT}-{DS}-2026` (e.g., `AGRI-KAL-BUL-2026`), verified against `data/officer_codes.json` when present (or regex + `VALID_DS_IDS` fallback when absent in demo mode). Creates `is_demo=1, provenance="demo_claim"`.
- **Production Invite Mode (`OFFICER_INVITES_ENABLED=1`):** Single-use expiring `NOVA-INV-...` invitation bound to a `ds_id`. Creates `is_demo=0, provenance="invite"`. *(Pending team approval of contract change; off by default.)*

---

## 3. Implemented Endpoints (10 Endpoints)

| # | Method & Path | Auth / Role | Status Codes |
| :--- | :--- | :--- | :--- |
| 0 | `GET /health` | Public | `200` |
| 1 | `POST /api/auth/officer-claim` | Public (Claim / Invite Code) | `201`, `400`, `403`, `409`, `422`, `429`, `503` |
| 2 | `POST /api/auth/login` | Public | `200`, `401`, `422`, `429` |
| 3 | `GET /api/weather/{ds_id}` | Public | `200`, `404`, `503` |
| 4 | `POST /api/crop-plan` | Farmer (JWT, multipart) | `200`, `400`, `401`, `403`, `422`, `503` |
| 5 | `POST /api/plant-doctor` | Farmer (JWT, multipart) | `200`, `400`, `401`, `403`, `422`, `503` |
| 6 | `POST /api/todo-complete` | Farmer (JWT) | `200`, `401`, `403`, `422` |
| 7 | `POST /api/alerts/send` | Officer (JWT) | `200`, `401`, `403`, `422`, `429`, `503` |
| 8 | `POST /api/damage-report` | Farmer (JWT) | `201`, `401`, `403`, `422` |
| 9 | `GET /api/officer/dashboard` | Officer (JWT) | `200`, `401`, `403` |

---

### 3.0 `GET /health` — Public
Returns service readiness and runtime safety flags.

**Response `200` (`data`):**
```json
{
  "service": "nova-api",
  "status": "healthy",
  "sms_dry_run": true,
  "demo_mode": true,
  "ai_mode": "cache"
}
```

---

### 3.1 `POST /api/auth/officer-claim` — Public (Special / Invite Code)
Rate-limited per client IP (`429 RATE_LIMITED`). Enforces single claim per `(ds_id, is_demo)` via `officer_claims` UNIQUE constraint.

**Request (`application/json`):**
```json
{
  "phone": "+94770000101",
  "password": "OfficerPass#2026",
  "claim_code": "AGRI-KAL-BUL-2026"
}
```
- `phone`: 9–15 digits with optional leading `+`, non-blank.
- `password`: non-blank, hashed with `bcrypt` (`<= 128` chars; policy enforced by `hash_password`).
- `claim_code`: `AGRI-{DISTRICT}-{DS}-2026` (demo) or `NOVA-INV-...` (invite).

**Response `201` (`data`):**
```json
{
  "token": "<jwt>",
  "role": "officer",
  "ds_id": "KAL-BUL",
  "account_type": "demo"
}
```
- `account_type`: `"demo"` or `"production"`.

**Errors:**
- `400 BAD_REQUEST` — invalid code format, out-of-scope DS, expired/invalid invite, or weak password.
- `403 DS_ALREADY_CLAIMED` — `ds_id` already claimed for this identity class (`is_demo`).
- `409 BAD_REQUEST` — `"Phone number is already registered"` (see Section 6 Contract Notes).
- `422 VALIDATION_ERROR` — blank/malformed Pydantic field.
- `429 RATE_LIMITED` — per-IP claim attempt limit exceeded.
- `503 SERVICE_UNAVAILABLE` — `DEMO_MODE=0` (for public codes) or `OFFICER_INVITES_ENABLED=0` (for invites).

---

### 3.2 `POST /api/auth/login` — Public
Rate-limited per IP and per phone failures (`429 RATE_LIMITED`). Always runs `dummy_verify` on unknown phone to prevent timing enumeration.

**Request (`application/json`):**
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

**Errors:** `401 UNAUTHORIZED` (`"Invalid credentials"`), `422 VALIDATION_ERROR`, `429 RATE_LIMITED`.

---

### 3.3 `GET /api/weather/{ds_id}` — Public
Fetches Open-Meteo 72h forecast + 10-year historical summary + deterministic 48h safe spray window (`Asia/Colombo`). Falls back through `live` → `cached` → `stale` → `data/fallback/weather_{ds_id}.json` (`fallback`).

**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "district": "Kalutara",
  "name_en": "Bulathsinhala",
  "name_si": "බුලත්සිංහල",
  "name_ta": "புளத்சிங்கள",
  "source": "live",
  "data_age_s": 0,
  "coordinate_source": "dataset",
  "coordinate_dataset": "data/ds_divisions.json",
  "coordinates": {"lat": 6.6525, "lon": 80.1776},
  "units": {"temp": "celsius", "rain": "mm", "wind": "km/h", "probability": "percent"},
  "timezone": "Asia/Colombo",
  "current": {
    "observed_at": "2026-12-06T15:00:00+05:30",
    "temp_c": 27.4,
    "humidity_pct": 86,
    "rain_mm": 6.4,
    "wind_kmh": 14.2,
    "weather_code": 63,
    "condition": "Moderate rain"
  },
  "hourly_72h": [
    {"time": "2026-12-06T16:00:00+05:30", "temp_c": 27.0, "humidity_pct": 88, "rain_mm": 5.2, "rain_prob_pct": 75, "wind_kmh": 14.5}
  ],
  "daily": [],
  "rain_48h": {"hours": 48, "rain_mm": 84.2, "max_rain_prob_pct": 90, "missing_values": 0},
  "rain_72h": {"hours": 72, "rain_mm": 138.8, "max_rain_prob_pct": 90, "missing_values": 0},
  "spray_window_48h": {
    "windows": [{"start": "2026-12-08T06:00:00+05:30", "end": "2026-12-08T13:00:00+05:30"}]
  },
  "history_summary": {
    "years_analyzed": 10,
    "baseline_period": "2016-2025",
    "historical_72h_avg_rain_mm": 48.5,
    "forecast_72h_rain_mm": 138.8,
    "anomaly_pct": 186
  },
  "history_source": "live",
  "risk_pct": null,
  "risk_level": null,
  "hazard": null,
  "eta_hours": null,
  "risk_status": "formula_pending_approval"
}
```
- `source`: `"live"` | `"cached"` | `"stale"` | `"fallback"`.
- `coordinate_source`: `"dataset"` (from `data/ds_divisions.json`) | `"dataset_snapshot"`.
- `risk_pct`, `risk_level`, `hazard`, `eta_hours`: `null` (`risk_status: "formula_pending_approval"`) until deterministic risk formula is approved.

**Errors:** `404 NOT_FOUND` (unknown `ds_id`), `503 SERVICE_UNAVAILABLE` (provider failed and no cache/fallback exists).

---

### 3.4 `POST /api/crop-plan` — Farmer (JWT, `multipart/form-data`)
Calls `nova_ai.plan_from_soil(...)` with deterministic cost lookup from `data/crops.json`.

**Form Fields:**
- `image`: file (JPEG, PNG, or WEBP verified by magic bytes; `<= MAX_UPLOAD_BYTES`, default 5 MB)
- `budget_rs`: float (`> 0` and `<= 100000000`)
- `acres`: float (`> 0` and `<= 1000`)
- `lang`: `"si"` | `"ta"` | `"en"` (default `"si"`)

**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "soil_type": "red_yellow_podzolic",
  "soil_type_basis": "ai_visual_estimate_not_lab_test",
  "top_crops": [
    {
      "crop_id": "paddy",
      "suitability_pct": 88,
      "est_cost_rs": 165000.0,
      "within_budget": true,
      "reason": "..."
    }
  ],
  "cost_plan": {"seed": 18000.0, "fertilizer": 42000.0, "labour": 72000.0, "other": 33000.0, "total": 165000.0},
  "cost_plan_crop_id": "paddy",
  "cost_source": {"dataset": "data/crops.json", "version": "1.1", "basis": "assumption", "note": "..."},
  "budget_rs": 200000.0,
  "acres": 1.5,
  "is_fallback": false,
  "lang": "si",
  "ai_mode": "auto"
}
```

**Errors:** `400 BAD_REQUEST` (bad/oversized/corrupt image), `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `422 VALIDATION_ERROR`, `503 SERVICE_UNAVAILABLE` (AI timeout/unavailable without fallback).

---

### 3.5 `POST /api/plant-doctor` — Farmer (JWT, `multipart/form-data`)
Calls `nova_ai.diagnose(...)` paired with deterministic 48h Rain Guard from `get_forecast(user["ds_id"])`.

**Form Fields:**
- `image`: file (JPEG, PNG, or WEBP; `<= MAX_UPLOAD_BYTES`, default 5 MB)
- `crop`: `crop_id` string matching `^[a-z][a-z_]{1,31}$` (e.g., `paddy`, `chilli`, `tomato`, `carrot`, `potato`)
- `lang`: `"si"` | `"ta"` | `"en"` (default `"si"`)

**Response `200` (`data`):**
```json
{
  "disease_id": "paddy_blast",
  "name": "Paddy Blast",
  "confidence": 0.87,
  "diagnosis_status": "likely",
  "confirmed": false,
  "spray_now": false,
  "rain_warning": "...",
  "treatment_steps": ["..."],
  "advisory": "AI-assisted guidance only; not a confirmed diagnosis. Confirm with your Agriculture Instructor.",
  "is_fallback": false,
  "crop": "paddy",
  "lang": "en",
  "rain_guard": {
    "active": true,
    "rain_prob_48h_pct": 85,
    "rain_48h_mm": 32.0,
    "weather_source": "live",
    "thresholds": {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0}
  },
  "ai_mode": "auto"
}
```
- `diagnosis_status`: `"likely"` | `"uncertain"` (`confidence < 0.5`) | `"unknown"`.
- `spray_now`: strictly `false` when `rain_guard.active`, disease is `"unknown"`, `confidence < 0.5`, or forecast is unavailable/incomplete.

**Errors:** `400 BAD_REQUEST`, `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `422 VALIDATION_ERROR`, `503 SERVICE_UNAVAILABLE`.

---

### 3.6 `POST /api/todo-complete` — Farmer (JWT)
Records one completed preventive action and computes deterministic model-estimated Impact Counter values (`backend/impact.py`).

**Headers:** Optional `Idempotency-Key` (`^[A-Za-z0-9_.:-]{8,64}$`). Same key + same farmer returns original record with `already_completed: true`.

**Request (`application/json`):**
```json
{
  "action": "clear_drainage",
  "acres": 1.5
}
```
- `action`: non-blank string (`<= 120` chars).
- `acres`: float (`0 <= acres <= 1000.0`).

**Response `200` (`data`):**
```json
{
  "task_id": 1,
  "action": "clear_drainage",
  "acres": 1.5,
  "completed_at": "2026-12-07T10:15:00Z",
  "impact": {
    "water_saved_l": 6000.0,
    "fertilizer_saved_kg": 22.5,
    "cost_saved_lkr": 6750.0,
    "energy_saved_kwh": 3.75,
    "emissions_avoided_kg_co2e": 69.3,
    "basis": "model_estimate",
    "note": "Estimates based on approved per-acre coefficients (not measured values)"
  },
  "already_completed": false
}
```

**Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `422 VALIDATION_ERROR`.

---

### 3.7 `POST /api/alerts/send` — Officer (JWT)
Dispatches SMS (or dry-run) strictly to farmers matching the officer's verified `ds_id` and identity class (`is_demo`). Enforces atomic per-DS cooldown (`SMS_COOLDOWN_MIN`, default 30 min), forbids raw `mm` units, and enforces `<= SMS_MAX_SEGMENTS` (default 2 segments: 159 GSM-7 septets or 96 UCS-2 code units).

**Request (`application/json`):**
```json
{
  "message": "Heavy rain expected tonight. Clear field drains and delay fertilizer.",
  "lang": "en"
}
```
- `message`: non-blank (`<= 640` chars), no control chars, no raw `mm` (`mm`, `millimetres`, `මි.මී.`, `மி.மீ.`), `segments <= 2`.
- `lang`: `"si"` | `"ta"` | `"en"` (default `"si"`).

**Response `200` (`data`):**
```json
{
  "dispatch_id": 1,
  "ds_id": "KAL-BUL",
  "lang": "en",
  "message": "Heavy rain expected tonight. Clear field drains and delay fertilizer.",
  "encoding": "GSM-7",
  "segments": 1,
  "recipient_count": 2,
  "sent_count": 0,
  "failed_count": 0,
  "dry_run": true,
  "status": "dry_run",
  "sent_at": "2026-12-07T10:20:00.000000Z",
  "cooldown_until": "2026-12-07T10:50:00.000000Z"
}
```

**Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `422 VALIDATION_ERROR`, `429 SMS_COOLDOWN`, `503 SERVICE_UNAVAILABLE` (Twilio credentials missing when real SMS is enabled).

---

### 3.8 `POST /api/damage-report` — Farmer (JWT)
Creates a damage/SOS report scoped strictly to the farmer's JWT `ds_id` (any `ds_id` in body is ignored).

**Request (`application/json`):**
```json
{
  "description": "Bund breached; paddy flooded at east corner.",
  "crop_id": "paddy",
  "acres_affected": 2.5,
  "gn_name": "Delmella"
}
```
- Only `description` (`1..1000` non-blank chars) is required; `crop_id` (`^[a-z][a-z_]{1,31}$`), `acres_affected` (`0 < x <= 1000.0`), and `gn_name` (`<= 80` chars) are optional.

**Response `201` (`data`):**
```json
{
  "report_id": 1,
  "ds_id": "KAL-BUL",
  "description": "Bund breached; paddy flooded at east corner.",
  "crop_id": "paddy",
  "acres_affected": 2.5,
  "gn_name": "Delmella",
  "status": "pending",
  "reported_at": "2026-12-07T10:25:00Z"
}
```

**Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `422 VALIDATION_ERROR`.

---

### 3.9 `GET /api/officer/dashboard` — Officer (JWT)
Returns telemetry strictly scoped to the officer's verified `ds_id` and `is_demo` class.

**Response `200` (`data`):**
```json
{
  "ds_id": "KAL-BUL",
  "account_type": "demo",
  "registered_farmers": 2,
  "damage_reports": [
    {
      "report_id": 1,
      "id": 1,
      "user_id": 1,
      "ds_id": "KAL-BUL",
      "description": "Bund breached",
      "crop_id": "paddy",
      "acres_affected": 2.5,
      "gn_name": "Delmella",
      "status": "pending",
      "reported_at": "2026-12-07T10:25:00Z"
    }
  ],
  "completed_tasks": [
    {"id": 1, "user_id": 1, "action": "clear_drainage", "acres": 1.5, "completed_at": "2026-12-07T10:15:00Z"}
  ],
  "total_acres_protected": 1.5,
  "total_impact": {
    "water_saved_l": 6000.0,
    "fertilizer_saved_kg": 22.5,
    "cost_saved_lkr": 6750.0,
    "energy_saved_kwh": 3.75,
    "emissions_avoided_kg_co2e": 69.3,
    "basis": "model_estimate",
    "note": "Estimates based on approved per-acre coefficients (not measured values)"
  },
  "excluded_invalid_tasks": 0,
  "sms_history": [
    {
      "dispatch_id": 1,
      "message": "...",
      "lang": "en",
      "encoding": "GSM-7",
      "segments": 1,
      "recipient_count": 2,
      "sent_count": 0,
      "failed_count": 0,
      "status": "dry_run",
      "dry_run": 1,
      "sent_at": "2026-12-07T10:20:00.000000Z"
    }
  ],
  "risk_pct": null,
  "risk_status": "formula_pending_approval"
}
```

**Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`.

---

## 4. Standard Error Codes

| HTTP Status | `error.code` | Emitted By |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Invalid claim/invite code, weak password, invalid/oversized image upload |
| `401` | `UNAUTHORIZED` | Missing/invalid/expired JWT or wrong login credentials |
| `403` | `DS_ALREADY_CLAIMED` | `ds_id` already claimed for this identity class |
| `403` | `FORBIDDEN_ROLE` | Farmer calling officer endpoint or vice versa |
| `404` | `NOT_FOUND` | Unknown route or out-of-scope `ds_id` |
| `405` | `METHOD_NOT_ALLOWED` | Wrong HTTP method on valid route |
| `409` | `BAD_REQUEST` | Duplicate phone on `/api/auth/officer-claim` (see Section 6) |
| `422` | `VALIDATION_ERROR` | Pydantic schema error, invalid `Idempotency-Key`, raw `mm` or `>2` segments in SMS |
| `429` | `RATE_LIMITED` | IP claim/login rate limit or per-phone failed login limit exceeded |
| `429` | `SMS_COOLDOWN` | DS SMS cooldown active (`SMS_COOLDOWN_MIN`) |
| `500` | `INTERNAL_ERROR` | Unhandled server exception |
| `503` | `SERVICE_UNAVAILABLE` | Weather/AI/SMS provider unavailable, or provisioning disabled (`DEMO_MODE=0`) |

---

## 5. Planned Support Endpoints (Document 00 Section 5 — Pending Implementation)

These routes are in the master plan (Document 00 Section 5) and are **not yet implemented** in `backend/routes/`:
- `POST /api/auth/farmer-register` (public)
- `GET/POST /api/plots` (farmer)
- `GET /api/todos/{plot_id}` (farmer)
- `GET /api/impact/me` (farmer)
- `POST /api/crop-explorer` (farmer — `ai/nova_ai/schemas.py` `CropExplorerOut` ready)
- `GET /api/rescue-plan/{ds_id}?lang=` (any — data ready in `data/rescue_plans.json`)
- `GET /api/damage-report/{id}` (owner/officer)
- `GET /api/officer/supply-demand` (officer — data ready in `data/supply_demand.json`)
- `POST /api/sms/inbound` (Twilio webhook, TwiML XML)
- `POST /api/demo/simulate-flood` & `POST /api/demo/reset` (`DEMO_MODE` — data ready in `data/flood_scenario.json`)
- `GET /api/weather/{ds_id}/spray-window` (`spray_window_48h` is already embedded inside `GET /api/weather/{ds_id}`)

---

## 6. `CONTRACT CHANGE:` & Open Alignment Log (From Git History)

1. **`a76b601` — `DS_ALREADY_CLAIMED` HTTP Status:** Resolved to **`403` `DS_ALREADY_CLAIMED`** per locked contract (rather than `409`).
2. **`7494d20` (D5) — Duplicate Phone on Officer Claim:** Currently returns HTTP **`409`** with `error.code = "BAD_REQUEST"`. Open question for M2/M4: keep `409 BAD_REQUEST` or standardize `error.code = "PHONE_ALREADY_REGISTERED"`.
3. **`7494d20` — Production Officer Invites:** `OFFICER_INVITES_ENABLED=1` (`NOVA-INV-...`) added behind feature flag pending team sign-off; `AGRI-{DISTRICT}-{DS}-2026` restricted to `DEMO_MODE=1`.
4. **`487ce7c` — Deterministic Weather Risk Formula (`BLOCKED`):** `GET /api/weather/{ds_id}` and `GET /api/officer/dashboard` return `risk_pct: null`, `risk_status: "formula_pending_approval"` until M4 & Team Lead approve deterministic thresholds (Green `< 40`, Yellow `40–79`, Red `>= 80` are approved; input weights/formula pending).
5. **`cab852f` / `features.py` — Todo & Damage Report Shape Differences vs Doc 00 Draft:**
   - `POST /api/todo-complete` accepts `{action, acres}` + optional `Idempotency-Key` header (instead of `{todo_id}`) and returns `impact` with `water_saved_l`, `fertilizer_saved_kg`, `cost_saved_lkr`, `energy_saved_kwh`, `emissions_avoided_kg_co2e` (`46.2` per `CLAUDE.md` Rule 4; `data/impact_factors.json` also updated to `46.2` with `co2e_kg` `needs_check` grid factor note).
   - `POST /api/damage-report` accepts JSON (`description`, optional `crop_id`, `acres_affected`, `gn_name`) rather than multipart photo + GPS; AI triage (`TriageResult`) not yet wired.
6. **`ai_features.py` — Plant Doctor Field Name & Upload Limit:** Multipart form field is `crop` (not `crop_id`); upload limit is `MAX_UPLOAD_BYTES` (default `5 MB`, JPEG/PNG/WEBP); response adds `diagnosis_status`, `confirmed: false`, `advisory`, and `rain_guard` telemetry.
7. **Health Route Path:** Implemented at `GET /health` (not `/api/health`).
8. **`manage.py` vs `data/sample_farmers.json` Seed Alignment:** `backend/manage.py` seeds `+94700000002` in `KAL-BUL`, whereas `data/sample_farmers.json` places farmer `2` (`+94700000002`) in `KAL-AGA`. Needs M2 seed alignment.

---

## 7. Sign-Off
- [x] **M4 (Data/QA):** Contract synced with `backend/routes/*.py`, `backend/envelope.py`, and git commit history (`2026-12-07`).
- [ ] **M1 (AI / Team Lead):** Formal sign-off on contract changes & deterministic risk formula.
- [ ] **M2 (Backend):** Formal sign-off on `409` error code, `/health` vs `/api/health`, and `manage.py` seed alignment.
