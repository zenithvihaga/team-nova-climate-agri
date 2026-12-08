# backend/ — Workspace Guide

Owner: Member 2 (Zenith). Branch: `feature/fullstack-app`.

---

## Commands

| Task | Command |
|---|---|
| Start dev server | `backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload` |
| Run tests | `backend\.venv\Scripts\python.exe -m pytest backend/tests/ -q` |
| Install dependencies | `backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt` |
| Create / migrate DB | `backend\.venv\Scripts\python.exe -m backend.manage init-db` |
| Seed demo farmers | `backend\.venv\Scripts\python.exe -m backend.manage seed-demo` (DEMO_MODE=1 only) |
| Issue officer invite | `backend\.venv\Scripts\python.exe -m backend.manage issue-invite --ds KAL-BUL --hours 48` |
| Enrol a consenting SMS test recipient | `... -m backend.manage enroll-test-recipient --phone 07XXXXXXXX --ds KAL-BUL --confirm-consent --evidence "how ownership was verified"` (sends nothing; at most 2 in KAL, 1 in ANU) |
| Store the ten-year baselines before an offline demo | `... -m backend.manage warm-weather` (calls Open-Meteo; exits 1 if any division is missing) |
| Evaluate automatic alerts once | `... -m backend.manage auto-alert-cycle` (add `--send` to dispatch; dry run unless every SMS gate is open) |
| Preview who a real DS alert reaches | `... -m backend.manage preview-recipients --ds KAL-BUL` |
| Withdraw all test recipients' consent | `... -m backend.manage revoke-test-recipients` |

Always use the explicit venv interpreter. Never `python` or `py`.
Manual acceptance testing: see `backend/MANUAL_TESTING.md`.

---

## Environment Variables

The backend reads the repo-root `.env` (never writes it) unless `NOVA_SKIP_DOTENV=1`.
Process environment variables always win over `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | **required** | HS256 key. Fail-fast if missing, < 32 bytes, a placeholder, or low-variety. |
| `DB_PATH` | `<repo>/backend/nova.db` (absolute) | SQLite database file. Default is an absolute path derived from config.py location (G-10 fix). |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated exact origins; `*` is refused at startup. |
| `DEMO_MODE` | **`0` (fail-closed)** | `1` allows demo identities (public-code officers, seeded farmers). |
| `OFFICER_INVITES_ENABLED` | `0` | `1` enables invitation-based production officers (pending team approval). |
| `SMS_DRY_RUN` | `1` | Real SMS only when exactly `0` **and** `SMS_REAL_SEND_APPROVED=1` **and** DEMO_MODE≠1 **and** production officer **and** the selected provider configured. |
| `SMS_REAL_SEND_APPROVED` | **`0` (fail-closed)** | Second, independent gate for real delivery. Clearing `SMS_DRY_RUN` alone must not authorise real traffic: the team must also approve the verified-ownership and consent policy (QA007-C05). |
| `SMS_COOLDOWN_MIN` | `30` | Minutes between dispatches per DS (0 disables). |
| `SMS_MAX_SEGMENTS` | `2` | Maximum real SMS segments per alert. |
| `RISK_SMS_THRESHOLD` | `80` | Automatic-alert threshold; values below 80 are treated as 80. |
| `AUTO_ALERTS_ENABLED` | `0` | `1` starts the in-process automatic alert loop. |
| `AUTO_ALERTS_INTERVAL_MIN` | `30` | Minutes between cycles (5-1440). |
| `AUTO_ALERT_LANG` | `si` | Language of automatic SMS (`si`, `ta`, `en`); accounts store no language preference. |
| `AI_MODE` | `auto` | `auto`, `live`, `cache`; pushed into `nova_ai.config`. Use `cache` for testing. |
| `AI_TIMEOUT_S` | `12` | Per-attempt AI timeout; overall deadline is `2×AI_TIMEOUT_S+5`. |
| `GEMINI_MODEL` / `GEMINI_API_KEY` | empty | Read by `nova_ai`. Never logged. An empty `GEMINI_MODEL` keeps the model M1 configures. |
| `SMS_INBOUND_URL` | empty (webhook disabled) | Exact public URL of `POST /api/sms/inbound`; the provider signature is computed over it. Also needs `TWILIO_AUTH_TOKEN`. |
| `TRUST_PROXY_HEADERS` | `0` | `1` only behind one trusted proxy (Cloud Run): auth rate limits use the last `X-Forwarded-For` entry. |
| `WEATHER_TIMEOUT_S` | `8` | Open-Meteo timeout per attempt (2 attempts). |
| `MAX_UPLOAD_BYTES` | `5242880` | Image upload limit. |
| `NOVA_DATA_DIR` | `<repo>/data` (absolute) | M4 datasets, read-only: `ds_divisions.json`, `crops.json`, `fallback/`, `sample_farmers.json` (seeding), and since DEV-009 `supply_demand.json`, `rescue_plans.json`, `flood_scenario.json`. A missing or invalid file yields an explicit 503, never invented values. |
| `NOVA_AI_PATH` | `<repo>/ai` | Folder containing the M1 `nova_ai` package. |
| `SMS_PROVIDER` | `twilio` | `twilio` or `notify_lk`; any other value stops startup. Selects the provider for real SMS. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | — | Only used for real SMS with `twilio`. |
| `NOTIFY_USER_ID` / `NOTIFY_API_KEY` | — | Only used for real SMS with `notify_lk`. Never logged. |
| `NOTIFY_SENDER_ID` | `NotifyDEMO` | Notify.lk sender, case sensitive. `NotifyDEMO` is for testing; never send OTP text with it. |
| `NOVA_SKIP_DOTENV` | `0` | `1` = do not read `.env` (tests and isolated manual testing). |

---

## Module Layout

```
backend/
├── config.py          — Settings; .env read-only loading; secret + numeric validation
├── constants.py       — 12 ds_ids, M4 coordinate + crop_id snapshots (labelled), risk bands
├── db.py              — connection factory; transactional, idempotent migrations 002-018
├── datasets.py        — shared read-only M4 JSON loader (mtime cache, private copies, fail closed)
├── catalog.py         — shared crop catalog: crops.json, else approved CORE_CROP_IDS snapshot
├── risk.py            — ratified prototype risk formula, hazard selection, ETA, freshness,
│                        12-DS aggregation, guarded explain_risk inputs
├── risk_alerts.py     — deterministic si/ta/en alert text (no units, no reply request)
├── crop_balance.py    — supply-demand balance (salvage above +20 %) + capacity-bounded matching
├── rescue_plans.py    — rescue-plan validation / matching / localisation (served by routes/rescue.py)
├── flood_simulation.py — demo scenario validation + designated simulation state (no sending)
├── dashboard.py       — officer dashboard aggregation: map, relief queue, impact, SMS stats
├── auto_alerts.py     — automatic-alert eligibility and dispatch through sms.dispatch
├── phone.py           — canonical Sri Lankan mobile identity (+947XXXXXXXX) for every boundary
├── todo_rules.py      — deterministic Smart To-Do rule set (Rain Guard deferral actions only)
├── tasks.py           — server-issued task identity; authoritative, once-only impact credit
├── rain_guard.py      — the one deterministic Rain Guard evaluation, shared by two routes
├── security.py        — bcrypt; strict JWT (iss/iat/exp/sub/role/ds_id, type checks)
├── deps.py            — HTTPBearer auth, uniform 401, DB-verified role/DS/demo status
├── ratelimit.py       — in-process sliding-window limits: login, officer-claim, per-farmer AI requests
├── body_limit.py      — request-body size limit (413) before parsing
├── invites.py         — random single-use expiring DS-bound officer invitations (hash stored)
├── impact.py          — deterministic Impact Counter (CLAUDE.md Rule 4)
├── weather_service.py — Open-Meteo forecast + 10-yr archive, validation, cache, spray window
├── sms.py             — GSM-7/UCS-2 segmentation, cooldown, recipient filtering, dry-run/Twilio
├── uploads.py         — image upload validation (magic bytes, size), in-memory only
├── ai_adapter.py      — lazy nova_ai import, AI_MODE propagation, deadline, 503 on failure
├── triage_service.py  — damage-report AI triage: strict validation, honest unavailable state
├── manage.py          — CLI: init-db, seed-demo, issue-invite, warm-weather, SMS commands
├── main.py            — app, routers, envelope exception handlers, /health
├── routes/            — auth, weather (+ spray-window), features (todo/damage/damage-report/{id}/
│                        dashboard), alerts, ai_features, plots, todos (todos/{plot_id} +
│                        impact/me), officer (supply-demand), demo (simulate-flood, reset),
│                        sms_inbound (signed reply webhook)
└── tests/             — pytest suite (conftest blocks network, forces dry-run + cache)
```

---

## Response Envelope Contract

```json
{ "status": "ok",    "data": { ... }, "error": null }
{ "status": "error", "data": null,    "error": { "code": "ERROR_CODE", "message": "..." } }
```

Error codes and HTTP statuses are locked in `docs/api_contract.md`.
Pending addition to the contract: `413 PAYLOAD_TOO_LARGE`; `429 RATE_LIMITED` also applies to the
three AI routes (30 per farmer per 5 minutes).

---

## Key Design Decisions

**bcrypt direct, PyJWT only.** passlib breaks on bcrypt 5.x; python-jose 3.3.0 has CVE-2024-33663/33664.

**Strict JWT.** HS256 only; `iss`, `iat`, `exp`, `sub`, `role`, `ds_id` required; every claim is
type-checked before any `in` test (QA-005B TypeError fix); lifetime ≤ 24 h. All token failures
return the same 401 body.

**Demo vs production identities (QA-005B).** `users.is_demo` (DEFAULT 1, fail-safe). Public
`AGRI-…-2026` codes are predictable and only create demo officers while `DEMO_MODE=1`. Every
account that existed before migration 003 is marked demo (`legacy_unverified`). Demo identities
are rejected at login and on every request whenever `DEMO_MODE≠1`. Officer claims, dashboards and
SMS recipients are scoped by `(ds_id, is_demo)`.

**Production officers = invitations (proposal).** `NOVA-INV-<43 random chars>`, SHA-256 stored,
48 h default expiry, DS-bound, consumed by a conditional UPDATE in the same transaction as the
account insert. Disabled until the team approves the contract change.

**Migrations.** One `BEGIN IMMEDIATE` transaction per migration, recorded atomically. No clamping,
deletion or deduplication: duplicate tasks and negative acreage are preserved; acres ≥ 0 is
enforced for new rows by triggers; invalid legacy rows are excluded from impact totals and
counted in `excluded_invalid_tasks`. Leftover `todo_log_new` from retired migration 001 is
recovered (empty → dropped; orphaned → restored; non-empty → abort with no changes).

**Task identity.** No `(user_id, action)` uniqueness: recurring and multi-plot completions are
separate occurrences. Optional `Idempotency-Key` header de-duplicates client retries (pending approval).

**Weather.** Coordinates only from `data/ds_divisions.json` or the verbatim M4 snapshot, labelled
`dataset` / `dataset_snapshot`. Provider payloads are fully validated (types, ranges, units,
alignment) before use. Risk %, hazard and ETA come only from `risk.py` and are `null` when
`risk_status` is `stale` or `unavailable`.

**ds_id never from the request body.** Always from the verified token, confirmed against the DB.
The one exception is `POST /api/auth/farmer-register`, where the caller has no account yet; the
value is validated against the 12-division pilot scope and the account it creates is demo-only.

**Crop catalog never fails open (DEV-007).** `catalog.py` reads `data/crops.json` when present and
otherwise uses the approved `CORE_CROP_IDS` snapshot, so an unsupported `crop_id` is always a
deterministic 422 instead of reaching nova_ai as a 503. The resolved source is reported as
`crop_catalog_source` (`dataset` / `constant_snapshot`).

**Rain Guard is authoritative over AI (DEV-007).** `spray_now` requires
`ai_spray_now AND weather_known AND NOT guard_active`; a contradictory AI recommendation can never
clear the deterministic guard.

**AI admission capacity (DEV-007).** `BoundedSemaphore(8)`; a permit is released by the future's
done-callback when the task finishes or is cancelled before starting — never on caller timeout,
because a timed-out worker keeps running. Overload returns 503 under the locked contract.

**Smart To-Do emits only approved actions (DEV-007).** No agronomic task catalogue exists, so
`todo_rules.py` generates only the two deferral actions justified by `impact_factors.json` v1.1,
gated on the Rain Guard. An empty list with a machine-readable reason is returned rather than
invented filler.

**Damage photos are verified, not stored (DEV-007).** Only SHA-256, MIME and size are persisted,
preserving the `uploads.py` in-memory-only posture pending an approved retention policy.

**Impact credit is server-authoritative (DEV-008, DEV-012).** `POST /api/todo-complete` takes
`task_id` (or `todo_id`) and an optional `plot_id` consistency check. The action comes from the
`issued_tasks` row the backend created while serving `GET /api/todos/{plot_id}`, and the acreage
from the `plots` record; `action` and `acres` in the body are rejected, not ignored. One credit per
(user, plot, action, **UTC date**): an occurrence can be completed only on its own date, and unique
indexes on `issued_tasks` and `todo_log` back this up. Pre-migration-012 rows keep their credit and
are reported separately as `legacy_task_count`.

**AI output is validated strictly, never coerced (DEV-008).** `spray_now`, `confidence`,
`disease_id`, `is_fallback` and `treatment_steps` must have the right type and range or the request
returns 503. `bool("false")` was true, and a clamped confidence of 0.0 looked authoritative, so
coercion was removed. Malformed crop options are dropped rather than zeroed.

**Treatment steps are suppressed structurally, not filtered (DEV-008).** Whenever the Rain Guard
blocks spraying -- guard active, or weather unknown -- the AI step list is replaced by three
deterministic si/ta/en strings restating the approved hold policy. Keyword screening cannot cover
Sinhala, Tamil, paraphrase or a named chemical, so the whole list is replaced. Suppression follows
the **guard**, not the spray decision: with the guard inactive, an AI that declines to spray still
has its non-spray advice forwarded.

**Forecasts are re-anchored on every serve (DEV-008).** `get_forecast` applies
`reanchor_forecast()` to the live, cached, stale and fallback paths. Hours before the current
Colombo hour are dropped; the remainder must start at the current hour and be contiguous or it is
discarded; fewer than 48 remaining hours is discarded rather than evaluated. `spray_window_48h`
takes the anchor and requires the first entry to **be** the current hour. Cached payloads are never
mutated -- trimming builds new containers.

**Phone identity is canonical everywhere (DEV-008).** `phone.py` normalises to `+947XXXXXXXX` at
registration, officer claim, login lookup, migration 014 and demo seeding, which makes
`UNIQUE(phone)` a real identity constraint. Only the TRCSL `07` cellular block is accepted, with no
carrier prefix list. Migration 014 rewrites legacy rows conflict-aware: never merging, deleting or
reassigning, and preserving a non-mobile number for manual review.

**Real SMS has two gates and per-recipient eligibility (DEV-008).** `SMS_DRY_RUN=0` is not enough;
`SMS_REAL_SEND_APPROVED=1` is also required. Each recipient must additionally not be in M4's
reserved `+947000000xx` placeholder block (checked first, regardless of `is_demo`), have
`phone_verified_at`, have `sms_consent_at` and be an enrolled test recipient. Registration records
consent only (`sms_consent`), never ownership; only `manage enroll-test-recipient` sets both.
Dry run still lists the whole DS audience and reports
`real_eligible_count` honestly.

**Demo seeding follows M4's dataset and never overwrites (DEV-008).** `manage.py seed-demo` reads
`data/sample_farmers.json`, validating every record and skipping invalid ones. A non-demo account
is never touched and never receives a plot; a demo account whose DS differs from the dataset keeps
its own DS; every conflict is printed for the operator. The phone-02 KAL-AGA mapping follows the
dataset's own instruction to M2.

**`catalog.py` caches its choice for the process lifetime (known, P2).** Correct for a fixed
deployment configuration, but a `crops.json` refresh needs a restart, and a malformed catalog is
masked by the labelled snapshot rather than surfaced. Reported, not refactored.

**One risk boundary; unknown is never green (DEV-009, DEV-012).** `risk.py` is the only source of
`risk_pct / risk_level / hazard / eta_hours / risk_status` for weather, dashboard, rescue plans and
automatic alerts. Inputs: 72 h Open-Meteo forecast and the mean rainfall of the current month over
ten complete years. Missing inputs give `unavailable`, data older than six hours `stale`; neither
is scored or counted as green. The value is a prototype index, not a calibrated probability. Open
interpretation questions are listed on each assessment (`ambiguities`), and where one would change
an automatic alert, `auto_alert_blocked` stops it.

**Simulation is designated, separate, and cannot send (DEV-009).** `demo_simulations` (migration
015) is the only state the flood demo owns; reset only marks it ended. Simulated risk appears in a
separate `simulated_risk` block on demo officers' dashboards, never in live risk fields and never on
the public weather endpoint. The simulation calls no dispatch; officers send prefilled text through
the ordinary alerts route, which is a dry run in DEMO_MODE. A scenario not labelled demo data, or
whose colours contradict the approved bands, is refused.

**Supply-demand rules (DEV-009, DEV-012).** Salvage is triggered strictly when
`surplus_pct > 20` (ratified). The deficit side (-10 %) and nearest-surplus matching are still M4
proposals and labelled so. Exact fractions at both boundaries; distance is straight-line between DS
centroids, never road distance.

**Additive dashboard keys follow M4's fixture (DEV-009).** `ds_markers`, `relief_queue`,
`impact_totals` and `sms_stats` use `data/mock/dashboard.json` names with real or null values.
Other divisions' farmer counts are null. `crop_balance` is omitted: M4's two files define it
differently (QA009-C13).

**Automatic alerts are off by default (DEV-012).** `AUTO_ALERTS_ENABLED=1` starts one loop in the
single API process; `manage auto-alert-cycle` runs one cycle on demand. Dispatch reuses
`sms.dispatch` and is attributed to the DS's officer. See `backend/docs/DEPLOYMENT.md`.

**A damage report is saved before triage, and triage never invents urgency (DEV-010).** The report
is committed as `pending` and the connection closed before `nova_ai.triage` is called. A failure,
cache miss or invalid result is stored as `unavailable` with null urgency and score. The relief
queue orders HIGH, unassessed, MEDIUM, LOW, so an unassessed report is never treated as low. Triage
is decision support for the officer, not an allocation decision.

**Crop Explorer labels what it knows (DEV-010).** `POST /api/crop-explorer` takes `crop_name`
(`query` is an accepted alias; conflicting values are rejected). A fallback is never `verified`, and
`verification_basis` says why. `POST /api/crop-explore` is a hidden compatibility alias for the path
the current frontend calls; remove it once M3 uses the canonical path.

**SMS replies credit no impact (DEV-010).** "1" is only an acknowledgement because a reply names no
issued task. "2" opens one detail-less damage report per farmer per 24 h.

---

## Session Continuity

Before starting any new Claude Code or Codex session on this backend, read these files in order:

1. Root `CLAUDE.md`
2. This file (`backend/WORKSPACE.md`)
3. `docs/api_contract.md`
4. **`backend/docs/qa/DEV013_FINAL_BACKEND_ACCEPTANCE.md`** — current verdict, Core-16 matrix,
   blockers, commit set (**start here**); `DEV012_FINAL_ACCEPTANCE.md` for the ratified rules and
   open clarifications; `DEV010_TEST3_PROCEDURE.md` for the real-SMS test;
   `DEV010_FINAL_REPORT.md` and `DEV009_BACKEND_COMPLETION.md` — earlier phases
5. `backend/docs/qa/DEV008_FINAL_DAY2_ACCEPTANCE.md` — QA-007 defect closure and safety gate
6. `backend/docs/DEPLOYMENT.md` — Cloud Run, persistence, scheduler and configuration needs
7. `backend/docs/progress/DEV007_LOG.md` — gap tracking, blockers, module status
8. `backend/docs/qa/DEV007_CODEX_REVIEW.md` — the independent review DEV-008 answers
9. `backend/docs/DEV006_PLAN.md` and `backend/docs/progress/DEV006_LOG.md` — historical

Actual QA evidence is stored under `backend/docs/qa/` as it accumulates.

Shared documents, root CLAUDE.md and api_contract.md remain authoritative over DEV006_PLAN.md on any point of conflict.
