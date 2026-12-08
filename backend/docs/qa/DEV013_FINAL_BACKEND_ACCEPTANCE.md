# DEV-013 final backend acceptance (pre-commit gate)

**Date:** 2026-12-08, Sri Lanka time. **Author:** M2 (backend).
**State:** uncommitted work on `feature/fullstack-app`. Nothing staged, committed, pushed,
merged or deployed. No live AI call, no real SMS, no change to `ai/`, `frontend/`, `data/`,
`docs/` or any existing virtualenv.

This record supersedes the status in `DEV012_FINAL_ACCEPTANCE.md`. That file stays the
reference for the risk formulas (section 3) and the open clarifications R1-R7 (section 4).

## A. Verdict

| Scope | Verdict |
|---|---|
| **Backend** | **READY TO COMMIT** |
| **Full application** | **NOT READY**: no browser end-to-end path has run, and the frontend branch has blocking issues (section L) |

Passing tests do not prove the absence of defects or vulnerabilities.

Gate conditions:

| Condition | Result | Evidence |
|---|---|---|
| Achievable backend work done, no backend-owned blocker | Met | B, C |
| Backend and AI suites pass | Met | G |
| Tests against integrated teammate data | Met | G, H |
| HTTP checks pass | Met | G |
| Security gates intact | Met | I |
| Migrations safe | Met | E |
| Real and simulated behaviour kept distinct | Met | I |
| No secrets in the commit set; ownership respected | Met | O |
| Deployment configuration complete as far as possible | Met, **never built** | K |
| Limitations documented, commit set consistent, revisions identified | Met | H, M, N, section I |

## B. Completion status

All M2 work that can be finished without an external decision, tool or approval is finished.

| Level | Status |
|---|---|
| Development | Complete for the ratified scope. R1-R7 await the Technical Lead; each has a documented safe behaviour |
| Developer acceptance | Done (section G), on one Windows machine with injected weather and cached AI |
| Integrated application acceptance | **Not done** (needs a buildable UI) |
| Container acceptance | **Not done** (Docker and gcloud are not installed) |
| Provider delivery acceptance | **Not done** (no real SMS, no live AI; live weather was only spot-checked in DEV-012) |

## C. Corrections in DEV-013

| Defect (root cause) | Correction and reason | Regression evidence (`tests/test_dev013_hardening.py` unless stated) |
|---|---|---|
| Ids above the SQLite integer range gave **500** (no upper bound) | Bounded ids; `404`/`422` | `test_oversized_identifiers_...`; fuzz 38 probes, 0 failures (3 failed before) |
| No request-body limit: 12 MB JSON and 40 MB multipart were fully parsed | `body_limit.py`: checks declared and streamed size before parsing; `413 PAYLOAD_TOO_LARGE`, readable cross-origin | `test_declared_...`, `test_undeclared_...`, `test_upload_limit_...` |
| `/health` stalled **2721 ms**: an `async` to-do handler did SQLite writes on the event loop | Plain `def` handler (thread pool) | `test_handlers_that_write_...`; with the DB locked 3 s, 37 probes, max 8 ms |
| Plot limit could be passed by parallel requests (count, then insert) | One conditional `INSERT ... SELECT` | `test_plot_limit_...`; 20 parallel requests ended at exactly 50 |
| Twilio client had no timeout; a client construction error left the dispatch row open | 15 s timeout, no retries; row closes as `failed` | `test_sms_provider_client_...`, `test_provider_client_failure_...` |
| AI routes were unlimited (cost and capacity) | 30 requests per farmer per 5 minutes. Damage reports are never limited | `test_ai_requests_are_limited_...` |
| Rate-limit buckets grew without bound | Expired buckets pruned above 10 000 | `test_expired_rate_limit_buckets_...` |
| `CORS_ORIGINS=*` was accepted with credentials | Refused at startup | `test_wildcard_cors_...` |
| A weather provider that timed out was retried in full by every request (about 16.5 s each) | After a slow failure that service (forecast or archive) is not called for 30 s; quick failures are unaffected | `test_a_timing_out_provider_...`, `test_a_quick_failure_...` |
| Offline risk needed a ten-year baseline nothing could prepare in advance | `manage warm-weather` stores the 12 baselines; exit 1 if any is missing | `test_warm_weather_...` (2) |
| The automatic-alert task was cancelled but not awaited at shutdown | Awaited | covered by suite startup/shutdown only |
| Dashboard did not say that replies are simulated | `sms_stats.two_way_mode = "labelled_simulation"` | `test_dashboard_labels_...` |
| Image carried the test runner; no health check; `.dockerignore` missed officer-code variants | Fixed | static check and context emulation (K) |
| Stale docstrings; placeholder requirement `pytest-anyio==0.0.0` | Corrected / removed | suite |

## D. API inventory

Envelope `{status, data, error}` everywhere except the TwiML acknowledgement of the webhook.

| Route | Access |
|---|---|
| `GET /health` | public |
| `POST /api/auth/login`, `/farmer-register`, `/officer-claim` | public, rate limited; registration needs `DEMO_MODE=1` |
| `GET /api/weather/{ds_id}`, `/spray-window` | public |
| `GET, POST /api/plots` · `GET /api/todos/{plot_id}` · `POST /api/todo-complete` · `GET /api/impact/me` | farmer, own records |
| `POST /api/damage-report` | farmer |
| `GET /api/damage-report/{report_id}` (claim slip) | owner, or officer of the same DS; others `404` |
| `POST /api/plant-doctor`, `/api/crop-plan`, `/api/crop-explorer` (hidden alias `/api/crop-explore`) | farmer, rate limited |
| `GET /api/rescue-plan/{ds_id}` | signed in, own DS |
| `GET /api/officer/dashboard`, `/supply-demand` · `POST /api/alerts/send` | officer, own DS |
| `POST /api/demo/simulate-flood`, `/reset` | demo officer, `DEMO_MODE=1` |
| `POST /api/sms/inbound` | provider signature; `503` unless configured |

Contract changes for M4: section 5 of the DEV-012 record, plus `413 PAYLOAD_TOO_LARGE`,
`429 RATE_LIMITED` on the three AI routes and `sms_stats.two_way_mode`.

## E. Database and migrations

* Migrations 002-018, transactional and idempotent; a failure aborts startup. DEV-013 adds none.
* A database created by the code published at `origin/feature/fullstack-app` (`b4b9ee6`) was
  upgraded twice with the new code: 4 users, 6 plots and 1 report unaltered, 2 new tables,
  `integrity_check` ok, 0 foreign-key violations, no `phone_verified_at` invented.
* Older shapes are covered by `tests/test_migrations.py`.
* No row is deleted or rewritten with invented timestamps or credit.

## F. Core-16 matrix

**PASS** = the backend responsibility is implemented and verified locally, with cached AI,
injected weather and demo data. It does not mean the feature works in a browser.

| # | Feature | Backend responsibility and evidence | Integration / external dependency | M2 status |
|---|---|---|---|---|
| 1 | Role-based login, officer zone-lock | Auth, claim, DS isolation (HTTP, tests) | JSX claim form sends `code` (C3) | PASS |
| 2 | Trilingual UI and voice play | si/ta/en alerts, rescue plans, AI `lang` | UI and voice are M3's, not verified | PASS (content only) |
| 3 | Mobile-first PWA | CORS only | M3 | NOT APPLICABLE |
| 4 | Live and ten-year weather, risk, ETA | Deterministic engine, provenance, never green when unknown | Open-Meteo; R1-R5 | PASS |
| 5 | Plain-language alerts | Fixed si/ta/en text, no units | JSX shows unknown risk as green (C3) | PASS |
| 6 | Multi-plot and smart to-do | Plots, daily tasks, once-per-day credit | JSX reads `todos`, backend sends `tasks` (C3). Only the two Rain Guard deferral tasks exist; otherwise the list is empty with a reason | PASS (limited task set) |
| 7 | Beginner mode and soil vision | `crop-plan`; 3/3 recorded soil images | Other photos: labelled fallback. JSX reads `recommendations`, backend sends `top_crops` | PASS (cache) |
| 8 | Universal crop explorer | 10/10 recorded crops; label of what is unverified | Other crops need live AI, not run | PASS (cache) |
| 9 | Rain-safe plant doctor | 16/16 recorded cases; the guard never clears spraying | Exact image bytes needed for a cache hit | PASS (cache) |
| 10 | 72-hour rescue plan and SOS | Plans si/ta/en; report saved before triage | Plans are prototype-approved, not expert certified. JSX SOS never uploads the photo (C3) | PASS |
| 11 | Unified DS risk map | 12 markers; other divisions expose no farmer data | JSX reads `ds_risks`, backend sends `ds_markers` | PASS |
| 12 | Geo-targeted SMS | DS filtering, cooldown, gates, automatic eligibility: dry run | Real delivery **blocked** (C8, approval) | PARTIAL |
| 13 | AI disaster-relief triage | 6/6 recorded; otherwise `unavailable`, never an invented level | Live AI not run | PASS (cache) |
| 14 | Supply-demand and salvage | Salvage strictly above 20 %, `demo_data: true` | Demo dataset (C7) | PASS |
| 15 | Deterministic impact counter | Server-side acreage; 46.2 kg CO2e per acre, a model estimate | - | PASS |
| 16 | Flood simulation and offline JSON | Labelled simulation, reset keeps real records, fallback files | Offline risk expires (C5) | PASS |

No bonus feature was added in DEV-013.

## G. Test evidence

Interpreter: Python 3.11.9 in a scratch virtualenv with the exact pins (fastapi 0.165.2,
starlette 1.10.0, uvicorn 0.56.0, pydantic 2.14.4, python-multipart 0.0.34, PyJWT 2.15.1,
bcrypt 5.1.0, httpx 0.28.1, twilio 9.4.1, google-genai 3.7.0, google-adk 2.16.0,
python-dotenv 1.2.4, pytest 8.3.4). Environment: `.env` not loaded, `AI_MODE=cache`,
`SMS_DRY_RUN=1`, `SMS_REAL_SEND_APPROVED=0`, empty provider keys.

| Suite / check | Tree | Result |
|---|---|---|
| `pytest backend --ignore=backend/qa` | working tree | **611 passed**, 0 failed, 0 skipped, 1 warning, 393 s, exit 0 |
| same | integrated (H) | **611 passed**, 0 failed, 0 skipped, 1 warning, 368 s, exit 0 |
| `AI_MODE=cache pytest tests` (from `ai/`) | integrated | **214 passed**, 12 s, exit 0 |
| Loopback HTTP, real uvicorn | integrated, and the emulated build context | 20/20 and 16/16 on both |
| Recorded demo replay, outbound network refused | integrated | crop explorer 10/10, plant doctor 16/16, soil 3/3, triage 6/6, risk explanation 36/36; 0 network attempts |
| Hostile input (ids, sizes, encodings, SQL, traversal, multipart) | integrated | 38 probes, 0 failures, 0 tracebacks |
| Concurrency | integrated | task credit once, one dispatch per cooldown, one officer per DS, 24/24 reports, plot limit exact; integrity ok |
| pyflakes | changed modules | no findings |
| bandit | `backend/` without tests | 0 high; 3 medium `B608` reviewed (only `?` placeholders or internal table names); low hits are the public demo password and JWT constants |

The warning is PyJWT's key-length notice from the test that proves HS512 tokens are rejected.
The full suites ran after the last Python change; `Dockerfile`, `WORKSPACE.md` and
`DEPLOYMENT.md` were edited afterwards and no test reads them. `--ignore=backend/qa` skips a
local-only export that is not part of the repository.

Two checks failed on the way, both in the verification harness: the AI suite was first
started with the wrong import path (collection error), and one latency check read 1930 ms
while two test suites were running and it timed a new HTTP client each time. Repeated with a
reused connection on an idle machine it read at most 8 ms.

## H. Source revisions

| Ref (read from the remote, 2026-12-08) | Revision |
|---|---|
| `origin/dev` | `7f2a9b957ebd4bd1d91fb4a7870a623214cebf60` |
| `origin/feature/frontend` (**not merged**) | `28b9f017cac43d09e44963fc2699e1693e94af92` |
| `origin/feature/ai-agents` (in `dev`) | `9b2e93e13bcd830ac01cbea51aacb1ea08215ba9` |
| `origin/feature/data-qa-pitch` (in `dev`) | `d0536efa58d955d47689986fffd70aff9e92d04a` |
| `origin/feature/fullstack-app` | `b4b9ee6a77ed43e83307e26389026a8a26ebea6a` |
| `origin/main` | `c8219b9c56698f674c6d7620eb1b28540feb24fe` |

Integrated tree: simulated merge of `origin/dev` and `origin/feature/frontend`
(tree `011515f0d5d02646be62530d654683d0b98c743d`, no conflicts) plus every uncommitted local
file. **This does not mean remote `dev` contains this work.**

M4 data verified from the files: validator passes on 24 JSON files with 6 warnings; 12
fallback files, 78 hourly and 5 daily entries from 14:00+05:30, no gaps or nulls. `data/`
holds no ten-year baseline.

## I. Security and privacy

* Real SMS still needs `SMS_DRY_RUN=0` **and** `SMS_REAL_SEND_APPROVED=1` **and** demo mode off
  **and** a production officer **and**, per recipient, a non-synthetic number, verified
  ownership, consent and test enrolment. Registration never marks a phone verified.
* Simulated, stale or unavailable risk never dispatches. Inbound replies are signed
  simulations: replay is ignored and "1" credits no impact.
* `ds_id` and identity class come from the account. Cross-division report access gives `404`.
* Uploads are validated and discarded. Server log checked: no token or password.
* `pip check` clean. `pip-audit` (79 packages, run in DEV-013; no package was added since):
  advisories only for build and test tooling (`pip` 24.0, `setuptools` 65.5.0, `pytest` 8.3.4),
  none for runtime packages. The container base image's own packages were not scanned.

Known limitations:

* Plot acreage is self-declared.
* Registering an existing number returns `409`, which reveals it is registered (contract
  behaviour, rate limited). A per-phone failed-login lockout can be triggered by someone else.
* Tokens cannot be revoked before they expire (24 h).
* In a public `DEMO_MODE=1` deployment the officer claim codes and seeded password are public.
* A fresh committed fallback forecast counts as computed risk and can trigger an automatic alert
  (loop off by default).
* Rate limits and cooldown state do not survive a lost instance.

## J. Performance and reliability

Local, warm, sequential (40 requests each), p50 / max in ms: health 2/4, weather 3/31,
to-dos 18/36, officer dashboard 24/311, rescue plan 16/27. 30 simultaneous dashboards all
returned `200`, slowest 563 ms. These are not Cloud Run figures.

A hanging weather provider delays the first request by about 16.5 s; the following 30 s use
cached or fallback data. One worker is required. `apscheduler` is pinned but unused.

## K. Docker and deployment

* `Dockerfile`: static check of all 14 instructions. **No image has been built.**
* `.dockerignore` emulation: 192 files, 0.7 MiB, 110 AI cache files (105 recorded, 5 generic);
  no `.env`, database, officer codes, logs, tests or virtualenv. The application started from
  those files alone and passed the HTTP checks. The emulation is not Docker.
* CORS origins come from `frontend/.firebaserc`: `https://team-nova-climate-agri.web.app` and
  `.firebaseapp.com`.
* Commands, local build check and limits: `../DEPLOYMENT.md`. One instance (min = max = 1);
  SQLite is lost on restart or redeploy. No Cloud Run URL exists.
* Before deploying: Docker or gcloud, a billed project, a cost limit, and explicit approval.

## L. External blockers

| ID | Owner, priority | Evidence | Action and interface | Accepted when | Impact / safe interim |
|---|---|---|---|---|---|
| C1 | M3, **P0** | At `28b9f01`, root `.gitignore:17` (`lib/`) hides `frontend/src/lib/`; 19 imports in the TypeScript UI resolve to no file (`apiClient`, `adaptiveWelcome`, `riskStateMachine`) | `git add -f frontend/src/lib/`, or add `!frontend/src/lib/` to `.gitignore` | Fresh clone runs `npm ci && npm run build` | The merged tree's entry point is `main.tsx`, so it cannot build. Demonstrate the JSX UI on `dev` |
| C2 | Lead + M3, **P0** | 22 of 27 API paths the TypeScript UI calls do not exist; contract and `data/mock/dashboard.json` use the backend's names | Decide which UI is demonstrated (recommended: JSX) | Written decision | The backend will not copy a second API |
| C3 | M3, P1 | JSX files in the integrated tree (list below) | Use the backend field names | One browser run of each screen | Those screens fail or mislead |
| C5 | M4 / demo operator, **P1 today** | Fallback forecast counts as current only until **about 20:00 on 2026-12-08** | Re-run `data/scripts/fetch_fallback_weather.py` within 6 h of an offline demo; run `manage warm-weather` online | Offline weather shows `computed` | Otherwise `unavailable`, never green |
| C6 | Lead, P1 | R1-R7 (DEV-012 section 4) | Answer in writing; R6 before enabling automatic alerts | Recorded | Ambiguous cases do not auto-send; automatic loop off |
| C7 | M4 + Lead, P2 | ANU-THA tomato is exactly +20.0 %, no salvage under "strictly above 20 %" | Align dataset and pitch figures | Figures match the API | Ratified rule applied |
| C8 | Lead, **P0 for Test #3** | Sri Lankan carriers require a registered Sender ID; delivery never established | Obtain a delivery path | One handset receives a test | Declare Test #3 a dry run |
| C9 | M4, P2 | `docs/api_contract.md` says there is no inbound route and shows `formula_pending_approval`; `.env.example` lacks `SMS_REAL_SEND_APPROVED`, `AUTO_ALERTS_*`, `SMS_INBOUND_URL` | Record section D changes and the labelled simulation | Contract matches | Backend behaviour follows the ratifications |

C3 items:

1. `components/AlertBanner.jsx:31`: unknown risk falls back to `'green'`. **Safety: show it as unknown.**
2. `pages/OfficerClaim.jsx:28`: send `claim_code`, not `code`.
3. `components/SimulateFloodButton.jsx:33`: `/api/demo/reset`, not `/api/demo/reset-flood`.
4. `pages/officer/OfficerDashboard.jsx`: `/api/officer/supply-demand`; read `ds_markers`
   (not `ds_risks`); there is no `planted_acres_by_crop`.
5. `components/SupplyDemandPanel.jsx`: read `entries[].salvage_triggered` and `salvage.transfers`.
6. `pages/farmer/FarmerHome.jsx`, `Plots.jsx`: read `tasks`; `Plots.jsx:64` must send `{task_id, plot_id}`.
7. `pages/farmer/BeginnerMode.jsx`: read `top_crops`.
8. `pages/farmer/SOS.jsx:77`: upload the file as multipart `photo`.
9. `utils/image.js` keeps originals up to 2 MB (fixed in `28b9f01`); `data/test_images/leaf_08.jpg`
   (2.47 MB) is still re-encoded and misses the cache. Raise the limit to 5 MB.

Messages ready to send:

* **M3:** "Please push `frontend/src/lib/` (`.gitignore` line 17 `lib/` hides it). In the JSX UI
  please fix the nine items in backend DEV013 section L, starting with unknown risk showing green."
* **M4:** "Please update `api_contract.md` and `.env.example` (DEV013 sections D and L/C9), check
  the ANU-THA +20 % figure, and refresh fallback weather before any offline demo."
* **Lead:** "Need: which UI we demo (C2), answers R1-R7, and an SMS delivery path or a dry-run
  Test #3 (C8)."

## M. Git state

Branch `feature/fullstack-app`, HEAD `3cb3a77c2a592d857d4308159e10ee67b8dbb382`. 49 files
uncommitted (35 modified, 14 new), nothing staged. HEAD is 52 commits ahead of its remote and
5 behind `origin/dev`; those 5 touch only `ai/`, `data/` and `docs/`.

## N. Proposed commit file list (49)

Modified (35):

* `backend/`: `WORKSPACE.md`, `ai_adapter.py`, `auto_alerts.py`, `config.py`, `constants.py`,
  `crop_balance.py`, `dashboard.py`, `datasets.py`, `db.py`, `flood_simulation.py`, `main.py`,
  `manage.py`, `rain_guard.py`, `ratelimit.py`, `requirements.txt`, `rescue_plans.py`, `risk.py`,
  `sms.py`, `tasks.py`, `weather_service.py`, `docs/DEPLOYMENT.md`
* `backend/routes/`: `ai_features.py`, `alerts.py`, `auth.py`, `features.py`, `officer.py`,
  `plots.py`, `todos.py`, `weather.py`
* `backend/tests/`: `_helpers.py`, `test_damage_report_dev007.py`,
  `test_dev009_backend_completion.py`, `test_features.py`, `test_weather.py`,
  `test_weather_fallback_wp3.py`

New (14):

* `.dockerignore`, `Dockerfile`
* `backend/`: `body_limit.py`, `risk_alerts.py`, `triage_service.py`, `routes/rescue.py`,
  `routes/sms_inbound.py`
* `backend/tests/`: `test_dev010_integration.py`, `test_dev012_risk_and_rules.py`,
  `test_dev013_hardening.py`
* `backend/docs/qa/`: `DEV010_FINAL_REPORT.md`, `DEV010_TEST3_PROCEDURE.md`,
  `DEV012_FINAL_ACCEPTANCE.md`, `DEV013_FINAL_BACKEND_ACCEPTANCE.md`

## O. Secret exclusion and ownership

* Scan of the commit set for provider keys, Twilio SIDs, private keys, tokens and personal
  e-mail addresses: no forbidden path; the only two pattern hits are literal test placeholders
  in `test_features.py` and `test_dev010_integration.py`.
* `.env`, `backend/*.db*` and local logs are ignored by git. `.env` was not read.
* Every path is under `backend/`, or is `Dockerfile` or `.dockerignore`. No teammate file or
  branch was changed.

## P. Commit message

```
feat(backend): ratified risk engine, alerts, daily tasks, rescue plans, AI integration and hardening

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```

## Q. Sync, commit and push (only after authorization)

PowerShell, repository root. Stop if any expectation differs.

```powershell
git fetch origin
git rev-parse origin/dev origin/feature/fullstack-app    # compare with section H
git status --porcelain -uall                             # 49 files
git add .dockerignore Dockerfile backend
(git diff --cached --name-only | Measure-Object).Count   # 49
git diff --cached --name-only | Select-String '\.env|\.db|officer_codes|uploads/|\.log'   # nothing
git commit -m "feat(backend): ratified risk engine, alerts, daily tasks, rescue plans, AI integration and hardening" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push origin feature/fullstack-app                    # also publishes the 52 earlier commits
```

Then open a pull request into `dev`. No rebase, force-push or merge into `main`. If `dev` has
moved, review the new files and rerun the suite on the merged result before merging.

`backend/.venv` still has the old pins. To run this code locally with it:
`backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt`.

## R. End-to-end and Test #3 requirements

**End-to-end:** a UI that builds (C1/C2) with the C3 fixes; `VITE_API_BASE` set to the API and
the UI origin in `CORS_ORIGINS`; `DEMO_MODE=1`, `AI_MODE=cache`, `seed-demo`; claim the officer
account; fresh weather (C5); the unmodified demo images. Walk through: register and log in,
weather, plot and daily task, impact, plant doctor, crop plan, crop explorer, SOS, officer
dashboard, rescue plan, supply-demand, flood simulation and reset, dry-run alert.

**Test #3:** `DEV010_TEST3_PROCEDURE.md`. Needs the three team numbers (two in the officer's
Kalutara DS, one in Anuradhapura), how each was verified, explicit send approval, Twilio
credentials in that shell, updated dependencies, `AUTO_ALERTS_ENABLED=0`, and a working
delivery path (C8). Without one, run it as a dry run and claim recipient filtering only.
