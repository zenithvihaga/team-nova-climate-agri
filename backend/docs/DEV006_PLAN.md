# DEV-006 — Backend Master Development Plan

**Version:** 1.1 (Technical Director amendments applied)
**Date:** 2026-12-07
**Owner:** Member 2 — Backend (feature/fullstack-app)
**Status:** Planning complete. WP-0 verification authorized. WP-2 through WP-8 each require separate execution authorization.

---

## Authoritative reading order for future sessions

Before writing any code, every Claude Code and Codex session must read these in order:

1. Root `CLAUDE.md`
2. `backend/WORKSPACE.md`
3. `docs/api_contract.md`
4. `backend/docs/DEV006_PLAN.md` (this file)
5. `backend/docs/progress/DEV006_LOG.md`
6. Relevant source files and QA evidence under `backend/docs/qa/`

Shared and root files are authoritative over this plan on any point of conflict.

---

## A. Executive summary and verdict

**Verdict: conditionally ready to start WP-0.** The backend foundation is sound: atomic migrations, DB-verified JWT identity, fail-closed demo isolation, a safe SMS gate, and a deterministic Impact Counter. The combined M1/M2/M4 system is **not demo-reliable yet**. Code reading and data inspection confirmed six actionable defects and two product-decision blockers:

| # | Defect | Severity |
|---|---|---|
| G-1 | Offline weather fallback broken against real M4 files | Critical |
| G-2 | Async AI route handlers block the event loop | High |
| G-3 | Unknown crop returns 500 instead of 422 | High |
| G-4 | AI result provenance not honest | High |
| G-5 | Demo AI cache empty; cache keys volatile | High (deadline) |
| G-6 | Config drift: effective model ID unverified | Medium |

Product-decision blockers:

| # | Blocker |
|---|---|
| B-1 | Risk/ETA formula: partially specified in original M2 spec; not approved for implementation |
| B-2 | Real SMS proof: no production-farmer path; allowlist design needs separate authorization |

**Time-critical (Dec 7):** Live Gemini validation and demo-cache recording must happen before credits expire. No live Gemini calls are authorized by this task. Authorization must be obtained separately (see L-4).

---

## B. Verified repository state

All commands were read-only. No branch was switched; no fetch was run beyond what was already in the remote tracking refs.

| Check | Observation |
|---|---|
| Working tree | `feature/fullstack-app`, clean |
| HEAD SHA | `4a5eaa0dac8c63f8a90565419d1d82edd91563e3` |
| origin/dev SHA | `35cd8512b9d8ae002eeb07c33e51acce82bffe54` |
| origin/feature/ai-agents SHA | `9a2fd8467a4c4f1bb94f7e3a882469cb0ebf89cf` |
| origin/feature/data-qa-pitch SHA | `dc3df926b1ba7bbe92a5d40f007b670f8e211ea8` |
| origin/main SHA | `c8219b9` (short; far behind dev) |
| Topology | dev = data-qa-pitch + PR#2 (ai-agents) + PR#3 (fullstack-app). backend/ is identical between HEAD and dev. |
| Frontend | Only `.gitkeep` on every branch. M3 progress is unverified (local only). |
| venv | Python 3.11.9; every pin in requirements.txt installed at the exact version; `pip check` clean; `google-adk` not installed (not imported by nova_ai). |
| Secrets | No `.env` anywhere. `.env`, `*.db`, `officer_codes.json`, `backend/uploads/` are gitignored. `ai/nova_ai/cache/` is NOT gitignored. |
| Tests | Not run this session (planning only). Baseline is UNVERIFIED. |

**Inspected source:** CLAUDE.md, backend/WORKSPACE.md, docs/api_contract.md, backend/MANUAL_TESTING.md, README.md, ai/WORKSPACE.md, data/WORKSPACE.md, docs/qa/test1_dec06.md. Backend source: config, ai_adapter, routes/*, weather_service, sms, impact, db, manage, deps, uploads, constants, main, requirements. nova_ai source: config, client, fallback, schemas, validation, prompts, all 3 agents, pyproject (partly). Data: all 12 fallback files, both mocks, crops.json, diseases.json, ds_divisions.json, LABELS.md, validate_data.py, fetch script. Backend tests: coverage-agent map (125 functions, 175 items, 1 skip).

**Missing from the repo:** "Document 00/01" holding the Core 16 list and Test #1 criteria. This is a hard dependency for scope and WP-8 acceptance.

**Schedule:** Code Freeze per `data/WORKSPACE.md`: **Dec 9, 2026, 14:00**. AI credits: exact expiry time not yet confirmed (L-1).

---

## C. Team-wide progress matrix

| Member | Observed in repo (dev) | Claimed / expected; not verified |
|---|---|---|
| M1 AI | nova_ai 0.1.0: `diagnose`, `plan_from_soil`, `explain_risk`; fallback engine; 57 offline tests; live `run_smoke.py` | Test #1 live run PENDING in QA log; triage + crop-explorer agents (fallback templates only); `record_cache.py` (Day-2 item). |
| M2 Backend | 9 routes, migrations 002–007, 174 passed/1 skipped (earlier QA, HEAD-only run). | Regression on integrated dev not re-run. `sms_smoke.py` expected by QA Test #4 does not exist. |
| M3 Frontend | Nothing (`.gitkeep` only). | Local progress unknown. Likely targeting `data/mock/*` shapes (M4 lists M3 as a consumer). |
| M4 Data/QA | ds_divisions v1.2, crops, diseases, 12 fallbacks, mocks, 11 test images; validator PASS (4 `needs_check`). | Day-2 files absent on all branches: `sample_farmers`, `impact_factors`, `rescue_plans`, `supply_demand`, `flood_scenario`, `demo_inputs`, `test2_dec07.md`. |

---

## D. Backend capability and feature traceability

Source: README core list (10 features). **Core 16 list is missing from the repo (pending, L-2).**
Scope decisions for Crop Explorer, Officer Triage, and other unresolved features are **pending** the Core 16 specification and team approval. These are not classified as optional.

| Feature | Backend status | Evidence | State |
|---|---|---|---|
| Officer zone-lock | Implemented, tested | routes/auth, migration 004 | Dev-tested, manual ✔ |
| Login / JWT | Implemented, tested | security.py, deps.py | Dev-tested, manual ✔ |
| Live weather + 10-yr history | Implemented | weather_service.py | Live ✔ (earlier manual) |
| **Offline weather fallback** | **Broken against real M4 files** | loader :447-466 vs fallback schema | **Defect G-1** |
| Risk % + ETA, Red ≥ 80 auto-SMS | Null by design; partial M2 spec exists but not approved | `risk_status=formula_pending_approval` | **BLOCKED (B-1 partial spec)** |
| 48 h spray window | Implemented (live data only) | `spray_window_48h` | Dev-tested; offline n/a |
| Plant Doctor + Rain Guard | Implemented via M1 | ai_features.py | Cache-mode manual ✔; live UNVERIFIED; defects G-2, G-3 |
| Soil / Crop Plan | Implemented via M1 | crops.json × acres | Manual incomplete; live UNVERIFIED |
| Crop Explorer | **Scope PENDING** | No M1 agent, no route | Pending Core 16 spec (L-2) |
| To-Do + Impact Counter | Implemented | impact.py = Rule 4 values | Dev-tested |
| SOS damage report | Implemented (no photo) | features.py | Dev-tested |
| Officer dashboard | Implemented; shape ≠ M4 mock | Mock has ds_markers/relief_queue/crop_balance/claim_slip/sms_stats | Integration risk (G-7) |
| Geo-targeted SMS | Dry-run implemented | sms.py | Dry-run ✔; real BLOCKED (B-2) |
| AI relief triage + claim slip | **Scope PENDING** | M1 template only | Pending Core 16 spec (L-2) |
| Crop balance / flood simulation | **Scope PENDING** | Needs M4 Day-2 data | Pending |

---

## E. Technical gap register

✅ = confirmed by code or data reading.

| ID | Sev | Finding | Files | Proposed resolution |
|---|---|---|---|---|
| G-1 | **Critical** | ✅ All 12 fallback files lack `hourly_72h` and use raw Open-Meteo keys. The loader (`weather_service.py:447-466`) requires `hourly_72h`, rejecting all 12. Offline weather returns 503 regardless of fallback files present. | weather_service.py | Add an adapter mapping M4's raw Open-Meteo shape to `current` and `daily`. `hourly_72h=[]` stays honest. Surface `fetched_at`/`data_age_s`. Spray window and Rain Guard become "insufficient data" (fail-closed). Test all 12 real files, malformed input, missing values, and stale timestamps. Never fabricate hourly data. |
| G-2 | **High** | ✅ The `async def` handlers for `/api/plant-doctor` and `/api/crop-plan` call blocking `get_forecast()` (up to ~16.5 s) and `ai_adapter._run()` (up to 29 s) directly. | routes/ai_features.py | Wrap blocking calls in `await run_in_threadpool(...)`. **Important:** a thread-pool wrapper does not cancel running operations; test worker saturation, provider timeouts, concurrent requests, and post-timeout recovery explicitly. |
| G-3 | **High** | ✅ `plant-doctor` with `crop=mango`: `nova_ai.require_core_crop` raises `ValueError` → `_run` re-raises it → route does not catch it → 500. | ai_adapter.py, ai_features.py | Validate crop/ds_id/lang in the backend before calling nova_ai. Map all remaining nova_ai exceptions to `AIUnavailableError` → 503. Never echo `str(exc)`. |
| G-4 | **High** | ✅ `load_cached()` replays results with `is_fallback=false`. The backend reports the configured `ai_mode`, not the real source. A replayed cache entry looks identical to a live answer. | ai_features.py | Obtain actual execution provenance from M1. Distinguish live, cached, and generic-fallback outputs explicitly. Never infer a live result solely from `AI_MODE` or `is_fallback`. Adding `ai_source` is a contract change requiring approval (L-6). |
| G-5 | **High (deadline)** | ✅ No recorded cache on dev. Cache keys include the rain bucket (plant-doctor) and exact budget (soil). `ai/nova_ai/cache/` is not gitignored. run_smoke says "do not commit". | M1 / M4 coordination | M1 records caches for M4 `demo_inputs` today, covering all 4 rain buckets, or removes the bucket from the key. Backend never commits `ai/`. |
| G-6 | Medium | ✅ Backend `GEMINI_MODEL` default (`gemini-2.5-flash`) is dead config. Effective default is nova_ai's `gemini-3.5-flash` (unverified). `nova_ai/config.py` loads `.env` at import and ignores `NOVA_SKIP_DOTENV`. | config.py, ai_adapter.py | Push `GEMINI_MODEL` from backend settings. **Restoring `os.environ` after import is not sufficient isolation.** M1 must honour `NOVA_SKIP_DOTENV`. Until that is confirmed, use explicitly isolated and sanitized test environments. |
| G-7 | Medium | ✅ Mock shapes differ: weather mock adds `alert`, `human_alert_si/ta`, risk values; dashboard mock entirely different. | M3 / M4 | Agree with M3 on authoritative shapes. Backend adds only contract-approved additive fields. Never fabricate risk or triage values. |
| G-8 | Medium | ✅ Real SMS requires a production officer and production farmers. No production-farmer creation path exists. Officer invites are disabled. Twilio trial prefix (38 units) not counted in segment calculation. | sms.py, manage.py | Any real-SMS path must be separately designed, reviewed, and explicitly authorized. It must not bypass normal `is_demo` authorization controls or the existing recipient-selection logic. Keep `SMS_DRY_RUN=1`. |
| G-9 | Medium | AI executor has 4 workers. Timed-out futures keep their threads, bounded by the genai HTTP timeout (12 s × 2 retries). | ai_adapter.py | Document thread-retention behavior. Test saturation and recovery explicitly. Tune `AI_TIMEOUT_S` based on measured live latency (requires authorized live run). |
| G-10 | Low | Relative `NOVA_DATA_DIR`/`DB_PATH` depend on CWD. Fallback `fetched_at` not surfaced. | config.py, weather_service.py | Resolve defaults relative to repo root. Surface fallback age (addressed in G-1 fix). |
| G-11 | Medium | ✅ 125 test functions, 175 collected items, 1 skip (gated by `NOVA_AI_TEST_PATH`/`NOVA_AI_TEST_DATA`). All tests use sync `TestClient`. Fallback fixture is already in normalized shape (hides G-1). Untested: `ValueError` paths (G-3), AI timeout/`_run`, `ai_mode`/`is_fallback` fields, `manage.py`, Tamil "mm" words, `incomplete` weather branch. | backend/tests | WP-0 runs the gated test. WP-2/WP-3 add the missing paths. WP-3 must include a fixture copied from the real M4 KAL-BUL fallback file, not a pre-normalized one. |
| G-12 | Medium | ✅ M4 dashboard mock uses 46.0 kg CO2e/acre. CLAUDE.md Rule 4 mandates 46.2. | data/mock (M4) | Report to M4. Backend keeps 46.2. |
| G-13 | Medium | ✅ `LABELS.md` uses `rice` (catalog key is `paddy`). `leaf_06` ("Tomato Early Blight") is not in `diseases.json` → always `unknown`. No per-image `disease_id`. | data/test_images (M4) | Before WP-1, agree expected answers per image. Without agreement, the ≥9/11 accuracy check cannot be judged. |
| G-14 | Low | ✅ Fetch script deletes fallback files before fetching, no error handling. No hourly data fetched. `validate_data.py` only checks file existence. | data/scripts (M4) | Report to M4. WP-3 does not depend on a fix. |
| B-1 | **Partial spec** | The original M2 specification contains partial deterministic rainfall-classification guidance. It is not reconciled with CLAUDE.md Rule 4 or approved for implementation. No complete numerical risk formula or ETA calculation exists. | — | Record as partially specified and unresolved. Do not invent a formula. Reconcile partial spec with locked rules before implementation, with written team approval (L-3). |

---

## F. Work packages

**WP authorization correction (2026-12-07):** Planning approval does not authorize implementation of WP-2 through WP-8. Each package needs a separate execution prompt. WP-0 verifies two distinct exports: the exact local standalone HEAD and the complete SHA-pinned integrated dev tree, including its own backend, AI, data, and shared configuration. G-1, G-2, and G-3 are hypotheses to reproduce or refute with runtime evidence, not predetermined outcomes.

**Engineering workflow for every WP:** implement → dev tests → implementation report → Codex review → fix → retest → manual acceptance → approval → git checkpoint. No commit without explicit approval.

### WP-0 Integrated baseline (READY — first; no code changes)

**Goal:** establish the real behavior of the combined M1/M2/M4 code before any change.

**Amendment (TD-1):** Test the local backend baseline separately from an exact SHA-pinned integrated dev snapshot. Verify that source revisions and configurations are consistent across runs. The two test runs must use isolated databases, separate ports, fresh temporary caches, and sanitized environment configuration (no real `.env`, no real credentials, `NOVA_SKIP_DOTENV=1`, `AI_MODE=cache`, `SMS_DRY_RUN=1`, `DEMO_MODE=1`).

**Sub-tasks:**

1. **Local baseline (HEAD `4a5eaa0`):**
   - `pytest backend/tests -q` with `NOVA_SKIP_DOTENV=1`, isolated DB.
   - Report exact pass/fail/skip counts; justify any skip.

2. **Integrated dev snapshot (`origin/dev` `35cd851`):**
   - Export `ai/` and `data/` read-only via `git archive -o` per `MANUAL_TESTING.md §1`.
   - Run `pytest backend/tests -q` with `NOVA_AI_TEST_PATH` and `NOVA_AI_TEST_DATA` pointing at the export.
   - The previously skipped nova_ai integration test must now run; pass or fail with a stated reason.
   - Run `pytest ai -q` from the export.

3. **Isolated server smoke (port 8000, temp DB):**
   - `init-db`, `seed-demo`, `uvicorn`.
   - Verify `/health`, login, live weather.

4. **Reproduce defects:**
   - G-1: network blocked → `/api/weather/KAL-BUL` returns 503 despite 12 fallback files present.
   - G-2: measure `/health` latency while a slow plant-doctor call runs concurrently.
   - G-3: `crop=mango` returns 500.

**Completion gate:**
- Local and integrated test counts reported with separate run metadata (SHA, port, DB path, env summary).
- G-1, G-2, G-3 reproduced or refuted with evidence.
- No code changes in this WP.
- Written baseline report in `backend/docs/progress/DEV006_LOG.md`.

---

### WP-1 Live AI validation (DEPENDENT on L-4; TODAY if authorized)

**No live Gemini calls are authorized by this plan or this task.** Authorization and a call budget must be obtained separately (L-4).

**Goal:** confirm live Gemini works end-to-end through the HTTP API.

**Amendment (TD-5):** Record actual provider execution, model ID, per-call latency, schema validity, and safety outcomes for each call. Count retries against the authorized provider-call budget. Do not claim meaningful p95 latency or general accuracy from a small sample.

**Tasks (after authorization only):**
- ≤ 6 HTTP API calls in `AI_MODE=live`.
- 2 plant-doctor (one labelled leaf, two languages).
- 1 crop-plan with a `demo_inputs` budget.
- 1 `models.list` call to verify the model ID.
- Record per-call: latency, `is_fallback`, `ai_source`, schema validity.

**Gate:** every call 200 with valid schema; latency recorded (no p95 claim from ≤ 6 calls). If fails: tune timeout or escalate model ID to M1.

**Fallback:** if not authorized or live fails → mark LIVE-UNVERIFIED; demo with honest cache labelling.

---

### WP-2 AI route reliability (READY; covers G-2, G-3, G-4, G-6, G-9)

**Files:** `backend/ai_adapter.py`, `backend/routes/ai_features.py`, `backend/config.py`, `backend/main.py` (health only), `backend/tests/test_ai_routes.py`, new `backend/tests/test_ai_concurrency.py`.

**Sub-tasks:**

1. Wrap blocking calls in `run_in_threadpool`.
2. Validate crop/ds_id/lang in the backend before nova_ai; return 422.
3. Map all remaining nova_ai exceptions to `AIUnavailableError` → 503; never echo `str(exc)`.
4. Push `GEMINI_MODEL` from backend settings into nova_ai.
5. Add dotenv isolation: use explicitly isolated/sanitized test environments. **Note:** restoring `os.environ` after import is not sufficient. M1 must honour `NOVA_SKIP_DOTENV`; until confirmed, isolate fully.
6. Add `ai_source` field after L-6 approval; expose `ai_available` and model in `/health`.

**Amendment (TD-2):** Concurrency tests must cover:
- Worker saturation (> 4 concurrent slow AI stubs).
- Provider timeout: a call exceeding `AI_TIMEOUT_S` must not block other routes.
- Post-timeout recovery: subsequent requests succeed after a timeout.
- Thread-pool wrapper does not cancel running operations; verify thread retention behavior.

**Amendment (TD-3):** AI provenance must come from actual M1 execution source. `ai_source` values: `live`, `cache`, `generic_fallback`. Do not infer live status from `AI_MODE` or `is_fallback` alone.

**Tests:**
- `crop=mango` → 422.
- Stub raising `ValueError` or `ValidationError` → 503, generic message.
- 2 s slow stub does not delay concurrent `/health` (AsyncClient).
- > 4 concurrent slow stubs: `/health` still responds within 200 ms.
- Provider timeout: post-timeout requests succeed.
- Isolated env: a temporary `.env` with `NOVA_SKIP_DOTENV=1` → variable not leaked into nova_ai.

**Checkpoint:** `fix(backend): non-blocking AI routes, input validation and AI provenance`.

---

### WP-3 Offline weather fallback (READY; covers G-1, G-10, G-11 fixture)

**Files:** `backend/weather_service.py`, `backend/tests/test_weather.py`.

**Sub-tasks:**

1. Add an adapter mapping M4's raw Open-Meteo shape to normalized `current` and `daily`.
2. `hourly_72h=[]` when absent (honest; spray window → "insufficient data", Rain Guard → `incomplete`).
3. Surface `fetched_at` and `data_age_s`.
4. Keep accepting the normalized shape (backward compatible).
5. Never treat a missing value as zero.

**Amendment (TD-6):** Test all 12 real M4 fallback files (not just one). Also test:
- Malformed JSON input → 503.
- Missing required fields → 503.
- Stale `fetched_at` timestamps (> configured threshold).
- Fail-closed Rain Guard when hourly data absent.
- Never fabricate hourly forecasts.

**Tests:**
- Fixture copied from the real M4 KAL-BUL file → 200, `source:"fallback"`.
- All 12 KAL/ANU/NUE files load without error.
- Malformed file → 503.
- Missing required keys → 503.
- `hourly_72h=[]` → spray window "insufficient data", `spray_now=false`.
- Plant Doctor offline → `spray_now=false`.

**Manual check:** network off → `GET /api/weather/KAL-BUL` → fallback data returned.

**Checkpoint:** `fix(backend): accept M4 fallback weather schema with honest labelling`.

---

### WP-4 Demo data and SMS proof (DEPENDENT on M4 Day-2 files and B-2 authorization)

**Amendment (TD-7):** Any real-SMS mechanism must be separately designed, reviewed, and explicitly authorized. It must not introduce an allowlist that bypasses `is_demo` authorization or the existing `(ds_id, is_demo)` recipient-selection controls. Keep `SMS_DRY_RUN=1` until a separate real-SMS authorization is obtained.

**Files:** `backend/manage.py`, `backend/sms.py`, `backend/config.py`, new `backend/scripts/sms_smoke.py`, tests.

**Sub-tasks (dry-run portion, authorized):**
- Seed from M4 `sample_farmers.json` with synthetic phones only.
- Extend `seed-demo` to accept `--from <path>`.
- Smoke script defaults to `SMS_DRY_RUN=1`.
- Tests verify dry-run behavior end to end.

**Sub-tasks (real-SMS portion, requires separate authorization):**
- Design and document an allowlist mechanism that extends, not bypasses, the existing controls.
- Submit for review and approval before implementation.

**Gate (dry-run):** tests prove the dry-run path is complete. No real sends without authorization.

**Checkpoint:** `feat(backend): data-driven demo seeding and dry-run SMS smoke`.

---

### WP-5 Impact factors consistency (DEPENDENT on `data/impact_factors.json`)

- On load, compare M4 factors with CLAUDE.md Rule 4 constants. If they differ, log and keep Rule 4; escalate. Never change silently. Surface `source`/`assumption` metadata optionally.

---

### WP-6 Frontend integration support (DEPENDENT on M3 contact, L-7)

- Produce a shape-diff table: real API vs mocks.
- Add only contract-approved additive dashboard fields.
- Verify CORS for M3's origin.
- No triage or risk values without approved sources.

---

### WP-7 Risk engine (BLOCKED by B-1)

**Amendment (TD-8):** The original M2 specification contains partial deterministic rainfall-classification guidance. This is recorded as partially specified and unresolved. It must be reconciled with CLAUDE.md Rule 4 and approved in writing before any implementation.

Do not invent a numerical formula or ETA calculation. Fields stay null and the demo says "risk formula: partially specified, pending approval".

Only after a complete, written, approved formula:
- `backend/risk.py` (pure, deterministic, unit-tested against worked examples from the spec).
- Fill weather/dashboard risk fields.
- Call `explain_risk`.
- Red ≥ 80 auto-SMS through the existing gate and cooldown.

---

### WP-8 Release candidate (DEPENDENT on WP-2/3 at minimum; WP-4–7 scope pending)

**Amendment (TD-10):** WP-8 cannot receive full-scope acceptance while mandatory approved features remain incomplete. Any reduced demo scope requires an explicit, documented team decision naming the features excluded and confirming the demo accurately represents its limitations.

**Sub-tasks:**
- Full regression on the integrated tree.
- MANUAL_TESTING scenarios A–E.
- Updated implementation report.
- Codex review, then retest.
- Tag proposal.
- RC checkpoint on `feature/fullstack-app`, then PR to `dev` only with explicit approval.

---

**Classification:**

| Status | WPs |
|---|---|
| Ready | WP-0 only; WP-2 and WP-3 require separate execution authorization |
| Dependent | WP-1 (L-4), WP-4 (M4 Day-2 + B-2), WP-5 (impact_factors.json), WP-6 (M3 contact) |
| Blocked | WP-7 (B-1 partial spec), WP-8 (depends on 2/3 minimum) |
| Scope pending | Crop Explorer, Officer Triage, crop balance/flood simulation |
| Complete | 9 routes, auth, migrations, Impact Counter, dry-run SMS |

---

## G. Timeline and critical path

Sessions are work blocks, not hours.

| Day | Session | Work |
|---|---|---|
| Dec 7 | S1 | WP-0. Request authorizations L-1 through L-9. |
| | S2 | WP-1 (only if L-4 authorized today). Alert M1 about G-5 immediately. |
| | S3 | WP-2 |
| | S4 | WP-3 |
| | S5 | Codex review of WP-2 and WP-3 |
| Dec 8 | S1 | Fixes from review, retest |
| | S2 | WP-4 / WP-5 once M4 Day-2 files land |
| | S3 | WP-6 with M3 |
| | S4 | WP-8 RC, full regression, manual run |
| | S5 | Buffer, or WP-7 if B-1 fully resolved |
| Dec 9 | until 14:00 | Final QA only |

**Critical path:** WP-0 → WP-2 → WP-3 → Codex review → WP-8.

**Parallel time-critical:** L-4 authorization → WP-1 + M1 cache recording. Must finish Dec 7.

**Contingency (cut in this order):**
1. WP-6 additive dashboard fields.
2. WP-5 impact-factor comparison.
3. Real-SMS part of WP-4 (demo dry-run only, with honest limitations per TD-10).
4. WP-7 stays blocked.

Never cut: G-1, G-2, G-3, honest provenance labelling.

---

## H. Model and subagent allocation

**Agents actually used in this session:** two read-only Explore agents.

- **M4 data-shape map:** confirmed G-1 and added G-12, G-13, G-14. Confirmed no Day-2 files on any branch; no risk formula anywhere.
- **Backend test-coverage map:** confirmed 125-function/175-item suite with 1 skip. Produced G-11. Found no tests for G-2, G-3, timeout, or provenance paths.

**Proposed for implementation** (sequential; two agents never write the same files):

| Agent | Responsibility | Model/effort | Exclusive files | Isolation | Handover |
|---|---|---|---|---|---|
| Main session | WP-2, WP-3, integration decisions | Opus, high | ai_adapter, ai_features, config, main, weather_service | DB `%TEMP%\nova-dev\*.db`, port 8000 | Implementation report |
| general-purpose worktree (optional) | WP-4 seeding/SMS, after WP-2 on branch | Sonnet, medium | manage.py, sms.py, scripts/sms_smoke.py, test_alerts | Separate DB, port 8001, `SMS_DRY_RUN=1` forced | Diff + test log |
| Explore (read-only) | WP-6 shape diff; M4 Day-2 file intake | Haiku/Sonnet | None | — | Table |
| Codex (external) | Independent review and retest | — | None | Own DB/port | Findings |

No project-level agent config files will be created without approval.

---

## I. Testing matrix

| Layer | Tests | Pass criteria |
|---|---|---|
| Baseline | Backend suite (+ gated nova_ai test); `pytest ai -q` | Counts reported with SHA and config; 0 unexplained skips |
| Regression | Full backend suite after each WP | No previously passing test fails; no assertion weakened |
| Negative | `mango` → 422; GIF → 400; acres 0 → 422; officer on farmer route → 403; corrupt fallback → 503 | Exact codes, envelope intact |
| Security | ds_id from body ignored; demo with `DEMO_MODE=0` → 401; SMS never bypasses `is_demo` controls; no secret in logs, health or errors; dotenv isolation | All hold |
| Concurrency | Worker saturation; timeout non-blocking; post-timeout recovery | `/health` responds ≤ 200 ms under load |
| Integration | Real nova_ai, cache mode, all 12 M4 fallback files | 200 with correct labels; malformed → 503 |
| Live AI (authorized) | ≤ 6 calls via HTTP | 200; actual model ID, latency, `ai_source` recorded per call |
| Manual | MANUAL_TESTING A–E; offline Wi-Fi test; authorized SMS (separate auth) | Recorded in `docs/qa` by M4 |

---

## J. Documentation and handover

- `backend/WORKSPACE.md`: add variables and behavior notes for `ai_source`, fallback age, and isolation guard.
- `backend/MANUAL_TESTING.md`: add offline test, live test (after auth), SMS smoke test.
- One implementation report per WP: changes, test counts, what is live/cache/fallback/blocked.
- Shared documents (`docs/api_contract.md`, `docs/qa/`) changed only by M4 after `CONTRACT CHANGE:` notice.

---

## K. Architecture and dependency diagrams

```mermaid
flowchart LR
  FE[M3 PWA — not in repo]:::blocked --> API
  subgraph API[FastAPI backend — existing]
    AUTH[auth/deps]:::ok
    WX[weather_service]:::ok
    AIR[ai_features]:::fix
    FEAT[todo/damage/dashboard]:::ok
    SMS[sms dry-run]:::ok
    RISK[risk engine — partial spec]:::blocked
  end
  WX --> OM[(Open-Meteo)]
  WX --> FB[(M4 fallback files)]:::fix
  AIR --> NA[nova_ai M1]:::ok --> GEM[(Gemini live)]:::unverified
  NA --> CACHE[(ai cache — empty)]:::fix
  SMS -.real, separate auth required.-> TW[(Twilio)]:::blocked
  RISK -.-> NA
  classDef ok fill:#d1fae5;classDef fix fill:#fef3c7;classDef blocked fill:#fee2e2;classDef unverified fill:#e0e7ff
```

```mermaid
flowchart TD
  WP0[WP-0 baseline] --> WP2[WP-2 AI reliability] --> WP3[WP-3 fallback] --> R[Codex review] --> WP8[WP-8 RC]
  L4{{L-4 live auth}} --> WP1[WP-1 live AI] --> WP8
  M4D{{M4 Day-2 data}} --> WP4[WP-4 seed+SMS dry-run] --> WP8
  M4D --> WP5[WP-5 impact check] --> WP8
  M3{{M3 contact}} --> WP6[WP-6 FE support] --> WP8
  B1{{B-1 partial spec resolved}} -.-> WP7[WP-7 risk — BLOCKED] -.-> WP8
```

---

## L. Approval requests and team dependencies

| ID | Request |
|---|---|
| L-1 | Confirm code freeze **Dec 9, 14:00** and exact AI credit expiry time on Dec 7. |
| L-2 | Provide "Document 00" / Core 16 list (not in the repo). Required for WP-8 scope. |
| L-3 | Provide the complete M2 rainfall-classification spec. Approve a reconciled risk formula (or confirm "risk pending" for the demo) with worked examples. |
| L-4 | Live AI: who holds the key; call budget (≤ 6 proposed); approved model ID. No calls until this is confirmed. |
| L-5 | Real SMS: separate design, review, and explicit authorization. Confirm `SMS_DRY_RUN=1` for all demo runs. |
| L-6 | Additive fields (`ai_source`, fallback age, `/health` additions): notify M3/M4 and record approval. |
| L-7 | M3: current frontend state; whether UI targets mock shapes or real API. |
| L-8 | M1: honour `NOVA_SKIP_DOTENV`; expose actual execution provenance; record demo cache today; decide on committing cache; review cache key (rain bucket / budget). |
| L-9 | M4: Day-2 datasets; optional hourly arrays in fallback files; fix 46.0 → 46.2 CO2e in mock; fix image labels; update QA log. |

---

## M. Git checkpoint policy

- No commit without explicit approval from the Technical Director or team lead.
- Each commit covers exactly one WP.
- Format: `fix(backend): ...` or `feat(backend): ...` with Co-Authored-By trailer.
- Never commit: `.env`, `*.db`, `officer_codes.json`, `backend/uploads/`, `ai/nova_ai/cache/`.
- Commits go to `feature/fullstack-app` only until a PR to `dev` is separately approved.

---

## N. First module: WP-0, then WP-2

**WP-0 completion gate (no code changes):**

1. Backend suite on HEAD (`4a5eaa0`) run with isolated DB and `NOVA_SKIP_DOTENV=1`: counts reported.
2. Backend suite re-run with `NOVA_AI_TEST_PATH` / `NOVA_AI_TEST_DATA` pointing at the `origin/dev` (`35cd851`) export: the previously skipped test now runs; pass or fail with a stated reason.
3. `pytest ai -q` on the export: counts reported.
4. Isolated server smoke (port 8000, temp DB): `/health`, login, live weather.
5. Defects reproduced:
   - G-1: network blocked → 503 despite fallback files present.
   - G-2: `/health` latency measured while slow plant-doctor runs (measured; not "below X" until measured).
   - G-3: `crop=mango` → 500.
6. Written baseline report in `backend/docs/progress/DEV006_LOG.md` with both run SHAs and configurations.

WP-2 starts only after this gate is reviewed.
