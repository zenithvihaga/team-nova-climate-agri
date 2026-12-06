# Backend Manual Acceptance Testing Guide

Audience: the Team Nova developer running local acceptance tests, and QA reviewers.
Everything below uses an **isolated demo database**, **SMS dry-run**, **AI cache mode** and
**synthetic accounts**. It never reads or writes your real `.env` or `backend/nova.db`.

---

## 1. One-time preparation (non-destructive)

Until `feature/ai-agents` (M1) and `feature/data-qa-pitch` (M4) are merged into this branch,
export read-only copies of their `ai/` and `data/` folders to a temp folder. `git archive`
reads files from a branch without switching branches or changing your working tree.

```powershell
cd C:\Users\eshan\OneDrive\Desktop\Fullstack\team-nova-climate-agri
git fetch origin
$Up = "$env:TEMP\nova-upstream"
Remove-Item $Up -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $Up | Out-Null
git archive -o "$Up\ai.tar"   origin/feature/ai-agents     ai
git archive -o "$Up\data.tar" origin/feature/data-qa-pitch data
tar -xf "$Up\ai.tar"   -C $Up
tar -xf "$Up\data.tar" -C $Up
```

Do **not** pipe `git archive | tar` in Windows PowerShell 5.1 — the pipeline corrupts binary data.

After the branches are merged, skip this step and use `NOVA_DATA_DIR=data` and the default `NOVA_AI_PATH`.

## 2. Start the backend (PowerShell, from the repository root)

```powershell
cd C:\Users\eshan\OneDrive\Desktop\Fullstack\team-nova-climate-agri
$Up = "$env:TEMP\nova-upstream"
New-Item -ItemType Directory -Force "$env:TEMP\nova-demo" | Out-Null

$env:NOVA_SKIP_DOTENV = "1"                       # ignore the real .env
$env:JWT_SECRET = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
$env:DB_PATH = "$env:TEMP\nova-demo\nova_demo.db" # isolated demo database
$env:DEMO_MODE = "1"                              # demo identities allowed
$env:SMS_DRY_RUN = "1"                            # never send real SMS
$env:AI_MODE = "cache"                            # offline AI, no paid calls
$env:GEMINI_API_KEY = ""
$env:NOVA_DATA_DIR = "$Up\data"
$env:NOVA_AI_PATH = "$Up\ai"
$env:OFFICER_INVITES_ENABLED = "0"

.\backend\.venv\Scripts\python.exe -m backend.manage init-db
.\backend\.venv\Scripts\python.exe -m backend.manage seed-demo
.\backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Stop with `Ctrl+C`. To restart, run only the last line again in the same window. The JWT secret is
random per window, so after opening a new window you must log in again.

To reset the demo database: stop the server, then
`Remove-Item "$env:TEMP\nova-demo\nova_demo.db*"` and run `init-db` / `seed-demo` again.

### Seeded synthetic accounts (demo only, valid only while DEMO_MODE=1)

| Role | Phone | Password | ds_id |
|---|---|---|---|
| Farmer | +94700000001 | NovaDemo#2026 | KAL-BUL |
| Farmer | +94700000002 | NovaDemo#2026 | KAL-BUL |
| Farmer | +94700000003 | NovaDemo#2026 | KAL-AGA |
| Farmer | +94700000004 | NovaDemo#2026 | ANU-THA |
| Officer | create via officer-claim (below) | your choice (min 8 chars) | from code |

## 3. Readiness checks

| Check | How | Expected |
|---|---|---|
| Health | open http://127.0.0.1:8000/health | `status: ok`, `sms_dry_run: true`, `demo_mode: true`, `ai_mode: cache` |
| Swagger | open http://127.0.0.1:8000/docs | page loads, **Authorize** button visible |
| OpenAPI | open http://127.0.0.1:8000/openapi.json | 9 `/api/...` paths + `/health`; `BearerAuth` security scheme |

**Swagger login:** call `POST /api/auth/login`, copy `data.token`, click **Authorize**, paste the
token only (without the word `Bearer`), click Authorize. Locked endpoints now send the header.

PowerShell helper used in the examples below:

```powershell
$B = "http://127.0.0.1:8000"
function Login($phone, $pw) { (Invoke-RestMethod "$B/api/auth/login" -Method Post -ContentType "application/json" -Body (@{phone=$phone; password=$pw} | ConvertTo-Json)).data.token }
$F = @{ Authorization = "Bearer " + (Login "+94700000001" "NovaDemo#2026") }
```

`Invoke-RestMethod` throws on 4xx/5xx; to see an error body use
`try { ... } catch { $_.ErrorDetails.Message }`.

---

## 4. Endpoint reference

All responses use `{"status","data","error"}`. All auth failures return the identical
`401 {"code":"UNAUTHORIZED","message":"Authentication required"}`.

### 4.1 POST /api/auth/officer-claim — public
Body: `{"phone":"+94770000101","password":"OfficerPass#2026","claim_code":"AGRI-KAL-BUL-2026"}`
- **201** `data: token, role="officer", ds_id, account_type="demo"`. Creates a `users` row with
  `is_demo=1, provenance=demo_claim` and an `officer_claims` row.
- Negative: same code again with another phone → **403 DS_ALREADY_CLAIMED**; `AGRI-COL-COL-2026` →
  **400**; bad format → **400**; phone `abc` → **422**; >10 claims from one IP in 15 min → **429 RATE_LIMITED**.
- With `DEMO_MODE=0`: public codes → **503 SERVICE_UNAVAILABLE** (fail-closed).
- Verify: dashboard login works with the returned token.

### 4.2 POST /api/auth/login — public
Body: `{"phone":"+94700000001","password":"NovaDemo#2026"}`
- **200** `data: token, role, ds_id, account_type`.
- Negative: wrong password and unknown phone both → **401 "Invalid credentials"**; 9th failure for
  one phone within 15 min → **429** (even with the right password).
- Verify: decode the token at jwt.io — it carries `iss, iat, exp, sub, role, ds_id` (24 h lifetime).

### 4.3 GET /api/weather/{ds_id} — public
- **200** fields: `source` (`live|cached|stale|fallback`), `data_age_s`, `coordinate_source`
  (`dataset` from data/ds_divisions.json, or `dataset_snapshot`), `coordinates`, `units`, `current`
  (`observed_at, temp_c, humidity_pct, rain_mm, wind_kmh, weather_code, condition`), `hourly_72h`
  (72 entries, `time` with `+05:30`), `daily`, `rain_48h`, `rain_72h`, `spray_window_48h`,
  `history_summary` + `history_source`, and `risk_pct/risk_level/hazard/eta_hours = null`
  with `risk_status = "formula_pending_approval"`.
- Second call within 10 min → `source: "cached"`.
- Negative: `/api/weather/XXX-YYY` → **404**. Provider down + no cache + no fallback file → **503**.
- Needs internet for `live`; offline the first call returns 503.

### 4.4 POST /api/todo-complete — farmer
Body `{"action":"clear_drainage","acres":2}`, optional header `Idempotency-Key: any-8-to-64-chars`.
- **200** `data: task_id, action, acres, completed_at, impact{water_saved_l, fertilizer_saved_kg,
  cost_saved_lkr, energy_saved_kwh, emissions_avoided_kg_co2e, basis="model_estimate", note},
  already_completed`. For 2 acres: 8000 L, 30 kg, Rs 9000, 5 kWh, 92.4 kg CO2e.
- Each call without a key is a new occurrence (recurring / multi-plot). Same key again → original
  record with `already_completed: true`.
- Negative: `acres: -1` → **422**; officer token → **403**; no token → **401**.

### 4.5 POST /api/damage-report — farmer
Body `{"description":"Bund breached","crop_id":"paddy","acres_affected":2.5,"gn_name":"Delmella"}`
(only `description` required). A `ds_id` in the body is ignored.
- **201** `data: report_id, ds_id (from token), description, crop_id, acres_affected, gn_name,
  status="pending", reported_at`.
- Negative: blank description / `acres_affected: -1` / `crop_id: "1bad"` → **422**; officer → **403**.

### 4.6 GET /api/officer/dashboard — officer
- **200** `data: ds_id, account_type, registered_farmers, damage_reports[], completed_tasks[],
  total_acres_protected, total_impact, excluded_invalid_tasks, sms_history[], risk_pct=null`.
- Only rows of the officer's own DS and identity class (demo vs production) appear.
- Negative: farmer token → **403 FORBIDDEN_ROLE**; officer of KAL-AGA sees none of KAL-BUL's data.

### 4.7 POST /api/alerts/send — officer
Body `{"message":"Heavy rain expected tonight. Clear field drains.","lang":"en"}` (`lang`: si|ta|en).
- **200** `data: dispatch_id, ds_id, lang, message, encoding (GSM-7|UCS-2), segments,
  recipient_count, sent_count=0, failed_count, dry_run=true, status="dry_run", sent_at, cooldown_until`.
- Recipients = farmers of the officer's DS and identity class only. Phone numbers are never returned.
- Negative: second send within `SMS_COOLDOWN_MIN` (30) → **429 SMS_COOLDOWN**; text with `40mm` →
  **422**; > 2 real segments (e.g. 307 Latin chars or 135 Sinhala chars) → **422**; farmer → **403**.
- Verify: dashboard `sms_history` shows the dispatch with `status: dry_run`.

### 4.8 POST /api/crop-plan — farmer (multipart)
Fields: `image` (JPEG/PNG/WEBP ≤ 5 MB), `budget_rs` (> 0), `acres` (0 < x ≤ 1000), `lang`.
- **200** `data: ds_id (token), soil_type, soil_type_basis="ai_visual_estimate_not_lab_test",
  top_crops[{crop_id, suitability_pct, est_cost_rs, within_budget, reason}], cost_plan,
  cost_plan_crop_id, cost_source{dataset, version, basis="assumption"}, is_fallback, ai_mode`.
- Costs are deterministic: `crops.json cost_per_acre_rs.total × acres` (paddy 1.5 ac = 165000).
- Negative: GIF/SVG/text file → **400**; `acres=0` → **422**; AI package missing → **503**.

```powershell
curl.exe -s -X POST "$B/api/crop-plan" -H "Authorization: $($F.Authorization)" `
  -F "image=@C:\path\to\soil.jpg" -F "budget_rs=200000" -F "acres=1.5" -F "lang=en"
```

### 4.9 POST /api/plant-doctor — farmer (multipart)
Fields: `image`, `crop` (crop_id), `lang`.
- **200** `data: disease_id, name, confidence, diagnosis_status (likely|uncertain|unknown),
  confirmed=false, spray_now, rain_warning, treatment_steps, advisory, is_fallback, rain_guard{active,
  rain_prob_48h_pct, rain_48h_mm, weather_source, thresholds}`.
- `spray_now` is deterministic: false when 48 h max rain probability ≥ 60 % or 48 h rain ≥ 15 mm,
  when the disease is unknown or confidence < 0.5, or when no forecast is available.
- In cache mode without recorded cache files the M1 generic fallback answers `unknown` (honest).

---

## 5. End-to-end scenarios

**A — Farmer login and weather:** login +94700000001 → GET /api/weather/KAL-BUL → check `source`,
72 hourly rows, `spray_window_48h`, `history_summary`, `risk_pct: null`. Call again → `cached`.

**B — Tasks and Impact Counter:** POST todo-complete 2 acres with `Idempotency-Key: demo-task-0001`
→ impact 8000 L / 92.4 kg CO2e. Repeat same key → `already_completed: true`. Repeat without key →
new `task_id`. Officer dashboard (step C) shows `total_acres_protected` 4.

**C — Damage report and DS-scoped dashboard:** farmer posts a damage report → claim officer
`AGRI-KAL-BUL-2026` → dashboard lists the report and 2 registered farmers. Claim `AGRI-KAL-AGA-2026`
with another phone → that dashboard is empty. Farmer token on dashboard → 403.

**D — Officer alert and SMS dry-run:** KAL-BUL officer sends an English alert → `recipient_count: 2`,
`dry_run: true`. Send again → 429. KAL-AGA officer sends a Sinhala alert → `UCS-2`,
`recipient_count: 1`. *Risk-triggered automatic alerts are BLOCKED (no approved risk formula).*

**E — Crop Plan and Plant Doctor:** farmer uploads any small JPEG to crop-plan (budget 200000,
1.5 acres) → paddy est. 165000, `is_fallback: true`. Upload a PNG leaf to plant-doctor →
`confirmed: false`, `spray_now` follows the live KAL-BUL forecast. Upload a `.gif` → 400.

## 6. Automated tests

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -q
# Optional: also run the real M1 nova_ai integration test (offline cache mode)
$env:NOVA_AI_TEST_PATH = "$env:TEMP\nova-upstream\ai"; $env:NOVA_AI_TEST_DATA = "$env:TEMP\nova-upstream\data"
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -q
```

Tests never read `.env`, block outbound HTTP, force `SMS_DRY_RUN=1` and `AI_MODE=cache`.
