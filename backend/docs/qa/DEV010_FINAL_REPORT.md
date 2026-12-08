# DEV-010: Final AI integration, backend completion and deployment preparation

**Date:** 2026-12-08. **Owner:** Member 2 (backend). **Latest:** section J (DEV-011
checkpoint) supersedes sections H and I where they differ.

## A. Executive summary

**Verdict: PARTIAL.** The authorised backend work is implemented and tested.
The product is not ready end to end, and nothing is committed, deployed or sent.

**Completed**

* `POST /api/crop-explorer`.
* AI triage on damage reports, shown on the officer dashboard.
* Seed alignment verified (`+94700000002` is KAL-AGA); no data correction needed.
* Signed two-way SMS webhook, Test #3 operator commands and procedure.
* Fixes: shared rate-limit bucket behind a proxy; stale `GEMINI_MODEL` default;
  dependency set that installed an empty `google-adk`; vulnerable upload parser.
* Root `Dockerfile` and `.dockerignore`.

**Blockers**

| # | Blocker | Owner |
|---|---|---|
| 1 | Frontend does not match the backend API (section I, M3); officer claim fails with 422 | M3 |
| 2 | No approved risk formula: risk %, ETA, risk alerts, automatic dispatch | M4 / team |
| 3 | Rescue plans still `needs_expert_review`, so not published | M4 |
| 4 | Real SMS to Sri Lanka needs a registered Sender ID per Twilio's guidance; two-way not supported | team |
| 5 | Docker and `gcloud` not installed: image never built, nothing deployed | M2 + approval |
| 6 | Offline weather fallback files are older than the 6-hour safety window | M4 |

**Core feature readiness:** see section E. The official Core-16 list is not in the
repository; the matrix uses the 18 items in the DEV-010 brief.

## B. Git status

| Item | Value |
|---|---|
| Start | `feature/fullstack-app` at `b4b9ee6`, clean, 52 commits behind `dev` |
| `origin/dev` | `3cb3a77` (rechecked after the work; unchanged) |
| M1 | `7f8c186` is an ancestor of `dev` (merged by PR #6); frontend merged by PR #5 |
| Working branch | `feature/fullstack-app`, fast-forwarded to `3cb3a77` |
| Remote branch | `origin/feature/fullstack-app` still `b4b9ee6` |
| Commit / push | **None.** All DEV-010 changes are uncommitted |

**New:** `Dockerfile`, `.dockerignore`, `backend/triage_service.py`,
`backend/routes/sms_inbound.py`, `backend/tests/test_dev010_integration.py`,
`backend/docs/qa/DEV010_FINAL_REPORT.md`, `backend/docs/qa/DEV010_TEST3_PROCEDURE.md`.

**Modified (all in `backend/`):** `ai_adapter.py`, `config.py`, `dashboard.py`,
`datasets.py`, `db.py`, `main.py`, `manage.py`, `sms.py`, `requirements.txt`, `WORKSPACE.md`,
`routes/{ai_features,auth,features}.py`, `docs/DEPLOYMENT.md`,
`tests/{_helpers,test_damage_report_dev007}.py`.

Nothing outside `backend/`, `Dockerfile` and `.dockerignore` was changed.

## C. Implementation

### WP-A: Crop Explorer

* **Problem:** M1's `explore_crop` had no backend route.
* **Solution:** `POST /api/crop-explorer` (farmer only), body `{crop_name, lang}`;
  `query` accepted as an alias, conflicting values rejected; `ds_id` from the
  account. Runs off the event loop through the bounded AI adapter.
* **Errors:** bad input `422 VALIDATION_ERROR`; AI failure or invalid output `503`.
* **Response:** `crop, verified, guide, sources, is_fallback, crop_name,
  verification_basis, advisory, lang, ds_id, ai_mode`. A fallback is never
  `verified`; `sources` are M1's strings, unchanged.
* **Code:** `routes/ai_features.py`, `ai_adapter.explore_crop`.
* **Judgement call:** hidden alias `POST /api/crop-explore`, the path the current
  frontend calls. Remove it if the team prefers a strict contract.
* **Limits:** cache mode answers only recorded inputs. Live mode not executed.

### WP-B: AI relief triage

* **Problem:** reports had no urgency assessment.
* **Solution:** the report is committed as `pending`, the connection closed, then
  `nova_ai.triage` runs. Valid result: `completed`. Failure, cache miss or invalid
  output: `unavailable`, urgency and score **null**. The report is never lost.
* **Database:** migration `016` adds nullable `triage_urgency, triage_reason,
  triage_priority_score, triaged_at`.
* **API:** reports gain `urgency, reason, priority_score`; `relief_queue` fills
  `triage_priority, triage_reason, priority_score`, ordered HIGH, unassessed,
  MEDIUM, LOW.
* **Behaviour change:** `assessment_status` was `not_requested`, now
  `unavailable` when AI cannot assess. Two assertions in
  `test_damage_report_dev007.py` were updated for this; none were removed.
* **Code:** `triage_service.py`, `routes/features.py`, `dashboard.py`.
* **Limits:** `completed` in cache mode only for M1's recorded demo inputs, used
  verbatim. A report left `pending` by a crash is not retried.

### WP-C: Seed alignment

`manage.DEMO_FARMERS` and `data/sample_farmers.json` already place
`+94700000002` in KAL-AGA. `backend/nova.db` has no users and `nova_qa.db` was
already correct, so no record was changed. Added tests for mapping, idempotency
and DS isolation.

### WP-D: Integration audit fixes

| Sev | Defect | Fix |
|---|---|---|
| P1 | Pins resolved `google-adk` to an empty `0.0.1`, breaking live AI | `google-adk==2.16.0`, `fastapi==0.165.2`, `uvicorn==0.56.0` |
| P1 | Behind Cloud Run all users shared one auth rate-limit bucket | `TRUST_PROXY_HEADERS` (`routes/auth.py`) |
| P1 | Backend forced `gemini-2.5-flash` over M1's model | empty default (`config.py`) |
| P1 | `python-multipart 0.0.20` had published advisories | `0.0.34` |
| P2 | Dataset cache could serve a replaced file: two writes can share an mtime (pre-existing) | cache key is mtime and size (`datasets.py`) |
| P2 | No way to record consent, so Test #3 could not reach anyone | `enroll-test-recipient`, `preview-recipients`, `revoke-test-recipients` |
| P2 | Two-way replies not implemented | `POST /api/sms/inbound`, migration `017_sms_replies`, dashboard `sms_replies` |

SMS replies: signature required; farmer resolved from the stored account; replays
by `MessageSid` do nothing; no message body or phone stored. "1" credits **no**
impact (it names no task). "2" opens at most one damage report per 24 h. The
route is `503` until `SMS_INBOUND_URL` and `TWILIO_AUTH_TOKEN` are set.

### WP-F: Deployment preparation

See [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

### WP-G: Test #3

See [`DEV010_TEST3_PROCEDURE.md`](DEV010_TEST3_PROCEDURE.md).

## D. Test results

Environment: `AI_MODE=cache`, `SMS_DRY_RUN=1`, dotenv disabled, no provider
credentials, temporary databases. No paid AI call, no SMS.

| Run | Environment | Result |
|---|---|---|
| Baseline backend at `3cb3a77` | old pins | 466 passed, 0 failed, 0 skipped |
| Backend after changes | old pins | 533 passed (466 existing + 67 new), 0 failed, 0 skipped, 2 warnings (before the cache fix) |
| Backend, first final-pin run | final pins | 532 passed, **1 failed** (dataset cache flake, see below) |
| **Backend, after the cache fix** | final pins | **534 passed** (466 existing + 68 new), 0 failed, 0 skipped, 1 warning |
| AI suite (`ai/`) on the integrated tree | final pins | **214 passed**, 0 failed |
| Staged live-server smoke test | final pins | 20 of 20 checks passed |
| Test #3 rehearsal, dry run, live server | final pins | 2 recipients in KAL-BUL, spoofed `ds_id` ignored, repeat `429`, no token `401` |

**The failure:** `test_valid_rescue_plans_load_but_unreviewed_plans_are_not_publishable`
rewrites a dataset twice in quick succession and received the cached first version.
The test passed alone and in two earlier full runs. A new deterministic test
reproduced the cause (failed before the fix, passes after). The original test was
not changed.

```text
python -m pytest backend/tests -q -ra
python -m pytest ai -q -ra            # PYTHONPATH=<repo>/ai
```

Integration gates set: `NOVA_AI_TEST_PATH`, `NOVA_AI_TEST_DATA`,
`NOVA_M4_FALLBACK_DIR` (repository `ai/`, `data/`).

**Real versus mocked.** Of the 68 new tests, three call the real `nova_ai` package
against its recorded cache (explorer, triage, plant doctor and soil), and one
exercises the real-send code path with a **fake** Twilio client. Others mock the
AI. No test contacts Gemini or Twilio.

**Not executed:** Docker build, Cloud Run deployment, live Gemini, real SMS, real
inbound webhook, frontend-to-backend browser run, load test.

**Static and security:** `compileall` and `pyflakes` clean. Bandit: 0 high; 3
medium are SQL placeholder or internal table-name construction (false positives);
3 low. Secret pattern scan of the changes: only a fake test token. No `.env`,
database or officer-code file is tracked or pending. `pip-audit` on the final set:
findings only in `pip`, `setuptools` and `pytest`. The local `backend/.venv` was
**not** changed and still has the old versions.

## E. Core feature matrix

Backend status. "Frontend" notes come from a read-only code review.

| Feature | Status | Note |
|---|---|---|
| Auth / Officer Zone-Lock | IMPLEMENTED AND VERIFIED | frontend officer claim sends the wrong field |
| Weather, historical, risk %, ETA | PARTIAL | weather and history verified; risk % and ETA blocked |
| Human-readable risk alerts | BLOCKED | needs the risk formula |
| Multi-plot | IMPLEMENTED AND VERIFIED | frontend expects another response shape |
| Smart daily tasks | PARTIAL | only the two approved deferral actions |
| Environmental Impact Counter | IMPLEMENTED AND VERIFIED | frontend shows made-up defaults when empty |
| Beginner Mode and Soil Vision | IMPLEMENTED AND VERIFIED | cache mode; frontend shape mismatch |
| Universal Crop Explorer | IMPLEMENTED AND VERIFIED | cache mode |
| Rain-Safe Plant Doctor | IMPLEMENTED AND VERIFIED | cache mode; compressed uploads miss the cache |
| Rescue planning and damage reporting | PARTIAL | reporting verified; rescue plan unpublished |
| Officer dashboard | IMPLEMENTED AND VERIFIED | frontend field and path mismatches |
| AI Relief Triage | IMPLEMENTED AND VERIFIED | cache mode |
| Supply-demand and salvage | IMPLEMENTED AND VERIFIED | rules labelled proposed, not approved |
| Geo-targeted SMS | IMPLEMENTED — VERIFICATION PENDING | DS level only, no GN targeting; no real send |
| SMS cooldown and automatic scheduling | PARTIAL | cooldown verified; automatic dispatch disabled |
| Two-way SMS replies | IMPLEMENTED — VERIFICATION PENDING | signed simulation only |
| Flood simulation | IMPLEMENTED AND VERIFIED | frontend calls a different reset path |
| Offline fallbacks | PARTIAL | AI cache verified; weather fallback currently stale; PWA offline is OUTSIDE M2 SCOPE |

**Offline weather detail:** with the provider unreachable and no cache, today's
files are rejected and weather returns an error. A refreshed file is accepted (current
and daily only, no hourly data, so no spray window). The 6-hour limit is a
deliberate safety rule and was not relaxed.

## F. Security and responsible AI

* `ds_id` and identity come from the authenticated account, never the body.
* AI never sets spray decisions, costs, risk, impact or SMS recipients.
* No invented urgency, source or verification. Triage is decision support, not a
  relief allocation decision.
* AI and database errors are not echoed to clients.
* Real SMS still needs both gates, production officer, `DEMO_MODE=0`, provider
  credentials, and each recipient's verification and consent. `enroll-test-recipient`
  is the operator's attestation of consent.

**Residual risks**

* Public demo: officer codes are predictable and one per DS; see DEPLOYMENT §3.
* SQLite on Cloud Run is not durable; restarts reset data and SMS cooldown.
* M1's `nova_ai.config` loads `.env` at import; the image excludes `.env`.
* New si/ta advisory text has not had native-speaker review.
* No independent review or penetration test of DEV-010.

## G. Deployment status

**Not deployed. No URL exists.** Image defined but never built. The staged smoke
test used Windows Python on the same file set, so Linux build and startup are
unverified. A Linux dependency resolution check passed for the main packages (it
evaluates platform markers for the host, so it is approximate). Commands, cost
notes, rollback and checks are in DEPLOYMENT §4-5.

## H. Test #3 readiness

**Software: ready. Real delivery: NO-GO until confirmed** that Twilio (or another
gateway) can deliver to the three numbers: see
[Twilio Sri Lanka SMS guidelines](https://www.twilio.com/en-us/guidelines/lk/sms).
Fallback: demonstrate filtering and cooldown as a labelled dry run.

## I. Decision, actions and handover

| Gate | Decision |
|---|---|
| Merge backend after review | **GO** |
| End-to-end Core demo | **NO-GO** until the M3 items are fixed |
| Cloud deployment | **NOT READY**: tooling, project and approval needed |
| Real SMS (Test #3) | **NO-GO** until sender confirmed and approved |

**Approvals needed:** commit / push / PR; cloud deployment and its cost; real SMS
and `OFFICER_INVITES_ENABLED=1` for the local test; contract additions.

After pulling: `backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt`.

**Suggested commit message**

```text
feat(backend): complete DEV-010 AI integration and Cloud Run prep

Add crop explorer, damage report AI triage, signed SMS reply webhook and
SMS test-recipient commands. Upgrade the dependency set for google-adk and
add the Dockerfile.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

### Handover: M3 (frontend) — urgent

1. Officer claim: send `claim_code`, not `code`.
2. Crop explorer: `POST /api/crop-explorer` with `crop_name`; `sources` is a list of strings.
3. Todos: `GET /api/todos/{plot_id}` returns `tasks[].task_id`; `POST /api/todo-complete` takes `{task_id}` only.
4. Dashboard: `/api/officer/supply-demand` (different shape), `ds_markers` not `ds_risks`; there is no `planted_acres_by_crop`.
5. Reset: `POST /api/demo/reset`.
6. `POST /api/plots` returns the plot as `data`. Beginner mode uses `top_crops`; costs are `cost_plan.*_rs` with `labor_rs`.
7. **Safety:** null risk must not show green; null triage must show "unassessed", not MEDIUM; remove default impact numbers; no default GN name; upload the SOS photo; do not present static steps as an approved rescue plan.
8. Demo login: `+94700000001` / `NovaDemo#2026`. Set `VITE_API_BASE` to the API URL.

### Handover: M1 (AI)

1. Declare `cache/` as package data in `pyproject.toml`.
2. Live-mode `explore_crop` raises `ValueError` for upstream failures; use a distinct error.
3. `config.py` should honour `NOVA_SKIP_DOTENV`.
4. ADK requires FastAPI 0.133 or newer.
5. Give the demo presenter the exact recorded triage inputs.

### Handover: M4 (data, contract, pitch)

1. Within 6 hours before the demo, run `python data/scripts/fetch_fallback_weather.py`
   (it deletes the old files first, so check it succeeded), then redeploy.
2. `docs/api_contract.md`: add crop explorer, triage fields, queue order,
   `sms_replies`, `/api/sms/inbound`; correct todo-complete and "planned" routes.
3. `.env.example`: add `SMS_INBOUND_URL`, `TRUST_PROXY_HEADERS` and the eight
   variables listed in DEV-009 coordination QA009-C14.
4. Pitch deck: "Reply 1 logs impact" is not true.
5. Risk formula, rescue plan expert review.

## J. DEV-011: integration checkpoint (2026-12-08, from 13:29)

**Verdict: backend checkpoint READY to commit after ratification (J.2). Full
application demo NOT READY** (frontend, J.4). Nothing staged, committed, pushed,
deployed or sent. No dependency installed; `backend/.venv` unchanged.

State: `feature/fullstack-app` at `3cb3a77`, equal to `origin/dev`; remote feature
branch `b4b9ee6`; all changes uncommitted; no staged files.

### J.1 Changed files by ownership

| Owner | Files |
|---|---|
| M2: application | `backend/{ai_adapter,config,dashboard,datasets,db,main,manage,sms,triage_service}.py`, `backend/routes/{ai_features,auth,features,sms_inbound}.py`, `backend/requirements.txt` |
| M2: tests | `backend/tests/{_helpers,test_damage_report_dev007,test_dev010_integration}.py` |
| M2: documents | `backend/WORKSPACE.md`, `backend/docs/DEPLOYMENT.md`, `backend/docs/qa/{DEV010_FINAL_REPORT,DEV010_TEST3_PROCEDURE}.md` |
| Root, authorised for M2 | `Dockerfile`, `.dockerignore` |
| M1, M3, M4 (`ai/`, `frontend/`, `data/`, `docs/`) | none |

**Changed in DEV-011:** `routes/auth.py` (spoofed header line), `Dockerfile`
(`TRUST_PROXY_HEADERS` default `0`), one new test, and these documents.

### J.2 Scope review

| Item | Basis | Status |
|---|---|---|
| Crop explorer route, `query` alias, triage, migration 016 | DEV-010 WP-A, WP-B | Approved by brief |
| `Dockerfile`, `.dockerignore` | DEV-010 WP-F | Approved by brief |
| Two triage assertions `not_requested` to `unavailable` | follows WP-B's explicit unavailable state; no assertion removed | Approved behaviour; tell M3/M4 about the value |
| Dataset cache and `GEMINI_MODEL` defect fixes | confirmed backend defects | Within brief |
| Dependency changes (below) | not requested; includes a Starlette major version | **Ratify** |
| `python-multipart` upgrade | security fix | **Ratify (recommended)** |
| `TRUST_PROXY_HEADERS` | not requested | **Ratify** |
| `POST /api/sms/inbound`, migration 017, dashboard `sms_replies` | Core item and WP-G, but a new contract route | **Ratify** |
| `POST /api/crop-explore` alias | accommodates the current frontend | **Ratify**; recommend removing once M3 uses `/api/crop-explorer` |
| `enroll-test-recipient`, `preview-recipients`, `revoke-test-recipients` | Test #3 support; the CLI records consent on the operator's word | **Ratify** |

**Dependencies**

| Package | Old | New | Reason |
|---|---|---|---|
| `fastapi` | 0.115.6 | 0.165.2 | ADK needs `>=0.133` |
| `starlette` (transitive) | 0.41.3 | 1.10.0 | ADK needs `>=1.3.1`; old version had 7 advisories |
| `uvicorn[standard]` | 0.32.1 | 0.56.0 | ADK needs `>=0.34` |
| `python-multipart` | 0.0.20 | 0.0.34 | 6 advisories |
| `google-adk` | not pinned, not installed | 2.16.0 | M1 live mode needs it |
| `google-genai` 3.7.0, `pydantic` 2.14.4 | same | same | satisfy ADK |

Advisories relevant to this API: `python-multipart` denial of service in multipart
and urlencoded parsing (CVE-2026-40347, -42561, -53539, -53540) and a `;`
separator difference (CVE-2026-53538); CVE-2026-24486 needs options this backend
does not use. Starlette: form limits ignored for urlencoded bodies
(CVE-2026-54283) and large-file multipart blocking (CVE-2025-54121). The other
Starlette advisories concern URL reconstruction, `StaticFiles`, `FileResponse`
and `HTTPEndpoint`.

Upload evidence: `uploads.py` is unchanged. The existing multipart tests (damage
photo, plant doctor, crop plan, unsafe files) pass on the new versions. No test
reproduces the advisories themselves.

Reverse proxy: DEV-011 found that a client-sent first `X-Forwarded-For` header
line was used as the rate-limit key. A new test failed before the fix and passes
after. The image no longer trusts the header by default. Cloud Run's appending
behaviour is still unverified (DEPLOYMENT section 5).

**Environment setup (user runs; not needed for today's local demo)**

```powershell
# interpreter: <repo>\backend\.venv\Scripts\python.exe  (Python 3.11.9)
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m pip check
```

The existing venv (old versions) starts the server and passes the 20 smoke checks
with today's code, so upgrade **after** the gate. Until then the old upload parser
is acceptable for local use only. Do not expose it publicly.

### J.3 Safety verification

Focused run, final versions: **330 passed**, 0 failed (DEV-010, DEV-008 closure,
alerts, security, plots and tasks, stabilisation, AI routes, auth, selected
DEV-009). Smoke 20/20 on both version sets. The last full run was 534 passed,
before the header fix and its one test.

| Invariant | Result | Evidence |
|---|---|---|
| Explorer calls M1's function | PASS | `test_real_explorer_verified_cached_and_cache_miss` |
| Report kept when triage fails; no invented urgency | PASS | `test_report_survives_triage_failure`/`_timeout`; replay: `urgency` null |
| Impact inflation blocked | PASS | `test_qa007_impact_exploit_is_closed`; replay: client `acres` rejected `422`, second completion not credited |
| Rain Guard | PASS | `test_no_user_visible_field_can_authorise_spraying_against_the_guard` and related |
| Unknown risk never zero or green (backend) | PASS | replay: `risk_pct` null, 12 divisions `unknown`. **The frontend breaks this (J.4)** |
| Farmer 2 in KAL-AGA | PASS | replay login |
| Cross-DS access and recipient leakage | PASS | `test_real_send_path_reaches_only_the_officers_division` (fake provider); replay: other farmer's plot `404` |
| Real SMS off by default | PASS | `test_clearing_dry_run_alone_does_not_authorise_real_sms`; health `sms_dry_run: true` |
| Inbound reply cannot credit impact | PASS | `test_reply_one_is_correlated_once_and_credits_nothing` |
| Unsupported provider function | PASS with a data caveat | webhook `503` unless configured; verified only by signed test requests, **not** Sri Lankan inbound messaging. M4 scenario texts still ask for replies (C4) |

### J.4 Frontend correction matrix (for M3)

Each row was checked by replaying the frontend's request against the backend, or
by reading the named lines at `3cb3a77`. The frontend itself was **not run**
(`node_modules` absent). Do not change the backend to fit these.

| P | File:line (`frontend/src/`) | Frontend now | Backend contract | Correction | Expected | Verify |
|---|---|---|---|---|---|---|
| P0 | `pages/OfficerClaim.jsx:28` | sends `code` | `claim_code` (`422` otherwise) | rename the key | claim succeeds | claim `AGRI-KAL-AGA-2026` on a fresh DB |
| P0 | `pages/farmer/FarmerHome.jsx:58` | `/api/todos/1` | plot must be the farmer's (`404`), which fails the whole page | load plots first, use a `plot_id`; handle no plots | every farmer sees home | log in as `+94700000002` |
| P0 | `components/AlertBanner.jsx:31-32,45-48` | null risk becomes green "low"; pads three stock actions | `risk_pct`, `risk_level` null, `risk_status` | neutral "risk not assessed"; no invented steps | no green when unknown | open farmer home |
| P0 | `components/WeatherCard.jsx:10,30-37` | null shows `0%` green bar | same | show "not available" | no 0% | same |
| P0 | `components/ImpactCounter.jsx:29-35` | invents 4000 L, Rs. 4500 | `GET /api/impact/me` `total_impact.{water_saved_l, fertilizer_saved_kg, cost_saved_lkr, energy_saved_kwh, emissions_avoided_kg_co2e}` | fetch it; zeros or "none yet" | new farmer sees zero | fresh farmer |
| P0 | `pages/farmer/SOS.jsx:253` | slip shows `triage_priority \|\| 'HIGH'` | `urgency` (may be null), `assessment_status` | "awaiting officer review" when null | no invented HIGH | submit free text |
| P0 | `pages/farmer/SOS.jsx:47-49,73` | invents coordinates and GN "Delmella" | optional `lat`, `lon`, `gn_name` | send nothing when unknown | no false location | submit without GPS |
| P0 | `components/TriageList.jsx:3,12-14,22` | null shows `MEDIUM`, sorted last | `triage_priority` null; queue already ordered HIGH, unassessed, MEDIUM, LOW | keep server order; label "Unassessed"; handle null `farmer_name`, `gn_name` | unassessed visible | dashboard after a free-text report |
| P1 | `FarmerHome.jsx:62-63,79-82`, `Plots.jsx:34,62-66`, `components/TodoList.jsx:11-55` | `todos[{id,title_key}]`; posts `{action,acres,plot_id}` (`422`) | `tasks[{task_id,title,completed,acres}]` (`?lang=`); post `{task_id}`; response `impact` is **that task only** | map names; refetch `/api/impact/me` after completion | Done works once | complete a task, reload |
| P1 | `pages/officer/OfficerDashboard.jsx:103` | `dash.ds_risks` (empty map) | `ds_markers[]`; simulation in `ds_markers[].simulated_risk` | use it; label simulated as SIMULATION; add an "unknown" legend | 12 grey markers; red only as simulation | simulate flood |
| P1 | `OfficerDashboard.jsx:43,86` | `planted_acres_by_crop` shows `0.0` | no such field | remove the tile | no false zero | dashboard |
| P1 | `OfficerDashboard.jsx:25`, `components/SupplyDemandPanel.jsx:7-9` | `/api/supply-demand` (`404`), `districts/matrix/salvage_alerts` | `/api/officer/supply-demand`: `entries[]`, `salvage.transfers[{crop_id,from_ds_id,to_ds_id,qty_kg}]` | rebuild panel; show "proposed" | panel visible | dashboard |
| P1 | `components/SimulateFloodButton.jsx:33` | `/api/demo/reset-flood` (`404`) | `/api/demo/reset` | change path | reset works | simulate then reset |
| P1 | `pages/farmer/SOS.jsx:68-78` | JSON with `photo_preview`; photo never sent | multipart with `photo` | send `form` | `has_photo: true` | submit with a photo |
| P1 | `pages/farmer/CropExplorer.jsx:24-26,124-135` | alias path; `sources[{title,url}]` (blank links) | `/api/crop-explorer` `{crop_name,lang}`; `sources` are strings; `is_fallback`, `advisory` | render text; show advisory | sources readable | search paddy and an unknown crop |
| P1 | `pages/farmer/Plots.jsx:47-50` | reads `res.plot` | plot is `data` | use `res` | new plot appears | add a plot |
| P1 | `pages/farmer/BeginnerMode.jsx:207,240` | `recommendations`, `labour_rs` | `top_crops[{crop_id,suitability_pct}]`, `cost_plan.labor_rs` | rename; show fallback state | crops and labour shown | upload a soil photo |
| P1 | `pages/Login.jsx:41-45,194` | demo-fill accounts do not exist; farmer field numeric | `+94700000001` / `NovaDemo#2026` | update demo values; text keyboard | demo login works | click demo fill |
| P2 | `components/BroadcastPanel.jsx:16-19,33` | dry run reads "sent 0"; segment limits 96/159 | `dry_run`, `recipient_count`; GSM-7 160/153, Unicode 70/67 | say "dry run, N recipients, nothing sent" | honest status | send an alert |
| P2 | `pages/farmer/PlantDoctor.jsx:183-190` | hides fallback and advisory | `is_fallback`, `advisory` | show both | "unknown" is explained | upload any photo |
| P2 | `pages/FarmerRegister.jsx` | no form | `POST /api/auth/farmer-register` `{phone,password,ds_id,name}` | add form or hide link | no dead end | open register |

Cache note: `utils/image.js` re-encodes every upload, so in cache mode the UI's
plant and soil results are always the labelled fallback. That is not a backend
fault; the recorded results are reachable only with the original files (J.5).

### J.5 Local run (Windows PowerShell)

Backend commands were executed today. **Frontend commands were not executed.**

Terminal 1, repository root:

```powershell
$env:NOVA_SKIP_DOTENV = "1"; $env:PYTHON_DOTENV_DISABLED = "1"
$env:DB_PATH = "$env:TEMP\nova-demo.db"
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$env:JWT_SECRET = [Convert]::ToBase64String($b)
$env:DEMO_MODE = "1"; $env:AI_MODE = "cache"
$env:SMS_DRY_RUN = "1"; $env:SMS_REAL_SEND_APPROVED = "0"
$env:CORS_ORIGINS = "http://localhost:5173"
backend\.venv\Scripts\python.exe -m backend.manage seed-demo      # also creates the database
backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Terminal 2:

```powershell
cd frontend
npm ci                      # first time only; downloads packages
$env:VITE_USE_MOCK = "0"
$env:VITE_API_BASE = ""     # Vite proxies /api to http://localhost:8000
npm run dev                 # http://localhost:5173  (never "npm run dev:mock")
```

Terminal 3, creates the officer (the UI claim fails until M3's fix):

```powershell
Invoke-RestMethod http://localhost:8000/api/auth/officer-claim -Method Post -ContentType "application/json" -Body '{"claim_code":"AGRI-KAL-BUL-2026","phone":"+94770000011","password":"OfficerPass#2026"}'
```

A second claim answers `DS_ALREADY_CLAIMED`: just log in. Restarting terminal 1
signs everyone out (new secret).

Logins: farmer `+94700000001` / `NovaDemo#2026` (**use only this farmer** until
the home page is fixed); officer `+94770000011` / `OfficerPass#2026`.

Recorded plant-doctor result (original file), in PowerShell:

```powershell
$t = (Invoke-RestMethod http://localhost:8000/api/auth/login -Method Post -ContentType "application/json" -Body '{"phone":"+94700000001","password":"NovaDemo#2026"}').data.token
curl.exe -s -X POST http://localhost:8000/api/plant-doctor -H "Authorization: Bearer $t" -F "image=@data/test_images/leaf_01.jpg;type=image/jpeg" -F "crop=paddy" -F "lang=si"
```

**Acceptance checklist** ("now" is the expectation before M3's fixes)

| # | Step | Pass when | Now |
|---|---|---|---|
| 1 | Farmer login | home opens | works for `+94700000001` |
| 2 | Weather and risk | readings shown, risk "not assessed" | fails: green 0% |
| 3 | Complete a task | counted once, impact updates | fails |
| 4 | Add a plot | appears without reload | fails (it is saved) |
| 5 | Crop explorer "paddy" | guide, verified badge, readable sources | sources blank |
| 6 | Crop explorer unknown crop | clearly no information | check the wording |
| 7 | SOS report | saved, "awaiting review" | saved, shows HIGH |
| 8 | Officer login and dashboard | only KAL-BUL reports | login works |
| 9 | Triage list | unassessed labelled | shows MEDIUM |
| 10 | Send alert, twice | dry run, then cooldown | works, says "0" |
| 11 | Simulate and reset | labelled simulation, then cleared | neither visible; reset fails |

### J.6 Core gate, Docker and Test #3

**Core gate:** backend status as in section E. The full application is **NOT
READY** until the P0 rows are fixed, because the UI shows invented risk, impact,
urgency and location. If they are not fixed in time, demonstrate those functions
through `http://localhost:8000/docs` and say so.

**Docker / Cloud Run: not built, not deployed.** Missing: Docker, Google Cloud
SDK, a project with billing, deploy roles, the JWT secret, the frontend origin,
and approval. Review by reading and by staged run: runtime dependencies pinned;
AI cache (110 files) and datasets included; `.env`, databases and officer codes
excluded; `$PORT` honoured; non-root; seeding only with `DEMO_MODE=1`. Unverified:
the Linux build and the `.dockerignore` behaviour. Hygiene (not blocking): the
image also installs the test tools listed in `requirements.txt`.

**Test #3: software ready, real delivery NO-GO** until an approved Sender ID or
carrier path is confirmed. Without it, run steps 2-4 of the procedure as a dry run
(rehearsed in DEV-010: 2 recipients, spoofed `ds_id` ignored, `429`, `401`) and
say that nothing was delivered. All safeguards are unchanged.

### J.7 Coordination required

| ID | Owner / P | Evidence | Action and contract | Accepted when | Blocks | Safe interim |
|---|---|---|---|---|---|---|
| C1 | M3 / P0 | J.4 P0 rows | stop showing invented values; read the existing contract | checklist 2, 7, 9 pass | Core gate | show via `/docs` |
| C2 | M3 / P0 | J.4 claim, home, tasks | `claim_code`, own `plot_id`, `task_id` | checklist 1, 3 pass for two farmers | Core gate | one farmer; claim by script |
| C3 | M3 / P1 | J.4 P1 rows | align paths and keys | checklist 4, 5, 11 pass | dashboard demo | omit those panels |
| C4 | M4 / P1 | `data/flood_scenario.json` 8 of 8 alerts, `data/rescue_plans.json` templates ask for reply 1/2 | reword to an app or phone action | no outbound text requests an SMS reply | Test #3 wording | send only the `TEST ONLY` text |
| C5 | M4 / P1 | `data/fallback/` fetched 2026-12-06 | refresh within 6 h of a demo | offline weather returns `source: fallback` | offline demo | stay online |
| C6 | Team / P1 | `risk_status: formula_pending_approval` | approve a formula | documented formula and examples | risk %, ETA, auto alerts | show "not assessed" |
| C7 | M4 / P2 | `review_status: needs_expert_review` | expert review | status `approved` | rescue plan | no plan published |
| C8 | Team / P0 for 21:00 | Twilio Sri Lanka guidelines | confirm Sender ID or carrier | one consented message arrives | real Test #3 | dry run |
| C9 | M4 / P2 | `docs/api_contract.md` outdated | add DEV-010 routes and fields | matches J.4 contracts | integration clarity | J.4 is the reference |
| C10 | M1 / P2 | section I | package data, live-mode error type, dotenv | non-editable install keeps cache | live mode | image copies the folder |
| C11 | M2 owner / P0 | J.2 | ratify or reject each item | written decision | commit | stay uncommitted |

**Messages ready to send**

> **M3:** The app shows invented values when the backend says "unknown": green 0%
> risk, sample impact numbers, HIGH on the SOS slip, MEDIUM for unassessed
> reports, and a made-up location. Officer claim fails (send `claim_code`) and the
> home page fails for any farmer but the first (`/api/todos/1`). Please fix these
> first. Exact files and lines: section J.4 of
> `backend/docs/qa/DEV010_FINAL_REPORT.md`.

> **M4:** (1) The flood scenario and rescue SMS templates ask farmers to reply 1
> or 2. Twilio does not support replies in Sri Lanka, so a damage reply would be
> lost. Please reword. (2) Refresh weather fallback files within 6 hours of the
> demo. (3) The contract document needs the DEV-010 additions.

> **M1:** Please add `nova_ai/cache` as package data, raise a distinct error for
> live-mode upstream failures, and honour `NOVA_SKIP_DOTENV`.

> **Team:** Before 21:00, does our SMS account have a Sender ID approved for Sri
> Lanka? If not, Test #3 runs as a labelled dry run.

### J.8 Proposed commit

File set: every path in J.1 except any item rejected in J.2.

```text
feat(backend): complete DEV-010 AI integration and Cloud Run prep

Add crop explorer, damage report AI triage, signed SMS reply webhook and
SMS test-recipient commands. Upgrade dependencies for google-adk and the
upload parser, harden the forwarded-header rate-limit key, add the
Dockerfile.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```
