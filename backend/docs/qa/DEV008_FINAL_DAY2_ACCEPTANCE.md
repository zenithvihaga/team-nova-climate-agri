# DEV-008 — Final Day 2 completion, stabilization and backend quality audit

**Owner:** Member 2 — Backend (`feature/fullstack-app`)
**Date:** 2026-12-07, Asia/Colombo
**Interpreter:** `backend/.venv/Scripts/python.exe` (Python 3.11.9)
**Developer acceptance:** the five QA-007 P0/P1 defect groups are corrected and
tested. **This is developer acceptance, not independent verification.**

---

## 1. Source state

| Component | Revision | How established |
|---|---|---|
| Backend | `4a5eaa0dac8c63f8a90565419d1d82edd91563e3` + uncommitted DEV-007/008 work | `git rev-parse HEAD` |
| M1 `feature/ai-agents` | `ab0f6cba271789a929599b2c97738e71d54d5d60` | `git rev-parse origin/feature/ai-agents` after `git fetch --all` |
| M4 `feature/data-qa-pitch` | `9aa2e973b147d570319428980a50ad659d1610e2` | same |
| M3 `feature/frontend` | `81bcc52124a87bdc20dbb70571289ab78a55451a` | same |
| `origin/dev` | `9aa2e973b147d570319428980a50ad659d1610e2` | same (now equal to M4's head) |

All three teammate-reported heads matched the repository exactly. Teammate
branches were exported read-only with `git archive` into
`%TEMP%/claude/.../dev008/{m1,m4}` and used as pinned test inputs. **No teammate
branch was merged and no teammate file was modified.**

Local `ai/` and `data/` are empty on this branch, so every M1/M4 claim below was
checked against the pinned export, not against a local copy.

---

## 2. Closure matrix — historical Codex findings

| ID | Finding | Disposition in DEV-008 |
|---|---|---|
| **QA-007 P0-A** | Impact fabrication (1,998 acres on a 1-acre plot) | **Newly corrected.** Server-issued task identity; §3.A |
| **QA-007 P0-B** | `"false"` → `spray_now` true; unsafe spray text retained | **Newly corrected.** Strict validation + structural suppression; §3.B |
| **QA-007 P1-C** | Stale cache cleared spraying from past hours | **Newly corrected.** Serving-time re-anchoring; §3.C |
| **QA-007 P1-D** | Duplicate registration by phone format; fixed lines accepted | **Newly corrected.** Canonical E.164 at every boundary; §3.D |
| **QA-007 P1-E** | Synthetic placeholder selectable for real delivery | **Newly corrected.** Two-gate authorisation + per-recipient eligibility; §3.E |
| QA-007 seeding | Demo plot attached to a production account | **Newly corrected.** Conflict-aware, dataset-driven seeding; §3.D |
| QA-007 P2 (catalog cache) | `catalog.py` caches its choice for the process lifetime | **Deferred, documented.** Correct for a fixed deployment; a dataset refresh needs a restart. Recorded in `WORKSPACE.md`. |
| G-1 | Weather gaps / late start / UTC half-hour / live daily expiry | **Previously verified + extended.** Re-anchoring now covers the cached and stale paths too |
| G-2 | Async AI routes block the event loop | **Previously verified** (QA-007: no measurable health delay) |
| G-3 | Unknown crop 500 / catalog fails open | **Previously verified.** Re-confirmed over HTTP: `crop=mango` → 422 |
| G-4 | AI provenance not verifiable | **Blocked — M1.** No per-call source field exists (QA007-C06) |
| G-5 | Demo AI cache not demonstrated | **Blocked — M1.** The pinned package contains no cache directory (verified by `find`) |
| G-6 | M1 calls `load_dotenv` at import | **Blocked — M1.** Still present at `ai/nova_ai/config.py:12,17,19` |
| G-7 | Frontend mock shapes vs real API | **Blocked — M3** |
| G-8 | No production farmer path | **Open by design.** Registration stays demo-only and fail-closed pending B-2 |
| G-9 | AI admission capacity released early | **Previously verified** (QA-007 confirmed the permit bound) |
| G-10 | Relative path defaults | **Previously verified** |
| G-11 | Test coverage gaps | **Largely closed.** 362 tests, 0 skipped; trilingual suppression now covered |
| G-12 | 46.0 / 46.2 / 46.25 CO₂e | **Value agrees (46.2).** Prose divergence is TDR-001, M4 docs only. **No code change.** |
| G-13 | LABELS.md `rice` vs `paddy` | **Open — M4** |
| G-14 | Fetch script deletes before fetching | **Open — M4** |
| B-1 | Risk/ETA formula unapproved | **Open — Technical Lead.** `risk_pct` stays `null` |
| B-3 | M1 has no `explore_crop` / `triage` | **Still reproducible.** Re-verified against `ab0f6cb`; §4 |
| B-4 | No rescue-plan dataset | **Data resolved, contract not.** The file now exists but is `needs_expert_review`; §4 |
| B-5 | No approved agronomic task catalogue | **Open — M4.** To-Do still limited to two approved actions |

---

## 3. Correction evidence — the five mandatory defect groups

### A. P0 — Environmental impact integrity

**Root cause.** `POST /api/todo-complete` credited the `action` and `acres` from
the request body after checking only plot ownership. There was no issued task, no
supported-action check, no acreage derivation and no completion lifecycle, and
every call was treated as a new legitimate occurrence.

**Correction.** Impact credit now requires a task the backend itself issued.

* `backend/tasks.py` (new) — `issue`, `load`, `complete`. The action comes from
  the issued row; the acreage comes from the `plots` record.
* Migration **012** — `issued_tasks` table with
  `UNIQUE(user_id, plot_id, action)`, plus `todo_log.issued_task_id` and a
  partial `UNIQUE(issued_task_id)` index.
* `GET /api/todos/{plot_id}` persists each deterministically generated task and
  returns its integer `task_id`. Issuing is idempotent, so polling the list
  cannot mint creditable tasks.
* `POST /api/todo-complete` takes `task_id` only. Completion is a conditional
  `UPDATE ... WHERE status = 'open'` with the credited row inserted in the same
  transaction.
* An `Idempotency-Key` already bound to another task returns **409** instead of
  replaying the first row.
* Still sending `action`/`acres`/`plot_id` is a **422** with an explanatory
  message, not a silently ignored field.

**Fail-safe decision.** No repeat window is approved, so each (farmer, plot,
action) is issuable exactly once. The credit a plot can ever earn is bounded by
*approved actions × plot acreage* — at most **2 × acres**. Recurring eligibility
is **QA007-C01**; until it is answered the endpoint fails closed rather than
guessing a window.

**Historical rows are preserved.** Pre-012 `todo_log` rows keep their credit and
still aggregate; `GET /api/impact/me` now reports `server_issued_task_count` and
`legacy_task_count` so verified credit is distinguishable from legacy credit.

**Evidence** (`test_qa007_closure_dev008.py`, section A, and runtime §6):

| Probe | Result |
|---|---|
| Two invented actions at 999 acres on a 1-acre plot | **422** each; impact total 0 acres / 0.0 kg CO₂e |
| Legitimate task completed, then repeated 5× with re-issue between rounds | 2 credited rows, 2.0 acres, 92.4 kg CO₂e — the approved bound |
| Valid `task_id` plus `acres: 999.0` | **422**; the subsequent clean call credits 1.0 acre |
| Forged `task_id` / another farmer's `task_id` | **404** both (indistinguishable) |
| 8 concurrent completions of one task | 8 × 200, exactly **1** `todo_log` row, 3.0 acres |
| One `Idempotency-Key` reused for a second task | **409**; the second task stays uncredited |

### B. P0 — AI output and Rain Guard safety

**Root cause.** Two separate problems. `bool(result.get("spray_now"))` made the
string `"false"` truthy, and an unparseable confidence became `0.0` inside a
200 response — clamping untrusted data so it looked authoritative. Separately,
`spray_now` was correctly forced false while the AI's own `treatment_steps` were
forwarded verbatim, so a farmer could read "Spray now despite the rain".

**Correction.**

* `_strict_bool`, `_strict_number`, `_strict_text` replace the coercers. Safety-
  critical fields (`spray_now`, `confidence`, `disease_id`, `is_fallback`,
  `treatment_steps`) must have the right **type** and range, or the request fails
  closed with **503**. Booleans are not accepted as numbers and vice versa.
* Crop-plan options that fail validation are **dropped, not zeroed** — a
  "0% suitable, Rs. 0" row reads like a real recommendation. If every option is
  unusable the request returns 503; `cost_plan_complete` reports partial data.
* `is_fallback` uses an identity test (`is True`), so `"false"` cannot report a
  cached result as live.
* **Treatment steps are suppressed structurally, not filtered.** Whenever the
  Rain Guard blocks spraying (guard active, or weather unknown), the AI step list
  is replaced wholesale by three deterministic si/ta/en strings that only restate
  the approved hold policy and the Agriculture Instructor escalation path. No
  keyword screening is involved, so the same advice in Sinhala or Tamil, by
  paraphrase, or naming a chemical instead of "spray", cannot survive.
* Response fields added for honesty: `ai_spray_now`, `treatment_steps_source`,
  `ai_treatment_steps_suppressed`, `treatment_hold_reason`.

**Self-review correction.** My first version suppressed the steps whenever
`spray_now` was false, which also discarded valid *non-spray* advice (removing
infected leaves, improving drainage) when the weather was fine. Suppression is
now tied to the **guard**, not to the spray decision. See §5.

**Evidence** (section B):

| Probe | Result |
|---|---|
| `spray_now: "false"` in dry weather | **503**, not a spray clearance |
| `confidence` = NaN, ±inf, −0.5, 1.5, `"0.8"`, `None`, `True` | **503** in all 7 cases |
| Missing `spray_now` / `confidence` / `disease_id` / `is_fallback` | **503** in all 4 cases |
| Wet weather + unsafe steps in en/si/ta | 200, `spray_now` false, all three unsafe strings absent, `treatment_hold_reason: rain_guard_active_ai_steps_suppressed` |
| Weather unavailable + "Spray immediately" | 200, suppressed, reason `weather_unavailable_ai_steps_suppressed` |
| Dry weather, AI clears spraying | AI steps forwarded, `ai_treatment_steps_suppressed` false |
| Dry weather, AI declines to spray | AI's non-spray advice **still forwarded** |
| `suitability_pct: inf`, `cost_plan` with NaN | bad option dropped, bad cost line dropped, `cost_plan_complete: false` |

### C. P1 — Cached weather serving safety

**Root cause.** `parse_forecast` filtered to future hours **at parse time**. The
cache stored that payload and served it later unchanged, so after three hours
`hourly_72h[0]` was a past hour and `spray_window_48h` read `first[0] == 0` as
"safe right now". QA-007 reproduced exactly this: safe hours 13–15 cleared
spraying at 16:00 while the real current hour had 80% rain probability.

**Correction.** `reanchor_forecast()` is applied on **every** serving path —
live, cached, stale and fallback — inside `get_forecast`:

* hourly entries before the current Colombo hour are dropped;
* the remainder must start at the current hour and be contiguous, or it is
  discarded entirely;
* fewer than 48 remaining hours is discarded rather than evaluated on partial
  evidence, which leaves the forecast unusable for spray clearance (the
  fail-closed outcome: `coverage_hours` 0, no clearance, guard active);
* daily entries before the current local date are dropped;
* `spray_window_48h` now takes the anchor and requires the first entry to **be**
  the current hour, reporting `series_aligned_to_current_hour`.

The input is never mutated — cached dicts are shared between requests, so new
containers are built and the cached original stays intact. The six-hour freshness
policy, the source labels and `data_age_s` are unchanged.

**Evidence** (section C and runtime §6):

| Probe | Result |
|---|---|
| 3-hour-old series, safe hours 13–15, current hour 80% rain, over HTTP | `is_safe_now` **false**; served series starts at the current hour |
| 5-hour-old parsed payload re-anchored | all hours ≥ anchor, all days ≥ today, **original dict unchanged** |
| 20 future hours only | series discarded, `coverage_hours` 0, no clearance |
| Series starting 2 hours ahead | `series_aligned_to_current_hour` false, `is_safe_now` false |
| Colombo offset after trimming | `+05:30` preserved; first entry == anchor |
| Live then cached serve over HTTP | both anchored to `2026-12-07T17:00:00+05:30`; daily dates all ≥ today |

### D. P1 — Farmer identity and seed data integrity

**Root cause.** A `^\+?[0-9]{9,15}$` regex with verbatim storage. One mobile
could register three times, and fixed lines and foreign numbers passed.

**Correction.** `backend/phone.py` (new) owns phone identity:

* canonical form `+947XXXXXXXX`; separators stripped; `0771234567`,
  `771234567`, `+94771234567`, `94771234567`, `0094771234567` all collapse to one
  value, making the existing `UNIQUE(phone)` index a real identity constraint;
* **carrier-agnostic** — any `07x` block is accepted, so a newly allocated block
  needs no code change. Only the TRCSL cellular `07` prefix is accepted, so fixed
  lines are rejected;
* used by registration, officer claim, **login lookup**, migration 014 and demo
  seeding;
* migration **014** rewrites stored numbers **conflict-aware**: a row is
  rewritten only when its canonical form is free; nothing is merged, deleted or
  reassigned, and a non-mobile number is preserved for manual review.

**Seeding.** `manage.py` now reads M4's `sample_farmers.json` as the authoritative
roster, validating every record (canonical mobile, pilot DS, approved `crop_id`,
finite positive acreage) and skipping — never repairing — invalid ones. Three
safety rules:

1. a non-demo account is never touched and never receives a seeded plot;
2. a demo account whose DS differs from the dataset keeps its own DS and is
   skipped;
3. every conflict is printed, so the operator decides.

**QA007-C04 mapping resolved by the data owner.** `sample_farmers.json` meta
states: *"backend/manage.py DEMO_FARMERS seeds +94700000002 into KAL-BUL, but
here farmer 2 (phone 02) is in KAL-AGA. M2 must align DEMO_FARMERS (or seed from
this file)."* The backend now seeds from the file and the built-in fallback was
aligned to KAL-AGA. No existing account's DS is ever rewritten.

**Evidence** (section D/F and runtime §6):

| Probe | Result |
|---|---|
| 7 renderings of one mobile | second registration **409** in every case; login succeeds with every rendering |
| `0112345678`, `+12025550123`, 9 and 11 digit, `0871234567`, letters, empty | **422** in all 7 cases |
| Login with a fixed line | **401**, identical to an unknown account |
| Migration over 4 legacy rows | local and bare-country-code rewritten, canonical untouched, fixed line preserved, **4 rows still present** |
| Two rows that would collide | **both survive**; the colliding one keeps its original rendering |
| Seed with a production account on the same phone | 0 plots attached; `ds_id` and `is_demo` untouched |
| Seed with a DS-conflicting demo account | DS **not** reassigned |
| Seed from real M4 dataset, run twice | 24 farmers / 46 plots, then **0 / 0**; 12 DS; 0 non-canonical phones; phone 02 → KAL-AGA |
| Unsupported crop and negative acreage in the roster | both plots skipped, not repaired |

### E. P1 — Real SMS recipient safety

**Root cause.** `sms.py` filtered by officer DS and `is_demo` only. A production-
labelled account holding one of M4's synthetic placeholder numbers was selected
for mocked real delivery, and there were no consent or verification columns.

**Correction.**

* `SMS_REAL_SEND_APPROVED` (default `0`) is a **second, independent gate**:
  clearing `SMS_DRY_RUN` alone no longer authorises real traffic.
* Migration **013** adds nullable `users.phone_verified_at` and
  `users.sms_consent_at`. **No API or CLI sets them** — no approved verification
  or consent flow exists — so every account is currently ineligible and the
  real-send path selects nobody. That is the intended state.
* `recipient_eligibility()` applies three independent tests: not a synthetic
  placeholder (checked **first and regardless of `is_demo`**), verified ownership,
  recorded consent.
* The whole `+947000000xx` block is treated as reserved, because M4's roster
  allocates it by `farmer_id` and nobody has shown those numbers are unassigned.
* Defence in depth: the send loop refuses a placeholder or non-canonical number
  even if the selection query were to change.
* Dry run still reports the whole DS audience, so demo and manual testing are
  unaffected; `real_eligible_count` and `real_ineligible_reasons` report honestly
  what real delivery *would* do.
* Officer jurisdiction, identity-class scoping and the atomic cooldown are
  unchanged.

**Evidence** (section E):

| Probe | Result |
|---|---|
| `SMS_DRY_RUN=0` alone, eligible recipient, credentials present | `dry_run: true`, **zero** provider calls |
| Both gates open, unverified production farmer | 0 recipients, 0 calls, `phone_ownership_unverified: 1` |
| Both gates open, verified+consenting **placeholder** number | 0 calls, `synthetic_placeholder_number: 1` |
| Both gates open, one eligible + one other-DS + one demo | provider called for **exactly** the eligible same-DS number |
| Dry run after seeding the real M4 roster (KAL-BUL) | 2 recipients listed, `real_eligible_count: 0`, reason `synthetic_placeholder_number: 2`, 0 calls |

**No real SMS or verification message was sent at any point.** Twilio was always
a local fake that records attempted recipients.

---

## 4. Remaining Day 2 features — verified against the pinned revisions

| Feature | Status | Evidence |
|---|---|---|
| Plant Doctor | **Complete, hardened** | §3.B |
| Soil Vision / crop plan | **Complete, hardened** | §3.B |
| Smart To-Do + completion | **Complete, corrected** | §3.A |
| Impact Counter | **Complete, corrected** | §3.A |
| Multi-plot | **Complete** | unchanged since DEV-007 |
| Farmer registration | **Complete, demo-only** | §3.D |
| Damage report (location + photo metadata) | **Complete** | runtime §6 |
| Officer dashboard | **Complete** | runtime §6 |
| Geo SMS (manual, dry run) | **Complete, gated** | §3.E |
| **Universal Crop Explorer** | **Blocked — M1** | `ai/nova_ai/__init__.py` at `ab0f6cb` exports only `diagnose`, `explain_risk`, `plan_from_soil`. No `explore_crop`. |
| **AI damage triage** | **Blocked — M1** | same file: no `triage`. `assessment_status` stays `not_requested`; an unavailable assessment is never shown as complete. |
| **Plain-language risk alerts** | **Blocked — Technical Lead (B-1)** | `explain_risk` exists but needs caller-supplied `risk_pct`/`eta_hours`/`hazard`; no approved formula. `risk_pct` stays `null`. |
| **72-hour rescue plans** | **Blocked — M4 + expert reviewer** | `rescue_plans.json` v1.1 now holds 5 plans, but `meta.review_status = "needs_expert_review"` and `meta.assumed_keys` says the field set is *"proposed keys (no consumer yet); confirm with M1/M3"*. Implementing it would both expose unreviewed emergency guidance and invent a contract. **Not implemented.** |

**M4 dataset validation** (pinned `9aa2e97`):

| Dataset | Finding |
|---|---|
| `sample_farmers.json` v1.1 | 24 farmers, 2 per DS across all 12 DS, 24 unique phones `+94700000001‑24`, `consent_sms: true` throughout. Phone 02 is **KAL-AGA**. Now the backend's seeding source. Consent in the file is **not** imported as proven consent. |
| `impact_factors.json` v1.1 | 4000 L / 15 kg / Rs 4500 / 2.5 kWh / **46.2 kg CO₂e** — matches Rule 4 and `impact.py`. **Unchanged.** TDR-001 is prose only. |
| `rescue_plans.json` v1.1 | 5 plans, 5 phases each, si/ta/en. `needs_expert_review`; keys unconfirmed. No consumer added. |
| `supply_demand.json` | 22 entries, 12 DS, 5 crops, `demo_data: true`, `yield_basis: assumption`. **Inspected only** — Day 3 scope, not implemented. |
| `crops.json` | 5 approved crop ids; matches `CORE_CROP_IDS` exactly |
| 12 fallback weather files | Still no hourly array and no units block; fetched 2026-12-06T14:24Z. The schema test passes; operational six-hour freshness fails on Dec 7, so the fallback path yields no spray clearance. **QA007-C08.** |

**M1 integration checks** against `ab0f6cb`: `load_dotenv` still runs at import
regardless of `NOVA_SKIP_DOTENV` (`config.py:12,17,19`); there is **no packaged
cache directory** (`find` returned nothing); no per-call provenance field. G-4,
G-5 and G-6 therefore remain open as **QA007-C06**. `is_fallback` is reported
honestly but is still not proof of origin.

---

## 5. Self-review findings and subsequent corrections

| # | Found by | Issue | Correction |
|---|---|---|---|
| 1 | Own review of the new code | Suppressing AI steps whenever `spray_now` was false also discarded valid non-spray advice in safe weather | Suppression tied to `guard_blocks_spraying`, not to the spray decision; new test `test_safe_weather_keeps_non_spray_advice_when_the_ai_declines` |
| 2 | Own test run | `str.format()` applied to a message containing the literal `{plot_id}` raised `KeyError` → 500 on a 422 path | Replaced with `_retired_fields_message()`; covered by `test_todo_complete_rejects_client_supplied_acreage` |
| 3 | Own placeholder test | The first `_PLACEHOLDER_RE` only matched `+9470000000x`, missing `+94700000010`‑`24` — three quarters of M4's roster | Regex corrected to the full reserved `+947000000xx` block; all 24 ids asserted |
| 4 | Consequence of #3 | `test_alerts` used `+94700000015/16` as *production* farmers — those are themselves M4 placeholders, which is precisely the QA-007 P1-E finding | Test moved to ordinary subscriber numbers with a comment explaining why |
| 5 | Hygiene scan | `tasks` local in `officer_dashboard` shadowed the imported `tasks` module | Renamed to `completed` |
| 6 | Own review | Flaky test of my own making: asserted `is_safe_now` true for a series anchored to "now", which only holds during daylight hours | Test now asserts alignment plus the deterministic daylight rule |

---

## 6. Test and runtime evidence

### Consolidated regression (final)

```
NOVA_SKIP_DOTENV=1 SMS_DRY_RUN=1 AI_MODE=cache DEMO_MODE=1
GEMINI_API_KEY="" GOOGLE_GENAI_USE_VERTEXAI=0
NOVA_AI_TEST_PATH=<pinned M1 ai/>  NOVA_AI_TEST_DATA=<pinned M4 data/>
NOVA_M4_FALLBACK_DIR=<pinned M4 data/fallback>
JWT_SECRET=<random 48-byte per run>
backend/.venv/Scripts/python.exe -m pytest backend/tests -q -ra --tb=short
```

**Exit 0 — 362 passed, 0 failed, 0 skipped, 2 warnings, 66.49 s.**

Both formerly gated integration tests **executed** against the real pinned
packages: `test_real_nova_ai_cache_mode` (M1 in cache mode, empty key) and
`test_all_twelve_pinned_m4_files_are_schema_compatible` (12 M4 files).

Progression: DEV-006 198 → DEV-007 283 (+2 skipped) → **DEV-008 362, 0 skipped**.
76 net-new tests, 58 of them in `test_qa007_closure_dev008.py`.

The two warnings are pre-existing and not backend code: Starlette/AnyIO's
deprecated `BlockingPortal` alias, and PyJWT noting that a deliberately short
HS512 key in a security test is below the RFC 7518 recommendation.

### Runtime HTTP verification

Live `uvicorn` on `127.0.0.1:8123`, temporary database, pinned M1/M4 paths,
`AI_MODE=cache`, `SMS_DRY_RUN=1`, no provider credentials. Live Open-Meteo was
reached (`source: live`, then `cached`). **33 / 33 checks passed.** Highlights:

* the original exploit returned **422** twice and left impact at 0 acres / 0.0 kg;
* a legitimate task credited **1.0 acre / 46.2 kg** once, repeat reported
  `already_completed`, forged id **404**;
* weather served at `2026-12-07T17:00:00+05:30` on both the live and the cached
  serve, `series_aligned_to_current_hour: true`, `is_safe_now: false`, daily dates
  `2026-12-07`→`2026-12-10` with no expired entry;
* plant doctor: guard active, `spray_now: false`,
  `treatment_steps_source: deterministic_rain_guard_hold`;
* `crop=mango` **422** before any AI call; SVG disguised as PNG **400**;
* damage report 201 via JSON *and* multipart; `photo_sha256` stored,
  `assessment_status: not_requested`;
* farmer → officer dashboard **403**; unauthenticated → **401**.

The server was stopped and every temporary database removed. No `.db`, `.env`,
`officer_codes.json` or `uploads/` exists in the working tree.

---

## 7. Database schema and migration changes

| Migration | Change |
|---|---|
| **012_issued_tasks** | `issued_tasks` table (`UNIQUE(user_id, plot_id, action)`, status CHECK, `idx_issued_tasks_user`); `todo_log.issued_task_id` + partial `UNIQUE(issued_task_id)` |
| **013_users_sms_eligibility** | `users.phone_verified_at`, `users.sms_consent_at` — both nullable, both NULL for every account |
| **014_canonical_phones** | Rewrites `users.phone` to canonical E.164, conflict-aware; logs unparseable and colliding rows |

All three follow the existing rules: one `BEGIN IMMEDIATE` transaction each,
recorded in `schema_migrations` in the same transaction, `PRAGMA
foreign_key_check` verified, idempotent on re-run, and **no historical row
deleted, clamped or merged**. Verified by `test_migrations.py` and by replaying
014 over synthetic legacy rows.

---

## 8. Repository hygiene audit

**Changed within authorized backend files:**

* **3 unused imports removed** — `Path` (`test_auth.py`), `os` (`test_deps.py`),
  `json` (`test_stabilization_dev007.py`). A full AST scan of all 48 backend
  Python files now reports **0** unused imports.
* **Duplicated safety-critical logic consolidated.** `ai_features.py` and
  `todos.py` each carried the same ~20 lines of forecast fetch, 48-hour
  aggregation, completeness test and threshold comparison. Two copies of one
  safety comparison can drift, so it moved to `backend/rain_guard.py`. The two
  call sites differ only in which verdict they request, and the difference is now
  **named** rather than implicit:
  * `active_or_unknown` — fail-closed, used for spray clearance;
  * `active_with_evidence` — evidence required, used for task generation, so a
    missing forecast cannot manufacture a task.
  Regression was identical (344 → 344) across the refactor, confirming no
  behaviour change.
* **Shadowed name fixed** — `tasks` local in `officer_dashboard`.
* **`pydantic` warning removed** — a misplaced `deprecated=True` on `Field()`
  (12 warnings per run, now 0).

**Dead code deliberately retained:** `constants.risk_level_for` has no consumer
while B-1 is open, but it implements the **approved** risk colour bands. Rather
than delete approved logic or leave it untested, its bands are now pinned by
`test_approved_risk_bands`.

**Verified, not assumed, before concluding anything was unnecessary.** The scan
flagged 12 "unreferenced" definitions — every route handler and exception
handler. All are registered by decorator; none was removed. The 14 registered
`/api` operations plus `/health` were enumerated from `app.routes` after the
refactor to confirm nothing was dropped.

**Checked and clean:** no circular imports (all modules import standalone); every
`get_connection()` paired with a `close()` in `try/finally`; the 18 broad
`except Exception` handlers are all deliberate boundary handlers around untrusted
input (AI output, provider payloads, dataset files) with `# noqa` and a comment;
no global mutable state beyond the documented process caches; `.gitignore` covers
`.env`, `*.db`, `backend/uploads/`, `data/officer_codes.json`.

### File deletion candidates — approval requested, nothing deleted

| Path | Purpose | Evidence it may be obsolete | Dependency analysis | Risk | Recommendation |
|---|---|---|---|---|---|
| `backend/.gitkeep` | Placeholder that kept an empty `backend/` in Git | `backend/` now holds 60 tracked files; the placeholder has no remaining function | Tracked by Git; referenced by nothing; no tooling reads it | Very low, but it is a tracked file | **Ask the Technical Lead**, then delete in a normal commit |
| `ai_agents/` (repo root) | Unknown | Empty directory, **untracked**, not in any CLAUDE.md Rule 2 ownership mapping | No code references it | Unknown — ownership unclear | **Report only.** Outside `backend/`; not mine to remove. Technical Lead to identify and remove |

No other obsolete module, duplicate implementation, redundant script or duplicate
document was found. `WP-3_*`, `DEV006_*` and `DEV007_*` records are **historical
QA evidence and are retained**. No `git clean`, `git reset --hard` or recursive
deletion was run.

---

## 9. Engineering decisions and rationale

1. **Reject the legacy completion body rather than keep it working.** The old
   shape *was* the vulnerability; preserving it would preserve the exploit. The
   error message names the replacement, so a consumer is told what to change
   instead of silently losing data. Contract change → **QA007-C09**.
2. **Issue a task once, with no repeat window.** Any repeat window I chose would
   be invented business logic. Issuing once is deterministic, caps the credit a
   plot can earn, and makes the missing decision visible as
   `repeat_policy: repeat_policy_pending_approval`.
3. **Suppress AI steps structurally instead of filtering words.** Keyword
   screening cannot cover Sinhala, Tamil, paraphrase, or advice that names a
   chemical rather than the act of spraying. Replacing the list removes the whole
   class of failure; the substitute text restates approved policy and prescribes
   no treatment.
4. **Drop malformed AI values; do not clamp them.** A clamped value looks
   authoritative. Dropping an option, or failing the request, is honest.
5. **Re-anchor on serve, not in the cache.** The cached payload stays whole and
   shared; trimming is per-request and immutable. This avoids a shared-mutation
   race and keeps `data_age_s` and the source labels truthful.
6. **Two independent SMS gates plus per-recipient eligibility.** A single flag is
   one mistaken environment variable away from real traffic. Blocking the
   placeholder block *before* the `is_demo` test is what closes the exact probe
   QA-007 ran.
7. **Follow the data owner on the phone-02 mapping.** M4's own file instructs M2
   to align; that is the authority this backend lacked. Existing accounts are
   still never rewritten.
8. **Extract `rain_guard`, keep `catalog.py` as it is.** The first removes a real
   duplication of safety-critical logic. The second is a documented operational
   trade-off, not a defect, and the review itself called it P2 and "not a reason
   for a broad refactor."
9. **Do not implement rescue plans.** The data exists, but it is flagged
   `needs_expert_review` with explicitly proposed keys. Building against it would
   both publish unreviewed emergency guidance and invent a contract.

---

## 10. TEAM COORDINATION REQUIRED

| ID / owner / priority | Evidence · required action · acceptance · gate · safe interim · message |
|---|---|
| **QA007-C01** — Technical Lead, **P1** (was P0; the exploit is closed, the policy is not) | DEV-008 bounds credit to one completion per (farmer, plot, action). **Action:** approve a repeat/recurrence policy (per season? per rain event? cooldown?) and whether the credit should re-open. **Accept:** a documented rule the backend can enforce deterministically. **Gate:** limits Impact Counter realism only; the defect is fixed. **Interim:** single-use tasks, `repeat_policy_pending_approval` reported. **Message:** "QA-007's 1,998-acre exploit is closed: completion now needs a server-issued task and one task is creditable once. Please approve the repeat/recurrence rule so a farmer completing a genuine second irrigation deferral can be credited." |
| **QA007-C02** — M1, **P2** (backend side closed) | Malformed booleans now fail closed and contradictory steps are suppressed. **Action:** M1 to guarantee real JSON booleans and finite confidences, and to state whether its step list may ever recommend spraying. **Accept:** typed schema published; no step list contradicts the Rain Guard. **Gate:** none — backend is safe either way. **Interim:** strict validation + structural suppression. **Message:** "The backend now rejects non-boolean spray_now and replaces your treatment steps whenever the Rain Guard blocks spraying. Please confirm the typed output schema so valid advice is not suppressed more often than necessary." |
| **QA007-C03** — **closed** | Cached/stale/fallback paths re-anchored at serving time; reproduced and fixed. No action required. |
| **QA007-C04** — M4 + Technical Lead, **P2** (mapping resolved) | Backend now seeds from `sample_farmers.json`; phone 02 is KAL-AGA per M4's own `meta`. **Action:** confirm `sample_farmers.json` is the single authoritative demo roster. **Accept:** written confirmation; backend stops carrying a fallback list. **Gate:** demo-data acceptance. **Interim:** dataset preferred, built-in fallback aligned, conflicts reported and never auto-resolved. **Message:** "The backend now seeds 24 farmers / 46 plots from sample_farmers.json and follows your KAL-AGA mapping for phone 02. Please confirm the file is the authoritative roster." |
| **QA007-C05** — Technical Lead, **P1** | `phone_verified_at` and `sms_consent_at` exist and are NULL everywhere; `SMS_REAL_SEND_APPROVED` defaults off; a mocked real send selects nobody. **Action:** approve the ownership-verification and consent policy, and who may set those columns. **Accept:** no unverified, non-consenting or placeholder recipient can be selected — already enforced; the policy is what is missing. **Gate:** blocks real SMS and production registration only. **Interim:** dry run, with `real_eligible_count: 0` reported honestly. **Message:** "Real SMS is now behind two gates plus per-recipient verification and consent, and the whole +947000000xx placeholder block is blocked. Please approve the verification/consent policy and who records it; until then real delivery reaches nobody by design." |
| **QA007-C06** — M1, **P1** | At `ab0f6cb`: no `explore_crop`, no `triage`, `load_dotenv` at import (`config.py:12,17,19`), no packaged cache directory, no per-call source field. **Action:** publish callable schemas for explorer and triage; honour `NOVA_SKIP_DOTENV`; add a per-call provenance field; ship demo cache artifacts. **Accept:** isolated import, verifiable result origin, deterministic demo cache. **Gate:** blocks Crop Explorer, AI triage, G-4 and G-5 only. **Interim:** features absent, `is_fallback` reported without claiming it proves origin. **Message:** "We re-checked ab0f6cb: nova_ai still exports only diagnose, explain_risk and plan_from_soil, still calls load_dotenv at import, and ships no cache directory. Please publish explorer/triage schemas and fix isolation and provenance." |
| **QA007-C07** — M4 + expert reviewer, **P2** | `rescue_plans.json` v1.1 has 5 reviewed-pending plans; `meta.assumed_keys` says the field set is proposed with no consumer. **Action:** complete the expert safety review and freeze the field/trigger contract. **Accept:** `review_status` cleared and a confirmed key contract. **Gate:** blocks rescue publication only. **Interim:** no route; nothing unreviewed is exposed. **Message:** "The rescue dataset is in place. We have deliberately built no route while review_status is needs_expert_review and the keys are marked proposed. Please complete the safety review and freeze the contract." |
| **QA007-C08** — M4, **P2** | 12 fallback files fetched 2026-12-06T14:24Z, still without an hourly array or units block; CO₂e prose implies 0.4 kg/kWh against the approved 46.2. **Action:** refresh genuine observations with hourly arrays and units; fix the prose. **Accept:** files inside the six-hour window; prose consistent with 46.2. **Gate:** demo offline mode. **Interim:** stale files yield no spray clearance; **value stays 46.2**. **Message:** "The fallback files are a day old and still have no hourly array, so offline mode cannot clear spraying. Please refresh with hourly data and units, and reconcile the 0.4/0.5 grid-factor prose without changing 46.2." |
| **QA007-C09** — Technical Lead + M4 + M3, **P1** | `docs/api_contract.md` lists 9 operations; the backend serves 14, and `POST /api/todo-complete` has **changed shape** in DEV-008. **Action:** approve the 5 additive operations, the new fields, the 409 statuses, **and the todo-complete contract change**; publish the authoritative Core 16 list. **Accept:** versioned contract acknowledged by M3. **Gate:** final integration gate. **Interim:** backend serves the corrected contract; M3 must send `task_id`. **Message:** "POST /api/todo-complete now takes {task_id} only — action and acres are derived server-side, because the old body let a 1-acre plot claim 1,998 acres. M3 must read task_id from GET /api/todos/{plot_id}. Please approve this change, the 5 additive routes, and provide the Core 16 list." |
| **QA007-C10** — Technical Lead + M4, **P2** | Only two To-Do actions have an approved basis; damage photo bytes are discarded. **Action:** approve an agronomic task catalogue with triggers and benefits, and a photo retention/access/deletion policy. **Accept:** approved triggers and benefits; a written photo policy. **Gate:** feature scope. **Interim:** two deferral actions; metadata-only photos; `assessment_status: not_requested`. **Message:** "Smart To-Do still emits only the two deferral actions that impact_factors.json justifies, and we keep only photo hashes. Please approve a task catalogue and a photo retention policy." |
| **QA007-C11** — Technical Lead / provider, **external, Day 3** | Twilio lists Sri Lanka two-way SMS as unsupported; no inbound route exists. **Action:** confirm an inbound-capable provider or approve a labelled simulation. **Accept:** demonstrated inbound capability, or an approved simulation plus signature/replay/correlation contract. **Gate:** blocks Reply 1/2 only. **Interim:** no inbound route. **Message:** "Twilio does not support two-way SMS for Sri Lanka. Please confirm an alternative provider or approve an explicitly labelled simulation before we build Reply 1/2." |
| **NEW QA008-C12** — Technical Lead, **P3** | `ai_agents/` is an empty untracked root directory outside every Rule 2 ownership mapping; `backend/.gitkeep` is now functionless. **Action:** identify `ai_agents/` and approve removal of both. **Accept:** a clean root. **Gate:** none. **Interim:** both left untouched. **Message:** "There is an empty, untracked `ai_agents/` directory at the repo root that no Rule 2 mapping covers, and backend/.gitkeep is now redundant. Please confirm we can remove them." |

Resolved and not repeated: rescue **dataset creation** (file now exists) and the
QA007-C03 stale-cache request (fixed here).

---

## 11. Remaining defects, blockers and limitations

1. **Not independently verified.** Everything above is developer testing of my own
   implementation.
2. **Crop Explorer, AI triage, risk alerts and rescue plans are absent** — blocked
   on M1 functions that do not exist, an unapproved risk formula, and an
   unreviewed dataset with proposed keys.
3. **`risk_pct`, `hazard`, `eta_hours` are permanently `null`** until B-1.
4. **Real SMS reaches nobody by design.** Correct, but it means the real-send path
   has never been exercised against a live provider.
5. **AI provenance is still unprovable** (G-4). `is_fallback` is honest but is not
   evidence of origin.
6. **Offline weather fallback cannot clear spraying** — M4's files are stale and
   lack hourly arrays (QA007-C08). Correct behaviour, reduced demo capability.
7. **Smart To-Do has only two actions** (QA007-C10).
8. **`catalog.py` caches its dataset/snapshot choice for the process lifetime** —
   a dataset refresh needs a restart (P2, documented).
9. **`POST /api/todo-complete` is a breaking contract change.** M3 must send
   `task_id`. Flagged as QA007-C09; the alternative was keeping an exploitable
   endpoint.
10. **Demo seeding imports no consent.** `sample_farmers.json` sets
    `consent_sms: true`, but synthetic placeholders cannot consent, so the field
    is deliberately ignored.

---

## 12. Backend functional coverage

**Scoring method, stated plainly:** the authoritative Document 00 / Core 16 list
is still absent from the repository, so this reuses QA-007's own 14 provisional
capability groups to keep the two reports comparable. Equal weights, PASS = 1,
PARTIAL = 0.5, FAIL/BLOCKED = 0. **This is an acceptance score, not an
implementation percentage or a test-coverage figure.**

| # | Capability | QA-007 | DEV-008 | Basis |
|---:|---|---|---|---|
| 1 | Zone-locked auth, registration, login | PARTIAL | **PASS** | Canonical identity; demo-only registration is a deliberate, documented limit |
| 2 | Live/history weather, risk/ETA | PARTIAL | PARTIAL | Weather solid; risk/ETA blocked by B-1 |
| 3 | 48-hour spray window | FAIL | **PASS** | Re-anchored on every path; reproduced and fixed |
| 4 | Rain-safe Plant Doctor | FAIL | **PASS** | Strict typing + structural suppression |
| 5 | Soil photo / crop plan | PARTIAL | PARTIAL | Hardened; generic fallback remains until M1 ships a cache |
| 6 | Universal Crop Explorer | BLOCKED | BLOCKED | No M1 function at `ab0f6cb` |
| 7 | Multi-plot | PASS | PASS | Unchanged |
| 8 | Smart To-Do generation / completion | FAIL | PARTIAL | Completion is authoritative; the catalogue is still two actions |
| 9 | Impact Counter | FAIL | **PASS** | Server-authoritative, bounded, exploit closed |
| 10 | SOS / damage | PARTIAL | PARTIAL | Works; photo retention and triage scope unapproved |
| 11 | 72-hour rescue | BLOCKED | BLOCKED | Data exists, review and contract do not |
| 12 | Officer dashboard / relief triage | PARTIAL | PARTIAL | Dashboard works; triage needs M1 |
| 13 | Geo SMS / automatic / reply | PARTIAL | PARTIAL | Manual dry run with a real eligibility gate; automation is Day 3 |
| 14 | Crop balance / flood simulation | BLOCKED | BLOCKED | Day 3, not authorized |

**Acceptance score: 5 PASS + 6 PARTIAL = 8 / 14 = 57.1%** (QA-007: 28.6%).

Neither 362 passing tests nor 14 operations proves full core completion. The
remaining gap is almost entirely external dependencies, not backend work.

---

## 13. Git status and ownership compliance

Branch `feature/fullstack-app`. **No git operation was performed** — no `add`,
`commit`, `push`, `merge`, `rebase`, `branch` switch, `clean` or `reset`. Only
remote-tracking refs were fetched.

Working tree, all paths under `backend/`:

* **Modified (tracked, 20):** `WORKSPACE.md`, `ai_adapter.py`, `config.py`,
  `constants.py`, `db.py`, `main.py`, `manage.py`, `routes/ai_features.py`,
  `routes/auth.py`, `routes/features.py`, `sms.py`, `weather_service.py`,
  `tests/_helpers.py`, `tests/test_ai_routes.py`, `tests/test_alerts.py`,
  `tests/test_auth.py`, `tests/test_deps.py`, `tests/test_features.py`,
  `tests/test_main.py`, `tests/test_weather.py`
* **New (untracked):** `phone.py`, `rain_guard.py`, `tasks.py`, `catalog.py`,
  `todo_rules.py`, `routes/plots.py`, `routes/todos.py`,
  `tests/test_qa007_closure_dev008.py` and the other DEV-007 test files,
  `docs/`
* **Deleted:** none

`ai/`, `data/`, `frontend/`, shared `docs/` and root configuration were **not
modified**; teammate code was read only via `git archive` into a scratch
directory. No dependency was installed or upgraded. No live Gemini or Vertex AI
call, no real SMS, no verification message, no deployment. No `.env`, `*.db`,
`data/officer_codes.json` or `backend/uploads/` exists in the working tree
(Rule 6). No Day 3 feature was started.

---

## 14. Day 2 checkpoint and Day 3 readiness

**Recommended checkpoint.** Commit the backend work now, in two commits:
corrections (`fix(backend): …`) and the quality audit (`refactor(backend): …`).
Do **not** tag it a release while QA007-C09 is open — M3 cannot call
`todo-complete` until it sends `task_id`, so **that message is the most urgent
item on this list.**

**Day 3 readiness.** Ready for isolated non-SMS, non-safety development. **Not**
ready for real delivery, nor for any claim of complete core coverage. The
Day 3 scheduler still needs B-1, and inbound replies still need QA007-C11.

**Is further independent Codex verification materially necessary? Yes.** Three
reasons: the five corrections are safety-critical and were tested by their own
author; the exploit probes were written by the same person who wrote the fixes,
so they may share a blind spot; and `POST /api/todo-complete` changed shape,
which an independent reviewer should check against the contract and against M3's
expectations. Suggested priority:

1. Re-run the QA-007 impact exploit, and attack the new path — concurrent
   completions, task ids across farmers, `Idempotency-Key` manipulation, direct
   `issued_tasks` tampering.
2. Attack AI output again: non-boolean types, non-finite numbers, unsafe advice
   in Sinhala and Tamil, and whether any suppression path leaks AI text.
3. Re-run the stale-cache probe, plus midnight and hour-boundary cases.
4. Phone identity: more renderings, and migration 014 over messy legacy data.
5. SMS: confirm no provider call is possible for an unverified, non-consenting or
   placeholder recipient under every flag combination.
6. Challenge the engineering decisions in §9, especially single-use task issuance
   and wholesale step suppression.
7. Independently reproduce the 362 / 0 / 0 run.

---

## 15. Final checkpoint gate (appended 2026-12-07)

Supervisor provisional acceptance received. This section appends only the new
evidence produced while confirming the six final safety invariants; it does not
restate sections 1–14.

### 15.1 One new backend-owned defect found and corrected

Invariant 3 is worded as *"through any user-visible response field"*, which is
wider than the two fields the earlier review named. Auditing **every** field of
the `/api/plant-doctor` response against that wording exposed a real leak:

- **Defect.** `rain_warning` was forwarded verbatim from the AI whenever
  `weather_known` was true — including while the Rain Guard was active. A model
  returning `"No rain expected. Safe to spray now."` would have had that string
  rendered to a farmer underneath a deterministic hold, i.e. a user-visible field
  contradicting the guard. `spray_now` and `treatment_steps` were already safe;
  this third field was not.
- **Correction** (`backend/routes/ai_features.py`): `rain_warning` is now
  assigned from the same guard-conditional branch as `treatment_steps`. When the
  guard blocks spraying the text comes from the deterministic trilingual
  `_RAIN_GUARD_WARNING` / `_NO_WEATHER_WARNING` constants; only when the guard is
  inactive is the AI's own warning forwarded, and then only after
  `_strict_text()` validation performed **inside** the existing
  `_MalformedAIOutput` try block (a non-string value fails closed to 503, it is
  not coerced). Added `rain_warning_source` and `advisory_source` so the origin
  of the sentence is machine-checkable.
- **Note on provenance.** This defect was found by the implementer during the
  checkpoint audit, not by independent review. It does not reduce the need for
  the independent verification requested in §14 — it is evidence for it.

### 15.2 Six final safety invariants

| # | Invariant | Verdict | Evidence |
|---|---|---|---|
| 1 | Credits cannot be duplicated by new issuance, repeated retrieval or changed idempotency keys | **CONFIRMED** | `tasks.issue()` is `INSERT OR IGNORE` + `SELECT` under `uq_issued_tasks_identity(user_id, plot_id, action)`, so repeated `GET /api/todos/{plot_id}` returns the same `task_id`. Credit is the conditional `UPDATE … WHERE status='open'`; `rowcount == 1` is the only path that writes `todo_log`. A different `Idempotency-Key` on a completed task cannot re-credit, and a key already bound to another task is rejected 409. DB backstop: partial `uq_todo_log_issued_task`. |
| 2 | Unapproved recurring-task semantics cannot inflate impact | **CONFIRMED** | Each `(farmer, plot, action)` is creditable exactly once; no repeat window exists to exploit. `repeat_policy: "repeat_policy_pending_approval"` is returned rather than guessed. The known cost — a genuine second deferral is not creditable — is recorded as B-6 / QA007-C01. |
| 3 | Malformed or unsafe AI output cannot authorize spraying through **any** user-visible field | **CONFIRMED after the §15.1 fix** | `spray_now = ai_spray_now and weather_known and not guard_active`. When the guard blocks, `treatment_steps`, `rain_warning` and `advisory` are all replaced by deterministic trilingual text — suppression is structural (whole list replaced), not keyword screening, so Sinhala/Tamil/paraphrase cannot slip through. `test_no_user_visible_field_can_authorise_spraying_against_the_guard` injects spray instructions in si/ta/en and asserts no AI substring reaches any of the three fields. |
| 4 | Legacy phone collisions cannot cause ambiguous authentication or cross-account access | **CONFIRMED** | `backend/phone.py` is the single normalizer; registration, login, seeding and lookup all canonicalize to `+947XXXXXXXX` before touching the DB. Migration 014 rewrites a legacy row only when the canonical form is free, logs conflicts, and never merges, deletes or reassigns. An unparseable number is treated identically to an unknown account. `test_legacy_phone_collision_cannot_authenticate_ambiguously` — PASSED. |
| 5 | Real SMS cannot occur without explicit authorization and verified eligibility; all delivery tests used mocked providers | **CONFIRMED** | Two independent flags (`SMS_DRY_RUN=0` **and** `SMS_REAL_SEND_APPROVED=1`) plus per-recipient `phone_verified_at` and `sms_consent_at`, which nothing in the codebase currently populates — so real delivery presently reaches nobody by construction. Mocked-provider audit: only `test_alerts.py` and `test_qa007_closure_dev008.py` set `SMS_REAL_SEND_APPROVED`; all four real-send sites route through `_officer_app()`, which patches `_twilio_client_factory` to a `_RecordingClient` fake; no test imports `twilio`; `conftest.py` blocks `httpx.get` globally. `twilio 9.4.1` *is* installed, so the patching is load-bearing rather than incidental. No real SMS or verification message was sent. |
| 6 | Synthetic identities from the **complete** M4 dataset remain excluded from real delivery | **CONFIRMED** | `_PLACEHOLDER_RE = ^\+947000000[0-9]{2}$` reserves the whole published block, covering all 24 farmers (an earlier draft matched only `…0x`, missing 18 of 24 — corrected, see §5). `recipient_eligibility()` rejects a placeholder **before** consulting `is_demo`, so promoting a synthetic row to production does not make it deliverable. `test_entire_m4_roster_is_excluded_from_real_delivery` seeds all 24, promotes every one to production + verified + consenting, drives all 12 DS divisions and asserts `recorder.attempts == []` — PASSED. |

### 15.3 Test evidence for this gate

- Focused invariant tests: **19 passed**. The two heaviest were re-run with `-v`
  to prove execution rather than skip:
  `test_entire_m4_roster_is_excluded_from_real_delivery PASSED`,
  `test_legacy_phone_collision_cannot_authenticate_ambiguously PASSED`.
- Full regression re-run, justified because `routes/ai_features.py` changed in
  §15.1: **372 passed, 0 failed, 0 skipped, 2 warnings, 84.70 s, exit 0** on
  `backend/.venv/Scripts/python.exe` (Python 3.11.9), with pinned read-only
  exports of M1 `ab0f6cb` and M4 `9aa2e97`, `NOVA_SKIP_DOTENV=1`,
  `AI_MODE=cache`, `SMS_DRY_RUN=1` and a temporary random JWT secret.
  This supersedes the 362 figure quoted in §6 and in `DEV007_LOG.md`.
- Progression: DEV-006 198 → DEV-007 283 (+2 skipped) → DEV-008 344 → 362 →
  **372, 0 skipped**.
- No test was modified to hide a failure; the suite was not re-run without a
  source change to justify it.

### 15.4 Checkpoint content inspection

- Branch `feature/fullstack-app`, tracking `origin/feature/fullstack-app`; local
  `HEAD` == remote == `4a5eaa0`; **0 unpushed commits**.
- 20 modified tracked files + 14 untracked entries = **44 files**, every one
  under `backend/`. No teammate-owned path (`ai/`, `frontend/`, `data/`,
  shared `docs/`, root config) appears.
- Scan for `.env`, `officer_codes`, `*.db`, `*.db-wal`, `*.db-shm`, `uploads/`,
  `*.pyc`, `__pycache__`, `*.log`, `*.key`, `*.pem`, `secret`: **none present**
  (Rule 6 satisfied).
- Content scan for provider-key patterns (`AC…`, `sk-…`, `AIza…`): none. Every
  phone literal is either an M4 synthetic placeholder or a test-only fixture; no
  real personal data.
- No file was deleted. All migrations, regression tests and historical QA
  evidence are retained.

### 15.5 Breaking contract change — recorded for coordination

`POST /api/todo-complete` body is now `{"task_id": <int>}`. `action`, `acres` and
`plot_id` are **rejected with 422**; both are derived server-side from the issued
task and the authoritative `plots` record. M3 must read `task_id` from
`GET /api/todos/{plot_id}` and send that.

This is **QA007-C09**, owner M3, and is the most urgent message on the
coordination register. The old body shape is the exploit: accepting
client-supplied `acres` is exactly how a 1-acre plot was credited 1,998 acres and
92,307.6 kg CO2e. **It will not be restored for backward compatibility.** Safe
interim behaviour until M3 updates: the endpoint fails closed with a 422 naming
the retired fields, and no impact is credited.

### 15.6 External dependencies vs backend defects

Remaining blockers B-1 (risk formula), B-3 (no `explore_crop` / `triage` in
`nova_ai` at `ab0f6cb`), B-4 (`rescue_plans.json` is `needs_expert_review` with
`meta.assumed_keys` proposed), G-4/G-5/G-6 (M1 provenance, demo cache, dotenv
isolation) and G-13/G-14 (M4 docs) are **external dependencies, not
backend-owned defects**. Each fails closed today and none blocks unrelated Day 3
backend development.

**Checkpoint verdict: READY.** No staging, commit, push, merge or deployment was
performed; none is authorized yet.
