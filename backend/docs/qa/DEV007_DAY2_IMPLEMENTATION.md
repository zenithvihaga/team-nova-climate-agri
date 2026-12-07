# DEV-007 / Day 2 Backend Implementation Record

**Owner:** Member 2 — Backend (`feature/fullstack-app`)
**Executed:** 2026-12-07 (Asia/Colombo)
**Base commit:** `4a5eaa0dac8c63f8a90565419d1d82edd91563e3` (uncommitted working tree)
**Pinned references inspected read-only:** M1 `origin/feature/ai-agents`, M4 `origin/feature/data-qa-pitch`

---

## 1. Verdict

Stage A (remaining stabilization) and Stages B, C, E are **implemented and developer
tested**. Stage D is **partially implemented**: the two AI workflows that M1 actually
exposes are complete and hardened; the three planned AI features whose M1 functions or
M4 datasets do not exist are **deliberately not implemented** and are recorded as
coordination items.

**Final regression:** 283 passed, 2 skipped, 0 failed (125.36 s).
**Runtime verification:** 12 end-to-end workflows exercised over real HTTP loopback.

This is **not** 100% backend completion. See §9 and §11.

---

## 2. Module status matrix

| Module | Status | Evidence |
|---|---|---|
| A-1 AI admission capacity (G-9) | Developer tested | 6 tests; permit held for task lifetime |
| A-2 Live daily forecast expiry | Developer tested | 2 tests + live Open-Meteo run |
| A-3 Rain Guard authority over AI | Developer tested | 2 tests |
| A-4 Crop catalog fail-safe (G-3) | Developer tested | 3 tests + runtime 422 with no dataset |
| A-5 Malformed AI output containment | Developer tested | 9 tests (parametrized) |
| B Farmer registration | Developer tested | 6 tests + runtime register/login |
| B Multi-plot (GET/POST /api/plots) | Developer tested | 12 tests + runtime |
| B Demo seeding (plots) | Developer tested | Idempotency verified by repeat run |
| C Smart To-Do (GET /api/todos/{plot_id}) | Developer tested | 6 tests + live-weather runtime |
| C Impact aggregation (GET /api/impact/me) | Developer tested | 6 tests + exact coefficient check |
| C todo-complete plot linkage | Developer tested | 3 tests, backward compatible |
| D Plant Doctor | Developer tested | Pre-existing + Stage A hardening |
| D Soil Vision / Crop Plan | Developer tested | Pre-existing + Stage A hardening |
| D Universal Crop Explorer | **Blocked** | No M1 function exists (§9.1) |
| D Plain-Language Risk Alerts | **Blocked** | Risk formula unapproved (§9.2) |
| E Damage report location + photo | Developer tested | 20 tests + runtime multipart |
| E AI damage triage | **Blocked** | No M1 function exists (§9.3) |
| E Rescue plan route | **Blocked** | No M4 dataset exists (§9.4) |
| F Integration and regression | Complete | §7, §8 |

All implemented modules are **awaiting independent acceptance** (Codex).

---

## 3. Stage A — remaining stabilization corrections

### A-1 Admission capacity bound to task lifetime (G-9, was FAIL)

**Defect:** `_run()` released its semaphore permit in a `finally` block. A caller
timeout therefore returned capacity while the worker thread kept running
(`ThreadPoolExecutor` cannot interrupt a running task), so outstanding work grew
without bound under repeated timeouts. Review reproduced a ninth admission while four
workers were still occupied.

**Fix (`backend/ai_adapter.py`):** the permit is now released by
`future.add_done_callback`, exactly once, when the task genuinely finishes or is
cancelled before it starts. Submission failure releases immediately. On timeout the
caller attempts `future.cancel()`, which succeeds only while the task is still queued.
The semaphore was changed to `BoundedSemaphore` so any future accounting regression
raises instead of silently inflating capacity.

**Deliberate behaviour:** a task cancelled while still queued *does* return its permit,
because it will never consume a worker. Capacity therefore tracks real outstanding work
rather than the number of waiting callers. This is asserted directly by
`test_cancelled_queued_task_returns_capacity`.

### A-2 Expired daily forecasts on the live path (was HIGH, open)

**Defect:** the daily-expiry filter existed only in the fallback paths. Live
`parse_forecast` still returned past dates; review reproduced a `2026-12-06` entry at
Colombo noon on `2026-12-07`.

**Fix (`backend/weather_service.py`):** `parse_forecast` now drops any daily entry
earlier than the **provider's own local date**, derived from `utc_offset_seconds`, so
validity does not depend on when the payload was fetched.

**Verified live:** `GET /api/weather/KAL-BUL` against real Open-Meteo returned
`source=live`, 4 daily entries, `first_date=2026-12-07` — no expired entry.

### A-3 Rain Guard authority over AI (was HIGH, open)

**Defect:** when weather was known the backend trusted M1's `spray_now` even if the
backend's own `guard_active` was true, so a contradictory AI result could clear the
deterministic guard.

**Fix (`backend/routes/ai_features.py`):**
`spray_now = ai_spray_now AND weather_known AND NOT guard_active`.
Spraying is cleared only when weather evidence is sufficient *and* the deterministic
guard is inactive. This makes the backend guard authoritative, per CLAUDE.md Rule 4.

### A-4 Crop catalog could disable validation (G-3, was PARTIAL)

**Defect:** `_get_valid_crops()` returned an empty set when `data/crops.json` was
unreadable, which silently downgraded validation to format-only, so `mango` reached
nova_ai and surfaced as a generic 503 (previously 500). `data/` is **empty on this
branch**, so this was the normal case here, not an edge case.

**Fix:** extracted to `backend/catalog.py`, which never returns an empty set. It reads
`crops.json` when available and otherwise uses `CORE_CROP_IDS` — a verbatim snapshot of
the 5 approved core crop ids from `crops.json` v1.1, added to `backend/constants.py`
alongside the existing DS coordinate snapshot and following the same precedent. The
resolved source is reported as `crop_catalog_source` (`dataset` | `constant_snapshot`),
so a snapshot read is never mislabelled.

Review offered either "fail closed with a service error" or "use an approved stable
catalog"; the latter was chosen because it makes validation **deterministic in every
environment** rather than converting a missing dataset into a total outage of both AI
routes, and it keeps the offline demo working.

**Verified at runtime with neither `crops.json` nor `nova_ai` present:**
`crop=mango` → **422**, `crop=paddy` → 503 from the AI layer only.

### A-5 Malformed AI output could reach 500 (G-3/G-11, was PARTIAL)

**Defect:** result coercions (`float(confidence)`, slicing `treatment_steps`,
`int(suitability_pct)`, `float(est_cost_rs)`, iterating `cost_plan`) ran *after* the
`except` blocks, so malformed upstream output raised out of response construction.

**Fix:** added `_as_float` / `_as_int` / `_as_list` helpers that reject NaN and
infinity, a non-dict result check returning 503, per-item skipping of non-dict crop
options, and clamping of `confidence` to 0..1 and `suitability_pct` to 0..100.

---

## 4. Implemented endpoints

9 locked endpoints unchanged in contract; 5 additive support routes added.

### `POST /api/auth/farmer-register` (new, public)

```json
{"phone":"+94700000001","password":"...","ds_id":"KAL-BUL","name":"K. Perera"}
```
`201` →
```json
{"status":"ok","data":{"token":"...","role":"farmer","ds_id":"KAL-BUL",
  "account_type":"demo","verification_status":"unverified","note":"..."},"error":null}
```
`ds_id` is accepted here only because the caller has no account yet; it is validated
against the 12-division pilot scope and upper-cased. Every other endpoint continues to
derive `ds_id` from the JWT/DB record.

**Fail-closed design:** self-registration is unverified (no OTP, no officer approval),
so it creates **demo identities only** (`is_demo=1`,
`provenance='self_registered_unverified'`) and only while `DEMO_MODE=1`; otherwise
`503`. This mirrors the existing QA-005B rule for public officer claim codes. A
production farmer path requires the verified-registration contract (B-2 / G-8) and is
**not** implemented. Duplicate phone → `409`.

### `GET /api/plots` / `POST /api/plots` (new, farmer)

`POST` body: `{"name":"Lower paddy","crop_id":"paddy","acres":2.0}` → `201`.
`GET` → `{"ds_id","plots":[{plot_id,name,crop_id,acres,ds_id,created_at}],"plot_count","total_acres"}`.

Ownership enforced by filtering on the token's `user_id`. `ds_id` written from the
verified account; a body-supplied `ds_id` is ignored. `acres` must be finite and
`0 < acres <= 1000` (NaN and infinity rejected explicitly). `crop_id` must be in the
catalog. `UNIQUE(user_id, name)` → duplicate is `409`, not a silent duplicate.
Max 50 plots per farmer.

### `GET /api/todos/{plot_id}` (new, farmer)

Returns `tasks`, `task_count`, `status`, `rain_guard`, `ruleset_version`,
`ruleset_basis`, `potential_impact_if_completed`. A plot owned by another farmer
returns `404`, so plot ids cannot be probed across accounts.

### `GET /api/impact/me` (new, farmer)

Aggregates the farmer's own `todo_log` rows. Rows with negative acreage are preserved
in the database but excluded from totals and reported as `excluded_invalid_tasks`.

### `POST /api/todo-complete` (extended, backward compatible)

Adds optional `plot_id`. Omitting it behaves exactly as before. A `plot_id` not owned
by the caller → `404`. Response gains `plot_id`.

### `POST /api/damage-report` (extended, backward compatible)

Now accepts **either** the original JSON body **or** a form body
(`multipart/form-data`, or urlencoded when no photo is attached), dispatched by
`Content-Type`. Adds optional `lat`/`lon`, validated inside the Sri Lanka bounding box
and required as a pair, and an optional `photo` validated by magic bytes through the
existing `uploads.read_image`.

**Only photo metadata is retained** (`photo_sha256`, `photo_mime`, `photo_bytes`).
Image bytes are discarded, preserving the existing posture (`uploads.py`: "images are
processed in memory and never stored") and avoiding a new PII-bearing store. Persisting
damage photos needs an approved retention/privacy policy, which does not exist — see
§9.5. Response gains `lat`, `lon`, `has_photo`, `photo_sha256`, `assessment_status`.

`assessment_status` defaults to `'not_requested'` so an unavailable AI triage is never
presented as a completed assessment.

---

## 5. Smart To-Do rule set and its limits

`backend/todo_rules.py`, `RULESET_VERSION = "rain_guard_deferral_v1"`.

**There is no approved agricultural task catalogue anywhere in the repository.** The
identifiers `clear_drainage` and `mulch` appear only in migration test fixtures, not in
any dataset or specification. Rather than invent rules, this module implements only
tasks whose trigger and benefit are already approved:

- **Trigger:** M1's deterministic Rain Guard condition
  (`rain_prob_48h >= 60%` OR `rain_48h_mm >= 15mm`) — the same condition that governs
  spray clearance under Rule 4.
- **Actions:** the two deferral actions named as the basis of the approved per-acre
  coefficients in `data/impact_factors.json` v1.1:
  - `skip_irrigation` — "Skipping one unnecessary irrigation cycle ahead of forecasted
    rain" (water_l 4000, energy_kwh 2.5)
  - `defer_fertilizer` — "Deferring one top-dressing fertilizer/agrochemical
    application before >60% 48h heavy rain" (fertilizer_kg 15, money_rs 4500)

Every task carries `trigger`, `basis: model_estimate` and a `source` citation.

**The list is empty, with a machine-readable reason, whenever there is no approved
action to recommend:**

| Condition | `status` | tasks |
|---|---|---|
| Rain Guard active, weather usable | `tasks_available` | 2 |
| Rain Guard inactive | `no_preventive_action_indicated` | 0 |
| Forecast missing or incomplete | `weather_unavailable_no_task_generated` | 0 |

No filler task is ever generated. Expanding this set requires an approved agronomic
task specification (§9.6).

`thresholds_source` reports `nova_ai` or `backend_constant`, so a fallback threshold
read is visible rather than implied.

---

## 6. Database schema and migrations

Four new migrations, each idempotent and inside the existing single-transaction runner
with `PRAGMA foreign_key_check` verification. No existing row is modified.

| Migration | Change |
|---|---|
| `008_plots` | New `plots` table; indexes on `user_id`, `ds_id`; `UNIQUE(user_id, name)`; BEFORE INSERT/UPDATE triggers enforcing `0 < acres <= 1000` |
| `009_todo_log_plot` | `todo_log.plot_id INTEGER REFERENCES plots(id)` (NULL for historical rows) + index |
| `010_users_name` | `users.name TEXT` (nullable, additive) |
| `011_damage_report_location_photo` | `damage_reports`: `lat`, `lon`, `photo_sha256`, `photo_mime`, `photo_bytes`, `assessment_status NOT NULL DEFAULT 'not_requested'` + `user_id` index |

Acreage validity is enforced both in the API and by DB trigger, so no code path can
record an impossible plot size. Verified by
`test_plot_db_trigger_blocks_invalid_acres_directly`.

---

## 7. Files and functions changed

| File | Change |
|---|---|
| `backend/ai_adapter.py` | `_run()` rewritten: done-callback permit release, submission-failure release, cancel-on-timeout, `BoundedSemaphore` |
| `backend/weather_service.py` | `parse_forecast()` daily expiry by provider-local date |
| `backend/routes/ai_features.py` | Rain Guard authority; `_as_float`/`_as_int`/`_as_list`; non-dict guards; catalog moved out; `crop_catalog_source` |
| `backend/catalog.py` | **New** — shared crop catalog with snapshot fallback |
| `backend/constants.py` | **New** `CORE_CROP_IDS`, `CORE_CROPS_SNAPSHOT_VERSION` |
| `backend/todo_rules.py` | **New** — deterministic task rule set |
| `backend/routes/plots.py` | **New** — `GET`/`POST /api/plots` |
| `backend/routes/todos.py` | **New** — `GET /api/todos/{plot_id}`, `GET /api/impact/me` |
| `backend/routes/auth.py` | `FarmerRegisterRequest`, `POST /api/auth/farmer-register` |
| `backend/routes/features.py` | Dual-mode damage report; `lat`/`lon`; photo metadata; `plot_id` on todo-complete; finite-number validation |
| `backend/db.py` | Migrations 008–011 |
| `backend/main.py` | Registered `plots_router`, `todos_router` |
| `backend/manage.py` | `DEMO_PLOTS`; idempotent plot seeding |
| `backend/tests/_helpers.py` | Added new modules to the reload list |

**New test files:** `test_stabilization_dev007.py` (19), `test_plots_todos_dev007.py`
(44), `test_damage_report_dev007.py` (20). `test_ai_routes.py` updated for the new
catalog contract (+2 net tests).

---

## 8. Test and runtime evidence

### Command

```
NOVA_SKIP_DOTENV=1 JWT_SECRET=<synthetic> SMS_DRY_RUN=1 AI_MODE=cache DEMO_MODE=1 \
  backend/.venv/Scripts/python.exe -m pytest backend/tests/ -q -ra
```

Interpreter: `backend/.venv/Scripts/python.exe`, **Python 3.11.9**
(FastAPI 0.115.6, pytest 8.3.4, Starlette 0.41.3).

**Result: exit 0 — 283 passed, 2 skipped, 0 failed, 2 warnings.**

Run twice: 125.36 s (first consolidated run) and 61.00 s (final confirmation run,
exit code 0 captured explicitly). The difference is OS file-cache warming, not a
change in test content; both runs had identical pass/skip counts.

Progression: 198 (DEV-006 reported) → 219 (Stage A) → 263 (Stage B/C) → 283 (Stage E).

### Skip reasons (exact, from `-ra`)

| Test | Reason |
|---|---|
| `test_ai_routes.py:282::test_real_nova_ai_cache_mode` | `set NOVA_AI_TEST_PATH and NOVA_AI_TEST_DATA` |
| `test_weather_fallback_wp3.py:297::test_all_twelve_pinned_m4_files_are_schema_compatible` | `set NOVA_M4_FALLBACK_DIR to the pinned M4 fallback directory` |

This **confirms the review's correction**: the DEV-006 report had wrongly named
`test_hs512_and_none_algorithms_rejected` as a skip. That test is a normal passing
test; it only emits an `InsecureKeyLengthWarning`. The DEV-006 report has been
corrected accordingly.

### Warnings (both pre-existing, neither from DEV-007)

1. `starlette/testclient.py:40` — `anyio.abc.BlockingPortal` deprecation (library).
2. `jwt/api_jwt.py:149` — `InsecureKeyLengthWarning` from a test that deliberately
   mints an HS512 token to prove the algorithm is rejected.

### Runtime workflow verification (real HTTP loopback, `127.0.0.1:8111`)

Isolated DB in `%TEMP%`, `AI_MODE=cache`, `SMS_DRY_RUN=1`, `DEMO_MODE=1`, empty
Gemini/Twilio credentials. No paid API call and no real SMS. `nova_ai` and `data/` are
absent on this branch, which made the fail-closed paths directly observable.

| # | Workflow | Result |
|---|---|---|
| 1 | Farmer registration | `201`, `account_type=demo`, `verification_status=unverified` |
| 2 | Login | `200`, working JWT (216 bytes) |
| 3 | Multi-plot create + list | 2 plots, `total_acres=2.5` |
| 4 | `ds_id` spoof in plot body | ignored; stored `KAL-BUL` |
| 5 | Unsupported crop `mango` | `422` with no dataset and no nova_ai |
| 6 | Weather | `source=live` (Open-Meteo); `first_date=2026-12-07`; **no expired daily entry**; `risk_pct=null`, `risk_status=formula_pending_approval` |
| 7 | Smart To-Do with live weather | `tasks_available`, 2 approved tasks, `guard=True`, `ruleset=rain_guard_deferral_v1` |
| 8 | Cross-farmer plot read | `404` |
| 9 | Task completion + impact | 3 tasks / 12.5 acres after 3 idempotent retries counted once; all coefficients exact |
| 10 | Damage report JSON | `201`, location stored, `assessment_status=not_requested` |
| 10b | Damage report multipart + photo | `201`, `has_photo=true`, SHA-256 matches |
| 10c | SVG disguised as PNG | `400` |
| 11 | Plant Doctor without nova_ai | `503` (never 500) |
| 12 | Officer dashboard scoping | KAL officer sees 2 reports; NUE officer sees 0 — no cross-DS leak; farmer → `403` |

**Impact coefficients verified exactly at 12.5 acres (Rule 4):**
water 50 000 L, fertilizer 187.5 kg, cost Rs. 56 250, energy 31.25 kWh,
emissions 577.5 kg CO2e = `12.5 x 46.2`.

**G-2 event-loop responsiveness (the measurement review could not perform):**

| Condition | `/health` mean | `/health` max |
|---|---|---|
| Unloaded baseline | 9.5 ms | 75.5 ms |
| 12 concurrent threadpool-bound requests | **2.6 ms** | **3.0 ms** |

All 12 concurrent requests returned `503` (fail-closed, no 500s). WP-0 previously
measured a 2984 ms `/health` delay under a single blocking request. **G-2 resolved with
runtime evidence.**

### Demo seeding idempotency

First run: 4 farmers + 6 plots created. Second run: **0 + 0**, "existing left
unchanged". Repeatable with no duplication and no overwrite.

---

## 9. TEAM COORDINATION REQUIRED

### 9.1 Universal Crop Explorer — M1 dependency, high, blocks the feature only

M1's `ai/nova_ai/__init__.py` at `origin/feature/ai-agents` exports exactly
`diagnose`, `explain_risk`, `plan_from_soil`. **There is no crop-explorer function.**
`POST /api/crop-explorer` was therefore not implemented.

- **Owner:** M1. **Acceptance:** a named exported function with a documented signature
  and output schema, plus the agreed request/response contract.
- **Safe temporary behaviour:** route absent; no invented crop guidance, citations or
  verification status.
- **Message:** "DEV-007 could not implement `POST /api/crop-explorer`: `nova_ai`
  exports only `diagnose`, `explain_risk` and `plan_from_soil`. Please confirm whether
  a crop-explorer function is planned, and publish its exported name, signature and
  output schema with the source/verification fields it returns."

### 9.2 Plain-Language Risk Alerts — Technical Lead decision, high, blocks the feature only

`explain_risk(ds_id, risk_pct, eta_hours, hazard, crops, lang)` requires `risk_pct`,
`eta_hours` and `hazard` as **deterministic caller inputs**. No approved risk formula
exists (blocker B-1), so the backend cannot supply them without inventing them, which
Rule 4 forbids.

- **Owner:** Technical Lead + M2. **Acceptance:** an approved deterministic formula for
  `risk_pct`, `eta_hours` and `hazard` classification, with worked examples.
- **Safe temporary behaviour:** `risk_pct: null`, `risk_status:
  "formula_pending_approval"` on weather and dashboard responses (verified at runtime).
- **Message:** "`explain_risk` is ready to integrate but needs deterministic
  `risk_pct`, `eta_hours` and `hazard` from the backend. Until the formula is approved
  we return `risk_pct: null`. Please approve the formula, or confirm that risk alerts
  are out of scope for the demo."

### 9.3 AI damage triage — M1 dependency, medium, blocks the feature only

No triage function exists in M1. `assessment_status` is stored and defaults to
`'not_requested'`, so no report is ever shown as assessed.

- **Owner:** M1. **Acceptance:** exported function name, input schema (photo? text?),
  output schema, and failure semantics.
- **Safe temporary behaviour:** reports persist with `pending` status and
  `not_requested` assessment; nothing is fabricated.
- **Message:** "Is an AI damage-triage function planned? The damage-report schema
  already carries `assessment_status` (`not_requested` today). Please publish the
  exported name and input/output schema; we will add `pending`/`completed`/`failed`
  transitions only once failure semantics are defined."

### 9.4 Rescue plan dataset — M4 dependency, medium, blocks the feature only

`origin/feature/data-qa-pitch` contains no rescue-plan dataset
(`data/` holds `crops.json`, `diseases.json`, `ds_divisions.json`,
`impact_factors.json`, `demo_inputs.json`, `mock/`, `scripts/`, `test_images/`).
`GET /api/rescue-plan/{ds_id}` was not implemented.

- **Owner:** M4. **Acceptance:** an authoritative, sourced per-DS rescue dataset and an
  agreed response contract.
- **Safe temporary behaviour:** route absent. No emergency instructions are generated,
  since unsourced emergency guidance is a safety risk.
- **Message:** "`GET /api/rescue-plan/{ds_id}` needs an authoritative per-DS rescue
  dataset with sources. We will not generate emergency instructions from an
  unapproved source. Please publish the dataset and the field contract."

### 9.5 Damage photo retention — Technical Lead decision, medium, acceptance gate only

Photos are validated and discarded; only SHA-256, MIME and byte size are stored.
Persisting images needs a retention period, access rules and a deletion path, and would
change the "never stored" posture of `uploads.py`. `backend/uploads/` is also
git-ignored under Rule 6.

- **Acceptance:** an approved retention/privacy policy, or confirmation that metadata
  is sufficient for the demo.
- **Message:** "Damage photos are currently verified and discarded, with only a
  SHA-256 digest retained. Storing them needs an approved retention period, access
  control and deletion path. Please confirm whether metadata-only is acceptable for
  the demo."

### 9.6 Smart To-Do task catalogue — M4 / Technical Lead, medium, limits scope only

Only the two Rain-Guard deferral actions are approved (§5). A richer To-Do list needs an
approved agronomic specification: task id, trigger condition, affected crops, season,
and benefit basis.

- **Message:** "The To-Do engine currently emits only the two deferral actions that
  `impact_factors.json` already justifies. To expand it we need an approved task
  specification with, per task, a deterministic trigger, applicable crops and a
  sourced benefit basis. We will not invent agronomic rules."

### 9.7 TDR-001 CO2e rationale — M4, low, documentation only

`impact_factors.json` sets `co2e_kg.value = 46.2`, which **matches**
`backend/impact.py` (`round(15*3 + 2.5*0.5, 1) = 46.2`) and CLAUDE.md Rule 4. The
inconsistency is in the **explanatory text only**: its `assumption` says "~1 kg CO2e
from 2.5 kWh", implying a 0.4 kg/kWh grid factor (total 46.0), while the stated
`calculation` field acknowledges the backend uses 0.5 (total 46.25 → 46.2). The field
carries `"status": "needs_check"`.

**No code change was made.** The approved value 46.2 is preserved and no silent switch
between 46, 46.2 and 46.25 occurred.

- **Message:** "`impact_factors.json` `co2e_kg.value` 46.2 agrees with the backend and
  Rule 4; only the prose diverges (0.4 vs 0.5 kg CO2e/kWh grid factor). Please fix the
  `assumption` text to state the 0.5 factor, or approve a value change explicitly — we
  will not change 46.2 without an approved decision."

### 9.8 Additive response fields — M2 → M3/M4 notification, medium (extends L-6)

New additive fields for frontend awareness: `crop_catalog_source` (plant-doctor);
`lat`, `lon`, `has_photo`, `photo_sha256`, `assessment_status` (damage-report and
officer dashboard); `plot_id` (todo-complete); and the whole `plots`, `todos` and
`impact/me` payloads. Also `verification_status` on farmer-register.

- **Message:** "Day 2 adds 5 support routes and several additive response fields. No
  existing field changed type or meaning. `docs/api_contract.md` still documents only
  the 9 locked endpoints — please confirm who extends it (M4 owns `docs/`)."

### 9.9 Contract ownership of the 5 new routes — M4 / Technical Lead, medium

`docs/api_contract.md` is owned by M4 and lists 9 locked endpoints. The 5 new routes
are implemented as additive support routes and are **not** yet in that document.
Backend cannot edit `docs/` under Rule 2.

- **Message:** "Please add `POST /api/auth/farmer-register`, `GET|POST /api/plots`,
  `GET /api/todos/{plot_id}` and `GET /api/impact/me` to the locked contract, or tell
  us to treat them as unversioned support routes. Exact request/response shapes are in
  §4 of this document."

### 9.10 M1 dotenv isolation (carried forward, unresolved)

Pinned M1 `config.py` calls `load_dotenv()` at import regardless of
`NOVA_SKIP_DOTENV=1`; the backend's `GEMINI_MODEL` push does not govern M1 credentials.
Still M1-owned. Unchanged from the DEV-006 review.

### 9.11 M4 fallback freshness (carried forward, demo gate)

The 12 pinned fallback files are dated Dec 6 and exceed the 6-hour freshness window;
they contain no hourly arrays, so spray clearance correctly stays disabled. Still
M4-owned, and a demo gate rather than a development blocker.

---

## 10. Engineering decisions

1. **Approved-snapshot catalog over hard failure (A-4).** Review allowed either. The
   snapshot makes `mango` a deterministic 422 everywhere instead of turning a missing
   M4 dataset into a full outage of both AI routes, and it follows the existing
   `DS_COORDS_SNAPSHOT` precedent with an explicit source label.
2. **Permit released on successful cancel.** A queued task that is cancelled will never
   run, so holding its permit would under-report capacity. The bound tracks real
   outstanding work; asserted explicitly by test.
3. **`BoundedSemaphore`.** Converts any future double-release into a loud error.
4. **Content-Type dispatch on damage-report.** The only way to add multipart without
   breaking the JSON clients covered by `test_features.py`, `test_contract.py` and
   `test_deps.py`. Pydantic validation is preserved via `model_validate`, and the
   `ValidationError` is mapped to the same 422 envelope the global handler produces.
5. **Photo metadata only.** Keeps the existing "never stored" posture and introduces no
   new PII store pending a retention policy.
6. **Demo-only farmer registration.** Consistent with the QA-005B rule that predictable
   or unverified provisioning yields demo identities only.
7. **Shared `catalog.py`.** Removes duplicate catalog logic between AI routes and plots.
8. **`thresholds_source` surfaced.** Prefers visible provenance over a silent fallback.

---

## 11. Remaining defects, limitations and deferred work

1. **Not 100% complete.** Crop Explorer, risk alerts, AI triage and rescue plan are
   unimplemented for the external reasons in §9.1–§9.4.
2. **`ai/` and `data/` are empty on this branch,** so AI-path and dataset-path
   integration is proven only against stubs plus the pinned revisions inspected
   read-only. Integrated verification needs the merged tree.
3. **G-4 provenance unresolved.** `ai_mode` and `is_fallback` still do not prove a live
   Gemini call; no `ai_source` field exists. Needs M1 + an approved additive field.
4. **G-5 demo AI cache** not demonstrated populated.
5. **No live AI or real SMS executed.** `AI_MODE=cache`, `SMS_DRY_RUN=1` throughout.
6. **`explain_risk` untested against real M1** — not called at all.
7. **Weather `source=cached`** was observed on the To-Do call because the preceding
   weather call populated the in-process cache; this is intended behaviour, not staleness.

---

## 12. Git status and scope compliance

**No git operation was performed:** no `add`, `commit`, `push`, `merge`, `rebase`,
branch switch or tag. All work is uncommitted on `feature/fullstack-app`.

Only backend-owned paths were modified. **No change** to `ai/`, `frontend/`, `data/`,
shared `docs/` or root configuration. No new dependency was installed; no file was
deleted. No `.env`, `data/officer_codes.json`, `*.db` or `backend/uploads/` content was
created in the repository — runtime databases were written to `%TEMP%` and removed.
`ai/` and `data/` were read only through `git show` on pinned remote revisions; nothing
was copied into the working tree.
