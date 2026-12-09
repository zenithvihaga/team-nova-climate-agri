# Test #3 & Final QA Report — Day 3 (Dec 8, 2026)

> **Update (Dec 9, 2026 — 10:50 +05:30):** Merged latest `origin/dev` (`479d694`), refreshed all 12 fallback weather files for Dec 9, re-verified local Test #3 E2E + full backend suite (**647 passed, 0 skipped**), and recorded results in [section 8](#8-test-3-re-verification--sms-table-dec-9-2026-1050-0530). Sections 1-6 remain the Dec 8 14:56 snapshot.
>
> **Update (evening, Dec 8):** Test #3 was run as a **dry run only** on Twilio (1 `KAL-BUL` handset verified later via Notify.lk). Results are in [section 7](#7-test-3-execution-record-dec-8-2026-evening).

**Lead / Recorder:** Member 4 (Data / QA / Pitch)  
**Branch / Latest Verified Commit:** `feature/data-qa-pitch` / `db9088e` (synced with `origin/dev` `3cb3a77`)  
**Inspection Time:** `2026-12-08T14:56+05:30` (`Asia/Colombo`)  
**Scope:** M2 Item 6 (Deployment & Container Readiness) + Item 7 (Final QA, Core-16 Dataset/Test Verification, Test #3 Gate Readiness)

---

## 1. Test Execution Summary (Post-Sync `db9088e`)

| Check | Command | Exact Result | Notes |
| :--- | :--- | :--- | :--- |
| **Dataset Validation** | `python data/scripts/validate_data.py` | **PASS** — `24` JSON files checked, **0 errors**, `6` warnings | Warnings: 4 `soil_zone` `needs_check` (`KAL-BER`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT`) + 2 below-minimum cost hints (`soil_01`, `soil_02`) |
| **Backend Full Suite** | `pytest backend/tests -q` (with `NOVA_AI_TEST_PATH=ai`, `NOVA_AI_TEST_DATA=data`) | **465 passed, 1 skipped** | `test_ai_routes.py`: `23/23` passed (incl. `test_real_nova_ai_cache_mode`); `test_all_twelve_pinned_m4_files_are_schema_compatible` skipped when `NOVA_M4_FALLBACK_DIR` is unset |
| **Offline Weather Check** | `backend.weather_service._load_fallback_file(ds_id)` for all `12` DS | **12 / 12 PASS** | `78` contiguous `+05:30` hourly entries + `5` daily entries loaded per DS |
| **AI Package Suite** | `PYTHONPATH=ai pytest ai/tests -q` (in backend-deps venv) | **212 passed, 2 failed** | Failures (`test_crop_search_agent_has_only_google_search`, `test_nova_root_builds_offline`) caused by missing `google-adk` in `backend/requirements.txt` (`ai/pyproject.toml` requires it) |

---

## 2. Offline Weather Freshness Audit (6-Hour `STALE_TTL_S` Gate)

- **Last Live Open-Meteo Refresh (`fetch_fallback_weather.py`):**
  - `current.observed_at`: `2026-12-08T14:00:00+05:30` across all 12 DS files (`data/fallback/weather_{ds_id}.json`)
  - `fetched_at`: `2026-12-08T14:02+05:30` (`generated_at` UTC ISO)
  - `hourly_72h`: `78` contiguous `+05:30` hours per DS (`>= 72h` remaining for full 6h TTL window)
  - `daily`: `5` local-date forecast days (`>= 2026-12-08`)
- **TTL Boundary (`backend/weather_service.py` `STALE_TTL_S = 21600` seconds / 6 hours):**
  - As of `2026-12-08T14:56+05:30`, age is `~56 minutes` — **FRESH & VALID**.
  - Offline fallback window expires at **`2026-12-08T20:00:00+05:30`** (`503 SERVICE_UNAVAILABLE` if offline beyond 6h).
  - **Operational Rule:** Re-run `python data/scripts/fetch_fallback_weather.py` within `< 6 hours` before any offline pitch demo or container build if Open-Meteo is unreachable at runtime.

---

## 3. AI Cache Coverage (`ai/nova_ai/cache/`)

- **Recursive File Count:** **110 files total** in `ai/nova_ai/cache/` (`data/cache/` does not exist):
  - `crop_explorer/`: `18` hashed files
  - `plant_doctor/`: `24` hashed files
  - `risk/`: `36` hashed files
  - `soil_vision/`: `9` hashed files
  - `triage/`: `18` hashed files
  - `ai/nova_ai/cache/` root: `5` generic fallbacks (`generic_crop_explorer.json`, `generic_plant_doctor.json`, `generic_risk.json`, `generic_soil_vision.json`, `generic_triage.json`)
  - **105** scenario cache files (`7f8c186`) + **5** generic fallback files (`76cdb22`) verified present and used cleanly by `backend/tests/test_ai_routes.py::test_real_nova_ai_cache_mode`.

---

## 4. Deployment & Container Readiness Inspection (`M2 Item 6`)

### 4.1 Container Files & Image Inclusion Audit
- **Current Repo State:** **No `Dockerfile`, `.dockerignore`, or `cloudbuild.yaml` exists yet** in `team-nova-climate-agri` (documented in [DEPLOYMENT.md](file:///c:/Users/mavli/team-nova-climate-agri/backend/docs/DEPLOYMENT.md)). Deployment specs live in `backend/docs/DEPLOYMENT.md`, [.env.example](file:///c:/Users/mavli/team-nova-climate-agri/.env.example), [firebase.json](file:///c:/Users/mavli/team-nova-climate-agri/frontend/firebase.json), and [.firebaserc](file:///c:/Users/mavli/team-nova-climate-agri/frontend/.firebaserc).
- **Required Image Contents (when creating `Dockerfile` / `.dockerignore`):**
  - **MUST COPY:** `backend/`, `ai/nova_ai/` (including all `110` files under `ai/nova_ai/cache/`), and `data/` (all `24` JSON datasets, all `12` `data/fallback/weather_*.json`, and `data/test_images/`).
  - **MUST EXCLUDE in `.dockerignore`:** `.env` (critical because `ai/nova_ai/config.py` still calls `load_dotenv`), `backend/*.db`, `backend/uploads/`, `.venv/`, `__pycache__/`, `.git/`, `frontend/node_modules/`, and `data/officer_codes.json` if ever created (currently `officer_codes.json` is absent from repo).
  - **Dependency Gap Found:** [requirements.txt](file:///c:/Users/mavli/team-nova-climate-agri/backend/requirements.txt) includes `google-genai==3.7.0`, `pytest==8.3.4`, and unused `apscheduler==3.10.4`, **but omits `google-adk`** (required by [pyproject.toml](file:///c:/Users/mavli/team-nova-climate-agri/ai/pyproject.toml) when `crop_explorer_agent` / ADK root builds run outside pure cache mode).

### 4.2 SQLite Path & Cloud Run Cold-Start Lifecycle
- **DB Path (`backend/config.py`):** `DB_PATH` defaults to `<repo_root>/backend/nova.db` (set `DB_PATH=/app/backend/nova.db` in container). `backend/db.py` creates parent directories and sets `PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`, `PRAGMA busy_timeout=10000`.
- **Schema vs Seeding on Restart (`backend/main.py` & `backend/manage.py`):**
  - `lifespan()` automatically runs transactional `init_schema(conn)` (migrations `002–015`) on startup.
  - **Important Gap:** `lifespan()` does **NOT** invoke `seed-demo`. Because Cloud Run's container filesystem is ephemeral in-memory storage, a container restart or new revision boots with an **empty database** unless the container entrypoint runs `python -m backend.manage seed-demo` (when `DEMO_MODE=1`) prior to `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`.
  - **Cloud Run Flags Required (`backend/docs/DEPLOYMENT.md`):** `--min-instances=1 --max-instances=1`, `--workers 1` (single process so in-memory rate limiters, weather cache, and AI semaphore stay coherent), `timeout >= 30s`, and **no** GCS FUSE mount for SQLite.

### 4.3 CORS & Firebase Hosting Alignment
- **`backend/main.py` (`CORSMiddleware`):** `allow_origins=settings.cors_origins`, `allow_credentials=True`, `allow_methods=["GET", "POST", "OPTIONS"]`, `allow_headers=["Authorization", "Content-Type", "Idempotency-Key"]`.
- **Firebase Target ([.firebaserc](file:///c:/Users/mavli/team-nova-climate-agri/frontend/.firebaserc)):** Project ID is `team-nova-climate-agri`.
- **Required Production `CORS_ORIGINS` Env Var:** Must replace default `http://localhost:5173` with `https://team-nova-climate-agri.web.app,https://team-nova-climate-agri.firebaseapp.com` (`*` cannot be used because `allow_credentials=True`).
- **`.env.example` Sync Gap:** Root `.env.example` omits `DB_PATH`, `NOVA_AI_PATH`, `NOVA_SKIP_DOTENV`, `OFFICER_INVITES_ENABLED`, `SMS_MAX_SEGMENTS`, `SMS_REAL_SEND_APPROVED`, `WEATHER_TIMEOUT_S`, and `MAX_UPLOAD_BYTES`.

---

## 5. Cross-Layer QA Findings (`backend/`, `ai/`, `frontend/`, `data/`)

1. **Frontend vs Backend Route & Payload Mismatches (`frontend/src/api/client.js`):**
   - `POST /api/todo-complete`: Frontend mock sends `{action, acres, plot_id}`, while backend strictly requires `{task_id}` (returns `422 VALIDATION_ERROR` for retired fields).
   - `POST /api/auth/officer-claim`: Frontend sends `{code, name, phone, password}`, while backend expects `{phone, password, claim_code}`.
   - `POST /api/auth/login`: Frontend sends `{role, phone, pin}`, while backend expects `{phone, password}`.
   - `GET /api/officer/supply-demand`: Frontend calls `/api/supply-demand`.
   - `POST /api/demo/reset`: Frontend calls `/api/demo/reset-flood`.
   - **AI Wiring Gaps in Backend (`backend/routes/ai_features.py` & `features.py`):**
     * `POST /api/crop-explorer` (`CropExplorerOut`) exists in `ai/nova_ai/agents/crop_explorer_agent.py` but is **not yet wired** in `backend/routes/ai_features.py` (frontend calls `/api/crop-explore`).
     * `ai/nova_ai/agents/triage_agent.py` exists in `ai/`, but `GET /api/damage-report/{id}` and `GET /api/officer/dashboard` still return `triage_priority: null` / `triage_reason: null`.
2. **Optional WP-3 Fallback Schema Assertion (`backend/tests/test_weather_fallback_wp3.py`):**
   - Line 311 (`test_all_twelve_pinned_m4_files_are_schema_compatible`, gated on `NOVA_M4_FALLBACK_DIR`) asserts `result["hourly_72h"] == []` from Day-1/2 raw files. Because Day-3 Core-16 upgraded `data/fallback/weather_*.json` to normalized 78h contiguous coverage so offline `spray_window_48h` & `PlantDoctor` work offline, M2 should update line 311 if running CI with `NOVA_M4_FALLBACK_DIR=data/fallback`.
3. **SMS Policy Verified:**
   - No `POST /api/sms/inbound` webhook exists; all `"Reply 1"` / `"Reply 2"` wording was removed from `data/rescue_plans.json`, `data/flood_scenario.json`, and `docs/`. Real SMS remains blocked fail-closed unless `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE!=1`, production officer identity, and per-farmer `phone_verified_at` + `sms_consent_at` are satisfied.

---

## 6. Test #3 Readiness & Remaining Blockers

### Readiness Status: **DATA & BACKEND CORE READY · INTEGRATION / DEPLOY BLOCKERS OPEN**
- **Ready Today (`db9088e`):**
  - `data/` truth layer (`24` JSON files, `0` errors) + fresh 12-DS 78h Open-Meteo fallback files (`2026-12-08T14:00+05:30`)
  - `backend/` core & Day-3 routes (`465` passing tests incl. `test_real_nova_ai_cache_mode`)
  - `ai/` offline cache (`110` files ready for `AI_MODE=cache|auto`)
  - Synchronized API contract (`docs/api_contract.md`) and Pitch Deck (`docs/pitch_deck.md` + `docs/AgriNova_Pitch_Deck.pdf`)

### Remaining Blockers Before Test #3 & Submission Freeze
| ID | Owner | Blocker | Impact |
| :--- | :---: | :--- | :--- |
| **B-1** | **M2 / M3** | Align frontend `client.js` paths/payloads (`task_id`, `claim_code`, `/api/officer/supply-demand`, `/api/demo/reset`, `/api/crop-explorer`) and set `VITE_API_BASE` + live backend calls | E2E UI-to-Backend flow fails until aligned |
| **B-2** | **M1 / M2** | Wire `POST /api/crop-explorer` and damage-report AI triage (`triage_agent.py`) in `backend/routes/` + add `google-adk` to runtime requirements if non-cache ADK agents run in Cloud Run | Crop Explorer UI & HIGH/MEDIUM/LOW relief sorting blocked |
| **B-3** | **M4 / M2** | Author root `Dockerfile` + `.dockerignore`, run `seed-demo` in startup entrypoint when `DEMO_MODE=1`, set `CORS_ORIGINS=https://team-nova-climate-agri.web.app,...`, and deploy Cloud Run (`--max-instances=1 --min-instances=1`) + Firebase Hosting | Cloud deployment not yet live |
| **B-4** | **M2** | Add `backend/scripts/sms_smoke.py` and run physical 3-phone Twilio test (or obtain formal dry-run exception + verified recipient consent flow) | Blind Spot B real SMS verification pending (`sms_smoke.py` absent) |
| **B-5** | **M1 / M4** | Formal sign-off on `docs/api_contract.md`, `data/rescue_plans.json` (`review_status: "approved"`), `supply_demand.json` 10% policy, and deterministic weather risk formula | Rescue plan auto-publication & live weather risk remain fail-closed (`null`) |

---

## 7. Test #3 Execution Record (Dec 8, 2026, evening)

### 7.1 Outcome

**Server-side geo-filter: passed in dry run. Real SMS delivery: passed for one `KAL-BUL` handset through Notify.lk (see 7.6).**

The first attempt (below) used Twilio and stayed a dry run:

- Real Twilio delivery was blocked at Twilio 2FA / carrier verification (error `[0x07]`, as reported by the team operator). The local `TWILIO_*` settings were still the `.env.example` placeholders (checked 21:18 +05:30).
- **Zero real SMS were sent through Twilio.**
- This follows `backend/docs/qa/DEV010_TEST3_PROCEDURE.md` section 1: if real delivery is not possible, run a dry run (`SMS_DRY_RUN=1`) to prove recipient filtering.

### 7.2 Dry-run rehearsal (local, about 20:55 +05:30)

Scripted API run by Claude Code at commit `b536b8f`, with `DEMO_MODE=0`, `SMS_DRY_RUN=1`, `SMS_REAL_SEND_APPROVED=0`, `AI_MODE=cache` and a separate temporary database. The three recipients were **made-up numbers**, one each in `KAL-BUL`, `KAL-AGA` and `ANU-THA` (control). No handsets were involved.

| Check | Result | Evidence |
| :--- | :---: | :--- |
| Recipient preview | **PASS** | `KAL-BUL` 1 eligible, `KAL-AGA` 1 eligible, `ANU-THA` 1 eligible (control) |
| `KAL-BUL` officer alert | **PASS** | `ds_id=KAL-BUL`, `status=dry_run`, `recipient_count=1`, `sent_count=0`, `segments=1` |
| `KAL-AGA` officer alert | **PASS** | `ds_id=KAL-AGA`, `status=dry_run`, `recipient_count=1`, `sent_count=0`, `segments=1` |
| Cross-zone leak (`ANU-THA`) | **PASS, 0 leak** | Both requests carried `ds_id=ANU-THA` in the body. The server ignored it and kept the officer's own division; the control was never selected |
| Repeat send | **PASS** | `429 SMS_COOLDOWN` for both divisions |
| Rollback | **PASS** | Consent withdrawn for 3 recipients; 0 eligible in all three divisions; temporary database deleted |
| Handset delivery (T2) | **NOT RUN** in this rehearsal | Twilio blocked, see 7.1. Later run through Notify.lk, see 7.6 |
| Officer dashboard (T5), no-token `401` (T6) | **NOT RUN** | Not part of this rehearsal |

Notes: one officer reaches one DS division, so a `KAL-BUL` alert does not reach `KAL-AGA`; each needs its own officer. The message was a one-segment English text labelled `TEST ONLY`.

### 7.3 Software verification

| Check | Result | Scope |
| :--- | :---: | :--- |
| Live browser E2E (Chrome, through the `:5173/api` proxy) | **29 / 29 PASS**, no `404` or `500` | Run on the working tree later committed as `b536b8f`, with `DEMO_MODE=1`, `AI_MODE=cache`, `SMS_DRY_RUN=1` |
| Backend tests (`pytest backend`) | **622 passed, 7 skipped** | Re-run at `bf84138` |
| AI tests (`pytest ai`) | **214 passed** | Re-run at `bf84138` |

The Sinhala/Tamil plot-name fix in `b536b8f` was added after the browser E2E run and is covered by the backend tests.

### 7.4 Data protection

No real phone numbers and no Twilio or Notify.lk secrets were committed, and none appear in this report. `.env` is not tracked.

### 7.5 Still open

- **Full 3-phone delivery test (B-4):** only the `KAL-BUL` handset has been tested (7.6). Real delivery to a `KAL-AGA` handset, and proof on a real `ANU-THA` control handset that nothing arrives, are still to do.
- **Cloud Run deployment (B-3):** skipped, no Google Cloud billing account. The `Dockerfile` has not been built or deployed.
- **Production officer sign-up in the UI:** the web app upper-cases the claim code, so a case-sensitive `NOVA-INV-...` invitation cannot be claimed there. Claim it through the API instead.
- **Officer UI send path in the production setup:** not exercised in this rehearsal. The default alert text there is not labelled `TEST ONLY`.

### 7.6 Real SMS delivery through Notify.lk (after `0b21663`)

Commit `0b21663` added Notify.lk as a selectable SMS provider. The team operator then set `SMS_PROVIDER=notify_lk` and sent one real officer alert for `KAL-BUL`. The results below are as reported by the team operator.

| Check | Result | Evidence |
| :--- | :---: | :--- |
| `KAL-BUL` officer alert | **PASS** | `dry_run: false`, `status: sent`, `sent_count: 1`, `failed_count: 0` |
| Repeat send (cooldown) | **PASS** | `429` cooldown returned |
| Handset delivery (T2) | **PASS, 1 handset** | Message confirmed received on the `KAL-BUL` handset |

Scope: one real recipient in one DS division. This run did not cover `KAL-AGA` delivery or a real-handset `ANU-THA` cross-zone check; the dry run in 7.2 remains the evidence that other divisions are excluded. No phone numbers, sender IDs or API keys are recorded here.

---

## 8. Test #3 Re-Verification & SMS Table (Dec 9, 2026 — 10:50 +05:30)

**Verification Commit Base:** `479d694` (`origin/dev` merged cleanly into `feature/data-qa-pitch`; includes `e21f466`, `0b21663`, `9ee85ad`, `0442df7`, `8cc074f`, `07981e5`, `479d694`)  
**Physical 3-Phone Twilio Status:** **Pending Physical Twilio Run / Dry-Run Verified** *(Twilio 3-phone physical test stayed blocked by Twilio `[0x07]` per Section 7.1; only 1 `KAL-BUL` handset was verified via Notify.lk on Dec 8 evening per Section 7.6; `KAL-AGA` + `ANU-THA` 3-handset physical check remains open).*  
**Live Deployment URL Status:** **None deployed yet** — `Dockerfile` / `.dockerignore` and Notify.lk integration exist on `dev`, with no live Cloud Run or Firebase Hosting URL provisioned yet.

### 8.1 Dec 9 Data, Weather Freshness & Automated Suite Results

| Check | Exact Result | Details / Timestamps |
| :--- | :--- | :--- |
| **`fetch_fallback_weather.py`** | **12 / 12 PASS** | `current.observed_at = 2026-12-09T10:45:00+05:30`, `78` contiguous hourly entries per DS, `5` daily entries; valid under `6h` `STALE_TTL_S` until **`2026-12-09T16:45:00+05:30`** |
| **`python data/scripts/validate_data.py`** | **PASS (0 errors)** | `24` JSON files checked, `0` errors, `6` warnings (4 `soil_zone` `needs_check` + 2 soil-vision budget hints) |
| **`pytest backend/tests -q`** | **647 passed, 0 failed, 0 skipped** | Run (`229.93s`) with `AI_MODE=cache`, `NOVA_SKIP_DOTENV=1`, `NOVA_AI_TEST_PATH=ai`, `NOVA_AI_TEST_DATA=data`, `NOVA_M4_FALLBACK_DIR=data/fallback` (all 12 M4 fallback files pass `test_weather_fallback_wp3.py`) |

### 8.2 Local Test #3 E2E Verification (`TestClient`, Dec 9, Offline Fallback + `DEMO_MODE=1`, `SMS_DRY_RUN=1`)

Executed in-process against `backend/main.py` using a fresh temporary SQLite DB (`migrations 002–018`), seeded with `backend.manage seed-demo` (`24` farmers, `46` plots from `data/sample_farmers.json`), with offline weather automatically falling back to the Dec 9 `10:45+05:30` `data/fallback/weather_*.json` files:

| Flow / Assertion | Result | Observed Evidence |
| :--- | :---: | :--- |
| **Officer Zone-Lock** (`POST /api/auth/officer-claim`) | **PASS** | `KAL-BUL` (`AGRI-KAL-BUL-2026`) → `201`; `KAL-AGA` (`AGRI-KAL-AGA-2026`) → `201`; duplicate `KAL-BUL` → **`403 DS_ALREADY_CLAIMED`** |
| **Flood Simulation** (`POST /api/demo/simulate-flood`) | **PASS** | All 4 Kalutara DS **RED** (`KAL-BUL` **92% / ETA 6h**, `KAL-AGA` 88%, `KAL-PAL` 84%, `KAL-BER` 81%); `automatic_dispatch: false` |
| **SMS Cooldown** (`POST /api/alerts/send` repeat) | **PASS** | Repeat dispatch on `KAL-BUL` → **`429 SMS_COOLDOWN`** |
| **Farmer PWA Loop** (`todos` → `todo-complete` `{task_id}` → `/api/impact/me`) | **PASS** | Farmer 1 (`+94700000001`, 2 plots: `2.5 + 1.0` ac) → **`3.5` acres protected**: **`14,000.0 L` water · `52.5 kg` fertilizer · `Rs. 15,750.0` · `8.75 kWh` · `161.7 kg CO2e`** |
| **SOS Relief Queue** (`POST /api/damage-report` → `officer/dashboard`) | **PASS** | Farmer 2 (`+94700000002`, `KAL-AGA`) `report_id=1` (`assessment_status=unavailable`, `urgency=None`) visible in `KAL-AGA` `relief_queue` (`1`) and excluded from `KAL-BUL` (`0`) |
| **Non-Destructive Reset** (`POST /api/demo/reset`) | **PASS** | `reset: true`, accounts/impact/reports/cooldowns preserved |

### 8.3 Dry-Run SMS Geo-Filter Leak Table (Dec 9 Local Run)

| Dispatch Officer | Target DS (`ds_id`) | Spoofed Body `ds_id` | Status / Encoding | Recipients | `ANU-THA` Control SMS | Physical SMS Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `AGRI-KAL-BUL-2026` | `KAL-BUL` | `ANU-THA` (ignored) | `dry_run` / `UCS-2` (`si`) | **2** (`#1`, `#16`) | **0** | Pending Physical Twilio Run / Dry-Run Verified *(Dec 8 Notify.lk 1-handset verified in 7.6)* |
| `AGRI-KAL-AGA-2026` | `KAL-AGA` | `ANU-THA` (ignored) | `dry_run` / `UCS-2` (`ta`) | **2** (`#2`, `#3`) | **0** | Pending Physical Twilio Run / Dry-Run Verified |
| `AGRI-ANU-THA-2026` | `ANU-THA` | — | No dispatch (`GET /api/officer/dashboard`) | **0** (`total_dispatches=0`) | **0 (PASS — 0 Leak)** | Verified excluded |
