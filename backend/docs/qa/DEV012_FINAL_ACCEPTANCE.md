# DEV-012 final backend acceptance record

**Date:** 2026-12-08 · **Author:** M2 (backend) · **Branch:** `feature/fullstack-app` @ `3cb3a77`
(= `origin/dev`) plus **uncommitted** work. Nothing staged, committed, pushed, merged or deployed.
No live AI call, no real SMS, no change to `ai/`, `frontend/`, `data/`, `docs/` or any virtualenv.
**Teammate state at 15:20:** `origin/dev` `7f2a9b9` (PR #7: M1 prompts, M4 data and docs; no
backend files), `origin/feature/frontend` `28b9f01` (not merged).

## 1. Verdict

| Area | Verdict |
|---|---|
| Backend | **Ready for integration.** Every ratified DEV-012 requirement is implemented and verified locally, except the open rules in section 4 |
| Full application | **Not ready.** The frontend branch (`28b9f01`) cannot build and its new UI targets a different API (section 13, C1-C2) |
| Cloud Run | Prepared, **not built or deployed** |
| Test #3 (real SMS) | Backend ready; **delivery not established** (Sender ID, section 15) |

## 2. Newly implemented

* Deterministic risk engine (`risk.py`) wired to weather, the 12-DS officer map, rescue plans,
  `explain_risk` and automatic-alert eligibility.
* Automatic SMS: eligibility, dispatch through the existing engine, optional loop
  (`AUTO_ALERTS_ENABLED`, default off), CLI `auto-alert-cycle`, plain si/ta/en text.
* Daily tasks: one credit per (user, plot, action, UTC date); `todo_id` alias; `plot_id` check.
* `sms_consent` at farmer registration; real delivery limited to enrolled test recipients
  (max 2 KAL, 1 ANU) with recorded verification evidence.
* `GET /api/rescue-plan/{ds_id}`; salvage trigger strictly above 20 %.

## 3. Risk formulas (version `nova_prototype_risk_v1`)

Inputs from 72 contiguous forecast hours: `rain_24h_max`, `rain_72h_sum`, `rain_prob_max` (48 h),
`wind_max` (48 h, reported, no weight), `monthly_3day_avg_mm = monthly/30*3`,
`ratio_vs_10y = rain_72h_sum / max(monthly_3day_avg_mm, 10)`.

```
flood  = round(0.55*min(100,round(r24/120*100)) + 0.25*min(100,round(ratio/3*100)) + 0.20*prob)
heavy  = round(0.65*min(100, r24/85*100) + 0.35*prob)
drought= min(85, round(40 + dry_hours/72*45))  if r72 < 5.0 and prob < 25  else 0
```

* Selection: highest applicable score; `heavy_rain` is not applicable when flood >= 80 (the Team
  Lead rule requires flood < 80). Tie: `heavy_rain` if the hill rule matches, else flood first.
* Bands: green < 40, yellow 40-79, red >= 80.
* `dry_hours`: dry run (< 0.2 mm) from the current hour, extended back through unbroken past hours.
* ETA: first hour with >= 5 mm, or >= 20 mm in the six hours ending there; **if that is the current
  hour ("already raining") the ETA is 6**; else the peak hour; clamp 1-72; no forecast rain at all
  leaves it null. Drought: 24 h if risk >= 70, else 48 h. Not a guaranteed arrival time.
* Baseline: mean total of the current calendar month over the previous ten years; all ten months
  must be complete. Past data older than six hours gives `stale`; missing input `unavailable`.

Tests: `backend/tests/test_dev012_risk_and_rules.py` covers each formula boundary, selection,
blocking, ETA, invalid input and the baseline.

## 4. Open clarifications (Technical Lead)

| ID | Question | Current behaviour |
|---|---|---|
| R1 | Does `heavy_rain` apply outside NUE-* and KAL-PAL? | Scored everywhere; a **red** heavy_rain outside those divisions does **not** auto-send |
| R2 | In a hill division where the heavy-rain rule matches but flood scores higher, which wins? | Maximum score; flagged. Cannot affect an alert (both < 80) |
| R3 | Definition of a historical "dry day" for the 14-day rule | Formula implemented; **not fed**, so inactive |
| R4 | `dry_hours`: may past hours count? | They count; a red drought that depends on them does not auto-send |
| R5 | ETA when already raining | 6 h, as above |
| R6 | Re-alert interval while risk stays red | Spec cooldown only: a persisting red can re-alert every 30 min with each new forecast. **Confirm before enabling automatic alerts** |
| R7 | Language of automatic SMS (no per-farmer preference stored) | `AUTO_ALERT_LANG`, default `si` |

**R1 matters today.** With live Open-Meteo data (about 15:00), ANU divisions showed yellow
`heavy_rain` (39-41) for only 5-8 mm in 24 h because rain probability was 100 %.

## 5. API inventory and contract changes

`GET /health` · `POST /api/auth/{login,officer-claim,farmer-register}` ·
`GET /api/weather/{ds_id}[/spray-window]` · `GET,POST /api/plots` · `GET /api/todos/{plot_id}` ·
`POST /api/todo-complete` · `GET /api/impact/me` · `POST /api/damage-report` ·
`GET /api/damage-report/{report_id}` · `GET /api/officer/{dashboard,supply-demand}` ·
`POST /api/alerts/send` · `POST /api/{crop-explorer,crop-plan,plant-doctor}` (hidden alias
`/api/crop-explore`) · `GET /api/rescue-plan/{ds_id}` · `POST /api/demo/{simulate-flood,reset}` ·
`POST /api/sms/inbound`

| Change | Detail (M4: `docs/api_contract.md`) |
|---|---|
| `risk_status` | `computed`, `stale`, `unavailable`, `simulated`. `formula_pending_approval` no longer occurs |
| Weather | adds `risk_detail`; `history_summary` adds `monthly_avg_rain_mm`, `monthly_baseline_*` |
| `todo-complete` | `task_id` or `todo_id`, optional `plot_id`; yesterday's open task gives `409` |
| `todos` | adds `todo_id`, `task_date`; `repeat_policy` is `one_credit_per_plot_action_per_utc_day` |
| `farmer-register` | optional boolean `sms_consent` (default false) |
| New | `GET /api/rescue-plan/{ds_id}?lang=&crop=&hazard=` (signed in, own division only) |
| Supply-demand | adds `surplus_pct`, `salvage_triggered` |

## 6. Database

Migration `018_daily_tasks_and_alert_state`, transactional and idempotent: `issued_tasks.task_date`
(replaces the once-ever unique index with a per-day one), `todo_log.credit_date` with a unique daily
index, `sms_log.auto_event_key`, `users.verification_evidence`, table `weather_archive`. No row is
deleted; legacy credit keeps `credit_date` null. 016-017 are also still uncommitted.

## 7. Changed files (uncommitted, 39 including this record)

* **Modified (28):** `backend/` `WORKSPACE.md, ai_adapter.py, auto_alerts.py, config.py,
  crop_balance.py, dashboard.py, datasets.py, db.py, docs/DEPLOYMENT.md, main.py, manage.py,
  requirements.txt, rescue_plans.py, risk.py, sms.py, tasks.py, weather_service.py`;
  `routes/` `ai_features.py, auth.py, features.py, todos.py, weather.py`;
  `tests/` `_helpers.py, test_damage_report_dev007.py, test_dev009_backend_completion.py,
  test_features.py, test_weather.py, test_weather_fallback_wp3.py`
* **New (11):** `Dockerfile, .dockerignore`; `backend/` `risk_alerts.py, triage_service.py,
  routes/rescue.py, routes/sms_inbound.py, tests/test_dev010_integration.py,
  tests/test_dev012_risk_and_rules.py, docs/qa/DEV010_FINAL_REPORT.md,
  docs/qa/DEV010_TEST3_PROCEDURE.md, docs/qa/DEV012_FINAL_ACCEPTANCE.md`

Two defects found during verification and fixed with regression tests: the concurrent archive
requests (section 9), and an automatic-alert event key that could change for one forecast
(timestamp derived from `now - age`), which could have re-sent it after the cooldown.

Tests that asserted the superseded policy (no formula, once-only tasks, 10 % surplus) were rewritten
to the ratified behaviour with exact expected values.

## 8. Test results

| Suite | Result |
|---|---|
| Backend `pytest backend --ignore=backend/qa` | **592 passed**, 0 failed, 0 skipped, 1 warning (final tree, 15:18) |
| AI `AI_MODE=cache pytest ai` at `3cb3a77` | 214 passed |
| AI at `origin/feature/ai-agents` `9b2e93e` (exported copy, not merged) | 214 passed |
| pyflakes / bandit on changed modules | no findings |

Environment: scratch virtualenv with the exact `backend/requirements.txt` pins (fastapi 0.165.2,
starlette 1.10.0, python-multipart 0.0.34, uvicorn 0.56.0, google-genai 3.7.0, google-adk 2.16.0).
`backend/.venv` still has the old pins. `--ignore=backend/qa` skips a local-only QA-008 export
(`.git/info/exclude`) that breaks collection on this machine.

## 9. Runtime verification (loopback HTTP, 20/20)

Real uvicorn process, temporary database and JWT secret, cache AI, SMS dry run, injected weather:
weather risk 98 % flood ETA 3 h; 12-DS map; Crop Explorer; damage report (triage `unavailable`, no
urgency invented, for an unrecorded text); daily task credited once; impact 2.5 acre = 115.5 kg;
consent registration; rescue plans si/ta/en; other division 403; supply-demand; simulation and reset;
dry-run SMS with nobody real-eligible; cooldown 429; automatic cycle held by the cooldown.

**Extra check with real weather** (read-only Open-Meteo, public coordinates only): 11/12 divisions
computed; the twelfth was refused with `429 Too many concurrent requests`. Fixed (two archive
requests at a time, stored in SQLite) and that division then computed. The 12-division run was not
repeated after the fix; the bound is covered by a test. At that time **NUE-WAL was red** (heavy_rain
84 %, ETA 40 h) from real data.

## 10. Security and safety evidence

* Real SMS needs `SMS_DRY_RUN=0` **and** `SMS_REAL_SEND_APPROVED=1` **and** DEMO_MODE off **and** a
  production officer **and**, per recipient, non-synthetic number, ownership, consent and test
  enrolment. Registration never sets `phone_verified_at`.
* Stale, unavailable and simulated risk never dispatch; the same forecast is never alerted twice.
* Alert text has no rainfall units, percentage or reply request; "reply 2" wording is removed from
  served rescue plans.
* Cache mode verified not to construct a provider client (test). `is_fallback` forced true for M1's
  five generic templates; the 105 other cache files are recorded responses (110 total). In `auto`
  mode a result cannot be told apart as live or cached and is labelled
  `live_or_recorded_not_distinguished`.
* `ds_id` comes from the account; officer map shows no farmer data outside the officer's division.
* Rescue plans: Team Lead prototype approval only; `expert_certified: false`, M4's
  `needs_expert_review` reported unchanged.

## 11. Core-16 acceptance

`origin/dev` now carries `docs/qa/core16_dec08.md` and a contract grouping Core-16 into **areas
(a)-(j)**. A list of sixteen separate items (Document 00) is still not in the repository, so the
matrix follows those areas. "UI" means demonstrable in a browser against this backend.

| Area | Scope | Backend | UI |
|---|---|---|---|
| (a), (b) | Auth, officer zone-lock, farmer registration + consent, plots | Verified | Not verified |
| (c), (d) | To-Do issuance, daily completion, Impact Counter | Verified | Not verified |
| (e), (h) | Weather, history, risk/ETA, spray window, Crop Explorer | Verified | Not verified |
| (e), (h) | Plant Doctor, soil crop plan | Tests (cache AI) | Not verified |
| (f), (g), (i) | Damage SOS + triage, officer map, supply-demand, flood simulation | Verified (demo data) | Not verified |
| (j) | Manual and automatic SMS, cooldown | Verified (dry run only) | Not verified |
| (j) | Two-way SMS | **Simulation only** | Not applicable |
| Beyond the areas | 72 h rescue plans | Verified | Not verified |

M4's `test3_dec08.md` blockers B-2 (Crop Explorer and triage wiring) and B-3 (Dockerfile) were
written against `dev` without this uncommitted work; both are done here and close only once pushed.

## 12. Readiness

* **Backend:** ready to commit and integrate.
* **Full application:** no end-to-end browser path has been run. Do not report any UI feature as
  working on the strength of this record.

## 13. TEAM COORDINATION REQUIRED

Identifiers C1-C11 continue from `DEV010_FINAL_REPORT.md` section J.7.

| ID | Owner | Need | Done when |
|---|---|---|---|
| C1 **P0** | M3 | `frontend/src/lib/` is still missing at `28b9f01` (root `.gitignore` line 17 `lib/`), and `index.html` loads `main.tsx`, which imports it | `git add -f frontend/src/lib/` pushed; fresh clone runs `npm ci && npm run build` |
| C2 **P0** | M3 + Lead | The new TypeScript UI calls 22 paths the backend does not have (`/api/farmer/*`, `/api/ai/*`, `/api/officer/overview`, `/api/geography`, ...). The older JSX UI on `dev` targets this backend | Lead decides which UI is demonstrated. Recommendation: the JSX UI on `dev` for the gate. Backend will not copy the other API without a decision |
| C3 | M3 | JSX UI: send `claim_code` (sends `code`), call `/api/officer/supply-demand` and `/api/demo/reset`; render `stale`/`unavailable` risk as unknown, not green; send `sms_consent` only on an explicit tick | Checklist in DEV010 report J.5 passes |
| C4 | M4 | Reply wording in datasets | **Closed** by `db9088e` |
| C5 | M4 | Fallback weather now has 78 hourly entries, **valid until 20:00 today**, before Test #3 | Re-run `data/scripts/fetch_fallback_weather.py` within six hours of any offline demo. Risk also needs the stored or live ten-year baseline |
| C6 | Lead | R1-R7 (section 4). The formula itself is closed | Written answers |
| C7 | M4 + Lead | ANU-THA tomato is exactly +20.0 %: dataset says surplus, ratified rule says no trigger. Unmet tomato deficit is now 20 000 kg (ANU-KEK and NUE-KOT 10 000 each), was 8 000. M4 still documents +/-10 % | Dataset and pitch figures agree with the rule |
| C8 | Lead | Sri Lanka Sender ID / delivery path | One handset receives a test, or Test #3 is declared dry run |
| C9 | M4 | `docs/api_contract.md` (synced to `3cb3a77`) says no inbound webhook and `formula_pending_approval`; DEV-012 ratifies a labelled simulation and the formula. `.env.example` gaps | Section 5 changes, the webhook simulation and `AUTO_ALERTS_*` recorded |
| C10 | M1 | `9b2e93e` | **Closed**: merged into `dev` |
| C11 | Lead | Confirm frontend origins for `CORS_ORIGINS` (M4 reports Firebase `https://team-nova-climate-agri.web.app` and `.firebaseapp.com`) | Origins confirmed in the deploy config |

## 14. Cloud Run

`Dockerfile` and `.dockerignore` are ready (non-root, `PORT`, one worker, cache AI, dry run,
automatic alerts off, no secrets). **Never built:** Docker and gcloud are not installed.
Commands: `backend/docs/DEPLOYMENT.md` section 4. Needs first: explicit approval, GCP project and
billing, cost limit, IAM, JWT secret, exact frontend origin. SQLite is lost on every restart or
redeploy. No URL exists.

## 15. Test #3

Procedure: `DEV010_TEST3_PROCEDURE.md` (updated: `--evidence`, `AUTO_ALERTS_ENABLED=0`). Needs the
three team numbers, verification evidence, explicit send approval, Twilio credentials in the shell,
and updated dependencies in the environment used. Twilio's Sri Lanka rules require a registered
Sender ID for major carriers; Verified Caller IDs do not satisfy that. **If it is not available, run
steps 2-4 and 7 as a dry run and claim recipient filtering only.**

## 16. Proposed commit and push (not executed)

```powershell
git add .dockerignore Dockerfile backend
git status          # expect 39 files; no .env, *.db, uploads or officer_codes.json
git commit -m "feat(backend): ratified risk engine, auto alerts, daily tasks, rescue plans, AI integration" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push origin feature/fullstack-app
```

The push also publishes the 52 commits by which the local branch is ahead of its remote. Then open
a PR into `dev`; do not merge into `main`.
