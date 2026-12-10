# DEV-009 — Backend Completion and Delivery

**Owner:** Member 2 — Backend (`feature/fullstack-app`)
**Date:** 2026-12-07 · **Baseline:** `475cf91` (DEV-008 checkpoint, 372 passed)
**Teammate revisions inspected (read-only, `git fetch` + `git archive`):**
M1 `feature/ai-agents` `f7129f1` · M3 `feature/frontend` `81bcc52` ·
M4 `feature/data-qa-pitch` `65f3042` — all unchanged from the given snapshot.

> This is a **developer-tested** record written by the implementer. It is not
> independent verification. Passing tests do not prove the absence of defects.

---

## A. Verdict

**All independently achievable, authorised backend work is complete and
developer-accepted.** Every remaining gap is an external dependency or an
unapproved business decision, recorded in section P with a ready-to-send message.
The application as a whole is **not** complete: M1 functions, M3 integration
and several approvals are outstanding.

## B. Work-package matrix

| WP | Scope | Result |
|---|---|---|
| WP-01 | Requirements, state, teammate revisions | **Done.** Core 16 list still absent from the repository; M1 `ab0f6cb..f7129f1` changed only `ai/tests/run_smoke.py` |
| WP-02 | Risk / ETA engine | **Done to the approval boundary.** `risk.py`: strict validation, approved bands, provenance, freshness, 12-DS aggregation, guarded `explain_risk` inputs. Formula **not** implemented (B-1) |
| WP-03 | Supply-demand + salvage | **Done, rules labelled proposed.** `crop_balance.py` + `GET /api/officer/supply-demand` |
| WP-04 | Dashboard + relief | **Done** except triage (B-3) and `crop_balance` key (QA009-C13). `dashboard.py`, `GET /api/damage-report/{id}` |
| WP-05A | Automatic alerts | **Evaluation done; dispatch disabled by construction** (B-1 + wording + attribution unapproved). `auto_alerts.py` |
| WP-05B | GN filtering | **Blocked** — only `gn_samples` names exist; no authoritative GN ids or farmer assignment. DS-only boundary kept |
| WP-05C | Two-way SMS | **Blocked** (QA007-C11) — not built; see I-6 |
| WP-05D | Production identity | **Unchanged by design** (QA007-C05) |
| WP-06 | Flood simulation | **Done.** `flood_simulation.py`, migration 015, `POST /api/demo/simulate-flood`, `POST /api/demo/reset` |
| WP-07 | AI + rescue plans | **AI: nothing new to integrate** (no new M1 callables). **Rescue: internal validation/matching/localisation only** (B-4) |
| WP-08 | Remaining DB/API | **Done.** `GET /api/weather/{ds_id}/spray-window`, damage-report retrieval, migration 015 |
| WP-09 | Quality, security, verification | **Done.** 466/0/0, 51/51 HTTP, 10/10 mutations killed, `DEPLOYMENT.md` |
| WP-10 | Delivery | This document |

## C. Mandatory feature coverage

The authoritative Core 16 list is still not in the repository, so DEV-008's 14
capability groups are reused to keep scores comparable. Equal weights, PASS = 1,
PARTIAL = 0.5, BLOCKED = 0.

| # | Capability | DEV-008 | DEV-009 | Change |
|---:|---|---|---|---|
| 1 | Zone-locked auth, registration, login | PASS | PASS | — |
| 2 | Live/history weather, risk/ETA | PARTIAL | PARTIAL | risk boundary + spray-window route; formula still B-1 |
| 3 | 48-hour spray window | PASS | PASS | dedicated route |
| 4 | Rain-safe Plant Doctor | PASS | PASS | — |
| 5 | Soil photo / crop plan | PARTIAL | PARTIAL | M1 cache absent |
| 6 | Universal Crop Explorer | BLOCKED | BLOCKED | no M1 callable at `f7129f1` |
| 7 | Multi-plot | PASS | PASS | — |
| 8 | Smart To-Do | PARTIAL | PARTIAL | two approved actions only |
| 9 | Impact Counter | PASS | PASS | dashboard `impact_totals` |
| 10 | SOS / damage | PARTIAL | PARTIAL | + retrieval, claim slip; triage and photo policy missing |
| 11 | 72-hour rescue | BLOCKED | BLOCKED | validated internally; not publishable |
| 12 | Officer dashboard / relief triage | PARTIAL | PARTIAL | dashboard complete; triage needs M1 |
| 13 | Geo SMS / automatic / reply | PARTIAL | PARTIAL | auto evaluation; dispatch and replies blocked |
| 14 | Crop balance / flood simulation | BLOCKED | **PARTIAL** | simulation complete; balance rules proposed |

**Score: 5 PASS + 7 PARTIAL + 2 BLOCKED = 8.5 / 14 = 60.7 %** (DEV-008: 57.1 %).
This is a coverage-acceptance score, not an implementation percentage.

## D. New functionality

* **Risk boundary** — single source of the five risk fields for weather and the
  dashboard; `pending` / `simulated` / `computed` statuses; `summarize()` keeps
  `unknown` separate from green; `explain_risk_inputs()` refuses anything but a
  fresh computed value.
* **Crop balance** — exact-fraction 10 % classification, explicit
  `undefined_zero_demand`, haversine distance labelled not-road, capacity-bounded
  globally-nearest salvage with deterministic tie-breaks, recomputation checked
  against M4's recorded values.
* **Rescue plans** — whole-file strict validation (hazards, crops, chronological
  timeline, three steps per language, templates rendered at worst case through
  the same SMS rules as `/api/alerts/send`), matching, localisation without
  language fallback, `publishable` flag.
* **Flood simulation** — strict scenario validation (refuses non-demo data and
  colours that contradict the approved bands), one active simulation enforced
  by a partial unique index, idempotent start, non-destructive reset, own-DS
  prefilled alert, rescue-plan existence check, dashboard overlay for demo
  officers only.
* **Dashboard** — `ds_markers` (12), `risk_summary`, `simulation`,
  `relief_queue` (+ `relief_queue_order`), `impact_totals`, `sms_stats`,
  plus `risk_level / hazard / eta_hours`. Every previously published key kept.
* **Damage report retrieval** with claim-slip fields; the officer claim code is
  excluded.
* **Spray-window route** — projection of the same re-anchored forecast; no
  history call.
* **Automatic-alert evaluation** — per-DS decision and reason; overlap-safe
  cycle; fails closed on input errors; never dispatches.
* **Shared dataset loader** — mtime-keyed cache, deep copies, fail-closed.

## E. Remaining backend-owned work

None that is independently achievable. Recorded, not done:
`catalog.py` process-lifetime cache (P2, DEV-008) and the dependency split in
`requirements.txt` (needs dependency-change approval, QA009-C15).

## F. API inventory — 19 `/api` operations + `/health`

| Method | Path | Auth | Status |
|---|---|---|---|
| GET | `/health` | public | locked |
| POST | `/api/auth/officer-claim` | public | locked |
| POST | `/api/auth/login` | public | locked |
| POST | `/api/auth/farmer-register` | public, DEMO_MODE | DEV-007 additive |
| GET | `/api/weather/{ds_id}` | public | locked (+ `forecast_coverage_hours`) |
| GET | `/api/weather/{ds_id}/spray-window` | public | **DEV-009**, Doc 00 §5 |
| POST | `/api/crop-plan` | farmer | locked |
| POST | `/api/plant-doctor` | farmer | locked (+ DEV-008 fields) |
| GET/POST | `/api/plots` | farmer | DEV-007 additive |
| GET | `/api/todos/{plot_id}` | farmer | DEV-007 additive |
| POST | `/api/todo-complete` | farmer | locked, **breaking in DEV-008** (QA007-C09) |
| GET | `/api/impact/me` | farmer | DEV-007 additive |
| POST | `/api/damage-report` | farmer | locked |
| GET | `/api/damage-report/{report_id}` | owner / same-DS officer | **DEV-009**, Doc 00 §5 |
| POST | `/api/alerts/send` | officer | locked |
| GET | `/api/officer/dashboard` | officer | locked (+ DEV-009 additive keys) |
| GET | `/api/officer/supply-demand` | officer | **DEV-009**, Doc 00 §5 |
| POST | `/api/demo/simulate-flood` | demo officer, DEMO_MODE | **DEV-009**, Doc 00 §5 |
| POST | `/api/demo/reset` | demo officer, DEMO_MODE | **DEV-009**, Doc 00 §5 |

Every new path is listed in Document 00 §5 as reproduced in M4's
`docs/api_contract.md`; the response shapes are backend proposals awaiting
contract sign-off (QA007-C09). Not built: `POST /api/crop-explorer`,
`GET /api/rescue-plan/{ds_id}`, `POST /api/sms/inbound`.

## G. Database

**Migration 015 `demo_simulations`** — `id, scenario_id, scenario_version,
started_by → users, started_at, status CHECK IN ('active','ended'), ended_by →
users, ended_at`; partial `UNIQUE(status) WHERE status='active'`. Additive,
idempotent, inside the existing per-migration transaction. Migrations 002–014
unchanged.

## H. Files

**New (11):** `datasets.py`, `risk.py`, `crop_balance.py`, `rescue_plans.py`,
`flood_simulation.py`, `dashboard.py`, `auto_alerts.py`, `routes/officer.py`,
`routes/demo.py`, `tests/test_dev009_backend_completion.py`, `docs/DEPLOYMENT.md`
(+ this record).

**Modified (8 tracked + docs):** `db.py` (migration 015) · `main.py` (two
routers) · `routes/features.py` (dashboard sections, `get_damage_report`) ·
`routes/weather.py` (`_payload_or_error`, `get_spray_window`) · `sms.py`
(`cooldown_until` extracted from `dispatch`) · `weather_service.py` (risk fields
from `risk.assess`) · `tests/_helpers.py` (reload order) · `WORKSPACE.md` ·
`docs/progress/DEV007_LOG.md`.

## I. Decisions and rationale

1. **No risk formula, but a real boundary.** Building validation, bands,
   freshness and aggregation now means an approved formula drops into
   `risk.assess()` with every consumer already distinguishing pending,
   simulated and computed. Inventing weights was the alternative and is
   prohibited.
2. **Unknown is its own bucket.** A map that renders pending as green would
   tell a farmer in a flood zone that they are safe.
3. **Proposed rules applied and labelled, not withheld.** Crop balance is
   non-safety-critical demo data; withholding it gains nothing, while labels
   make the approval status visible. Contrast rescue plans, which are emergency
   guidance and stay unpublished.
4. **Globally nearest-first allocation.** It is deterministic and
   order-independent (tested by shuffling). It differs from M4's own
   suggestions in source assignment while meeting the same totals — which is
   precisely why the ordering rule needs a decision (QA009-C13).
5. **Simulation never sends.** M4's scenario specifies manual per-DS sends, and
   routing them through `/api/alerts/send` reuses its jurisdiction, cooldown and
   dry-run logic instead of creating a second, less-tested send path.
6. **Two-way SMS not built.** No verified inbound provider (Twilio lists Sri
   Lanka two-way as unsupported), no correlation rule, and Reply 1 cannot credit
   impact without a task identity — doing so would reopen QA-007 P0-A. Real
   delivery reaches nobody, so no genuine reply can exist yet. Building
   persistence without a route or a correlation rule would be speculative.
7. **No in-process scheduler.** Cloud Run instances scale to zero and run in
   parallel; see `DEPLOYMENT.md` §6.
8. **Dashboard keys follow M4's fixture.** It reduces M3 rework; values are
   real or null. Renames of existing keys were deferred to integration.
9. **Damage-report access returns 404, not 403,** for every non-visible report,
   so ids cannot be probed across divisions.

## J. Tests

```
NOVA_SKIP_DOTENV=1 SMS_DRY_RUN=1 SMS_REAL_SEND_APPROVED=0 AI_MODE=cache DEMO_MODE=1
GEMINI_API_KEY="" GOOGLE_GENAI_USE_VERTEXAI=0 TWILIO_*=""
NOVA_AI_TEST_PATH=<pinned M1 f7129f1 ai/>  NOVA_AI_TEST_DATA=<pinned M4 65f3042 data/>
NOVA_M4_FALLBACK_DIR=<pinned M4 data/fallback>  JWT_SECRET=<random per run>
backend/.venv/Scripts/python.exe -m pytest backend/tests -q -ra --tb=short
```

| Run | Result |
|---|---|
| Focused existing tests after refactors (6 files) | 94 passed, 0 failed, 22.28 s |
| New suite `test_dev009_backend_completion.py` | 94 passed, 0 failed, 0 skipped, 8.77 s |
| **Consolidated full regression** | **466 passed, 0 failed, 0 skipped, 2 warnings, 148.24 s, exit 0** |

Both warnings are pre-existing third-party notices (Starlette's deprecated
`BlockingPortal` alias; PyJWT on a deliberately short key in a security test).
Progression: DEV-006 198 → DEV-007 283 → DEV-008 372 → **DEV-009 466**.

**Mutation check.** Ten safety-relevant mutations were applied one at a time;
the new suite failed for **all ten** (demo guard, salvage capacity, 10 %
boundary, cross-DS counts, cross-class report access, rescue SMS rules,
production overlay, simulated auto-trigger, bool risk value, scenario colour).
Each file was restored and byte-compared.

## K. HTTP verification

Live `uvicorn` on `127.0.0.1:8124`, temporary database, pinned M4 data
(read-only, file set verified identical afterwards), `seed-demo` → 24 farmers /
46 plots, six officers claimed through the real claim route. Real Open-Meteo
reached (served `cached`, age 10 s, 72 h coverage). **51 / 51 checks passed**,
including: all 12 markers unknown with zero green; supply-demand 22 entries with
0 recomputation mismatches; simulation risks 92/88/84/81 with no claim code or
phone in the body; the four prefilled alerts dry-run to exactly 2 recipients
each (8 total) with repeat 429; ANU-NUW and NUE-NUE zero dispatches; other-DS
officer 404 on a damage report; reset idempotent with SMS history and damage
reports preserved and cooldown still active. No server error logged. Server
stopped; temporary databases deleted.

## L. Security and safety evidence

* **No real SMS:** simulation has no dispatch call; a test with
  `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, Twilio credentials and a
  verified, consenting recipient still records zero provider attempts in
  DEMO_MODE. All delivery tests use the `_RecordingClient` fake.
* **No live AI:** `AI_MODE=cache`, empty keys; no new AI call site added.
* **Jurisdiction:** farmer-level data only for own DS and identity class; other
  divisions' counts null; damage report 404 across DS and class.
* **Credentials:** claim codes stripped from simulation and claim slip.
* **Fail closed:** every new dataset consumer returns 503 on a missing or invalid
  file; no default values substituted.
* **DEV-008 invariants:** unchanged code paths, and the 372 DEV-008 tests pass
  unchanged.

## M. Self-review findings and corrections

1. Rescue validator required `{eta_hours}` in every template — rejected M4's
   disease plan, which correctly has no ETA. **Corrected** to M4's own rule
   (renders with both keys, no unknown placeholder).
2. `flood_simulation.start()` derived `already_active` from `started_by`, wrong
   for one officer's concurrent requests. **Corrected** with an explicit flag.
3. Coordination ids `QA007-C12/C14` collided with the existing register.
   **Renumbered** to `QA009-C13/C14`.
4. Removed an uncalled helper (`assessment_age_cutoff`), a pointless re-export,
   and a private `_iso` import across modules.
5. Split two long validators for readability.

## N. External dependencies and blockers

B-1 risk formula · B-3 M1 explorer/triage · B-4 rescue review · B-5 task
catalogue · B-6 repeat policy · B-7 verification/consent · QA007-C11 inbound
provider · GN identifiers (new, folded into QA009-C16) · M1 cache, provenance,
dotenv isolation (QA007-C06) · fallback refresh (QA007-C08).

## O. Deferred integration backlog

| # | Item | Owner | Evidence |
|---|---|---|---|
| O-1 | Login/claim phone format | M3, M4 | contract §3.1 still says "9–15 digits"; backend requires `+947XXXXXXXX` since DEV-008 |
| O-2 | `todo-complete` body | M3, M4 | contract §3.6 and `flood_scenario.json` `farmer_actions` still use `{action, acres}` (QA007-C09) |
| O-3 | Dashboard keys | M3 | fixture `relief_queue.farmer_id`, `photo_path`, `triage_*` are null/omitted; `crop_balance` omitted; `claim_slip_data` moved to per-report route |
| O-4 | Mock values | M3, M4 | `data/mock/dashboard.json` shows risk 68 %/yellow; live API returns null pending |
| O-5 | M1 model default | M1 | backend `GEMINI_MODEL` default `gemini-2.5-flash` is pushed over M1's `gemini-3.5-flash` when unset |
| O-6 | AI cache | M1 | no `nova_ai/cache/` shipped; cache mode returns generic fallback |
| O-7 | AI provenance | M1 | no per-call source field (G-4) |
| O-8 | Fallback weather | M4 | no hourly arrays or units; > 6 h old (QA007-C08) |
| O-9 | Dataset schemas | M4 | supply-demand allocation order differs; rescue `assumed_keys`; scenario `backend_alignment` text outdated |
| O-10 | Contract docs | M4 | 10 additive routes, new dashboard keys, weather `forecast_coverage_hours`, plant-doctor additive fields; §5 lists 5 implemented routes as pending |
| O-11 | CORS / URLs | M3, M4 | exact Firebase origin needed (`DEPLOYMENT.md` §5) |
| O-12 | Demo step 4 | M4 | farmer To-Dos appear only when the live Rain Guard is active; simulation deliberately issues no task (QA009-C16) |
| O-13 | `.env.example` | M4 | 8 backend variables missing (QA009-C14) |

## P. TEAM COORDINATION REQUIRED

Existing items **QA007-C01 to C11 and QA008-C12 are unchanged** and not
re-sent; the DEV-008 register still applies. Most urgent remains **QA007-C09**.

| ID / owner / priority | Evidence · action · acceptance · blocking · interim · message |
|---|---|
| **QA009-C13** — M4 + Technical Lead, **P2** | `supply_demand.json` proposes the 10 % rule and "nearest surplus" matching; `data/mock/dashboard.json` defines `crop_balance` as damage by crop. Backend's capacity-bounded allocation meets the same totals as M4's suggestions with different source assignment. **Action:** approve the threshold, the allocation order, and which meaning `crop_balance` has. **Accept:** written rule; `matches_dataset_suggestions: true` or updated suggestions. **Blocks:** removing the `proposed_pending_approval` label; dashboard `crop_balance` key. **Interim:** route serves labelled proposals. **Message:** "GET /api/officer/supply-demand is live on your data: 22 entries recompute exactly, but 'nearest surplus' needs an allocation order — ours is globally nearest-first and moves the same totals from different sources than your transfer_suggestions. Please approve the 10 % threshold and an order, and tell us whether dashboard crop_balance means supply-demand or damage-by-crop." |
| **QA009-C14** — M4, **P2** | Root `.env.example` lacks `DB_PATH`, `NOVA_AI_PATH`, `NOVA_SKIP_DOTENV`, `OFFICER_INVITES_ENABLED`, `SMS_MAX_SEGMENTS`, `SMS_REAL_SEND_APPROVED`, `WEATHER_TIMEOUT_S`, `MAX_UPLOAD_BYTES`. **Action:** add them with safe defaults. **Accept:** every `config.py` variable listed. **Blocks:** nothing now; deployment clarity. **Interim:** backend defaults are fail-closed. **Message:** "Please add these 8 backend variables to the root .env.example — SMS_REAL_SEND_APPROVED=0 matters most, it is the second real-SMS gate." |
| **QA009-C15** — M4 (deploy) + Technical Lead, **P1 before deployment** | SQLite and all rate-limit/cache state are per instance; Cloud Run's filesystem is ephemeral; `requirements.txt` mixes test deps and pins unused `apscheduler`. **Action:** decide the demo topology (max 1 instance, min 1) and approve a runtime/test requirements split. **Accept:** documented deployment settings; split approved. **Blocks:** reliable deployed demo. **Interim:** `DEPLOYMENT.md`. **Message:** "Before deploying the backend: SQLite lives inside the instance, so please run it with max-instances=1 and min-instances=1 and seed at startup, or data diverges and disappears. Also OK to split test dependencies out of requirements.txt?" |
| **QA009-C16** — M4 + Technical Lead, **P2** | Demo step 4 assumes farmer To-Dos exist, but tasks are issued only when the live Rain Guard is active; simulated risk deliberately issues none (it would be invented impact). GN mapping: only sample names exist. **Action:** accept that step 4 depends on real forecast rain (or script it around an existing task), and say whether GN targeting is in scope with authoritative ids. **Accept:** demo script that does not need simulated impact; GN decision. **Blocks:** demo step 4 on a dry day; GN SMS. **Interim:** no simulated tasks; DS-only targeting. **Message:** "The flood simulation works end to end, but it will not create To-Do tasks — crediting impact from a simulated flood would be invented. Step 4 therefore needs real forecast rain or a pre-existing task. Separately, we only have gn_samples names; is GN-level SMS in scope?" |

**Immediate:** QA007-C09 (unchanged), QA009-C15 before any deployment.
**Can wait for integration:** QA009-C13, C14, C16.

## Q. Repository hygiene

AST scan of every backend module and test: **no unused imports** (scanner
validated against a planted probe). Fresh-interpreter import of each new module
first: **no import cycles**. Newly redundant code removed (M-4). DRY: cooldown
query now shared by dispatch and dashboard; risk fields single-sourced. No file
deleted; **no whole-file deletion candidates** beyond QA008-C12 (unchanged).

## R. Git status and ownership

Branch `feature/fullstack-app`, `HEAD` `475cf91` = `origin/feature/fullstack-app`;
nothing staged, committed or pushed. All changes under `backend/`. No edit to
`ai/`, `frontend/`, `data/`, shared `docs/`, or root configuration. No `.env`,
`*.db`, `uploads/` or `officer_codes.json` in the tree.

## S. Checkpoint readiness

Ready for a developer-tested feature-branch checkpoint once authorised:
8 modified tracked files and 12 new files, all under `backend/`.

## T. Full-project integration requirements

M3 binds to the corrected contract (`task_id`, canonical phone, dashboard keys);
M4 syncs `docs/api_contract.md` and the scenario metadata; M1 ships or declines
explorer/triage and provenance; then one end-to-end run of M4's demo timeline
through the real frontend.

## U. Release and deployment readiness

**Not release-ready. 0 of 5 release gates met:** persistent multi-instance
storage · approved verification/consent for real SMS · approved risk formula ·
signed-off contract · independent verification of DEV-008/DEV-009. A
single-instance **demo** deployment is feasible under `DEPLOYMENT.md`.

## V. Verification priorities for the integration phase

1. Re-run M4's demo timeline through the real frontend, not the API.
2. Confirm M3 sends `task_id` and canonical phones.
3. Attack the new routes: report-id probing, simulation by production identities,
   concurrent start/reset, malformed datasets.
4. Independently reproduce 466/0/0 and the 51 HTTP checks.
5. Re-check the dashboard under production identities in `DEMO_MODE=0`.

### Progress assessments (method stated for each)

| Measure | Value | Denominator and method |
|---|---|---|
| Independently achievable backend development | **100 % (31 / 31)** | Items in WP-02–WP-08 that need no external decision, as classified in B (9 risk, 8 crop balance, 7 dashboard/relief, 4 simulation, 3 API). Blocked items excluded and listed. The classification is the implementer's own. |
| Mandatory functional coverage | **60.7 % (8.5 / 14)** | Section C. Provisional groups; Core 16 unavailable. |
| Developer acceptance | **Given** | 466/0/0, 51/51 HTTP, 10/10 mutations. Not a percentage: it is a binary developer judgment. |
| Cross-layer integration readiness | **Not measured** | No M3 integration has run; 13 backlog items open (O-1–O-13). |
| Production release readiness | **0 / 5 gates** | Section U. |
