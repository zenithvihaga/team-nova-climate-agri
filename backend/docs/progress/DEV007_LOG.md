# DEV-007 / Day 2 Progress Log

**Owner:** Member 2 — Backend (`feature/fullstack-app`)
**Last updated:** 2026-12-07 (superseded by DEV-008; see the DEV-008 addendum below)

> **DEV-008 addendum (2026-12-07, authoritative).** All five QA-007 P0/P1 defect
> groups described in the QA addendum below are now **corrected and tested**,
> together with the seeding-contamination finding.
>
> Current regression: **372 passed, 0 failed, 0 skipped, exit 0 (84.70 s)** with
> the pinned M1 (`ab0f6cb`) and M4 (`9aa2e97`) packages, so both formerly skipped
> integration tests execute. Runtime HTTP verification: **33/33** checks against a
> live uvicorn server, including the original exploit (422, impact 0) and a
> re-anchored cached forecast.
>
> **Breaking change:** `POST /api/todo-complete` now takes `{task_id}` only;
> `action` and `acres` are derived server-side from the issued task and the plot
> record. M3 must read `task_id` from `GET /api/todos/{plot_id}`. This is
> coordination item **QA007-C09** and is the most urgent message to send.
>
> Still blocked externally and deliberately not built: Universal Crop Explorer and
> AI triage (no such function in `nova_ai` at `ab0f6cb`), plain-language risk
> alerts (B-1, no approved formula), 72-hour rescue plans (dataset now exists but
> is `needs_expert_review` with keys marked proposed).
>
> Full evidence, defect-closure matrix and coordination register:
> **`backend/docs/qa/DEV008_FINAL_DAY2_ACCEPTANCE.md`**.

**Independent QA-007 addendum (2026-12-07):** See backend/docs/qa/DEV007_CODEX_REVIEW.md. The 283 passed/2 skipped and 3 ms health latency below remain historical developer reports. Codex verified latest remote M1 ab0f6cba271789a929599b2c97738e71d54d5d60 and M4 9aa2e973b147d570319428980a50ad659d1610e2, then ran the current uncommitted backend with pinned exports: **285 passed, 0 failed, 0 skipped, 2 warnings (51.39 s)**. Independent one-worker loopback showed no AI-induced health delay relative to its own baseline, although absolute latency was 249.8–310.1 ms rather than the developer's 3 ms figure. Acceptance is **FAIL** for complete Day 2: a 1-acre plot accepted two invented 999-acre completions and credited 1,998 acres; malformed AI string spray_now='false' became true; unsafe-rain treatment text still said to spray; stale cache gave a false safe-now; demo seed could attach plots to a production user. Latest M4 has **24** sample farmers, five rescue plans and supply data; phone 02 still conflicts with backend seeding. No production source or persistent test was changed. **Day 3: proceed only with isolated unrelated development, not real SMS or release acceptance.**
**Full evidence:** `backend/docs/qa/DEV007_DAY2_IMPLEMENTATION.md`

---

## Current phase

**DEV-008 complete; final checkpoint gate passed (CHECKPOINT READY).** The five
QA-007 P0/P1 defect groups are corrected, the six final safety invariants are
confirmed, one further backend-owned defect found during the gate (a `rain_warning`
leak that could contradict the Rain Guard) is fixed, and the
repository quality audit is done, and developer acceptance is given per workflow
in `DEV008_FINAL_DAY2_ACCEPTANCE.md` §12 and §15. Independent Codex re-verification is
**materially necessary**: the corrections are safety-critical and were tested by
their own author.

Historical DEV-007 position, retained as evidence: Stage A and Stages B, C, E
complete and developer tested; Stage D partial; **283 passed, 2 skipped, 0 failed
(125.36 s)** on `backend/.venv/Scripts/python.exe` (Python 3.11.9).

No git operation performed in either phase.

---

## Stage results

| Stage | Scope | Result |
|---|---|---|
| A | Capacity lifetime (G-9), live daily expiry, Rain Guard authority, crop catalog, malformed AI output | **COMPLETE** — all 5 Priority-A review defects fixed |
| B | Farmer registration, multi-plot, demo seeding | **COMPLETE** |
| C | Smart To-Do, Impact aggregation, plot-linked completion | **COMPLETE** |
| D | Plant Doctor, Soil Vision | **COMPLETE (hardened)** |
| D | Crop Explorer, risk alerts | **BLOCKED** — no M1 function / no approved formula |
| E | Damage report location + photo | **COMPLETE** |
| E | AI triage, rescue plan | **BLOCKED** — no M1 function / no M4 dataset |
| F | Integration, regression, self-review | **COMPLETE** |

### DEV-008 module status

| Module | Status |
|---|---|
| Server-issued task identity (`tasks.py`, migration 012) | **Developer tested** |
| Strict AI output validation + Rain Guard step suppression | **Developer tested** |
| Serving-time forecast re-anchoring | **Developer tested** |
| Canonical phone identity (`phone.py`, migration 014) | **Developer tested** |
| SMS eligibility gate (migration 013, `SMS_REAL_SEND_APPROVED`) | **Developer tested** |
| Dataset-driven, conflict-aware demo seeding | **Developer tested** |
| Shared Rain Guard evaluation (`rain_guard.py`) | **Developer tested** |
| Crop Explorer / AI triage / risk alerts / rescue plans | **Blocked** |
| Independent acceptance of all of the above | **Awaiting independent review** |

---

## Gap status after DEV-007 (DEV-008 updates marked)

| ID | Sev | Description | Status |
|---|---|---|---|
| G-1 | Critical | Weather fallback / hourly gaps / daily expiry | **FIXED** — live path corrected in Stage A; verified against real Open-Meteo |
| G-2 | High | Async AI routes block the event loop | **FIXED + RUNTIME VERIFIED** — `/health` 3.0 ms max under 12 concurrent requests |
| G-3 | High | Unknown crop 500 / catalog could disable validation | **FIXED** — deterministic 422 via approved snapshot; malformed AI output contained |
| G-4 | High | AI provenance not verifiable | **OPEN** — M1 + additive-field approval (coordination 9.8 / L-6) |
| G-5 | High | Demo AI cache not demonstrated | **OPEN** — M1 |
| G-6 | Medium | Config drift; M1 dotenv isolation | **PARTIAL** — backend side done; M1 isolation still open |
| G-7 | Medium | Mock shapes vs real API | **OPEN** — M3 (L-7) |
| G-8 | Medium | No production farmer path | **OPEN by design** — registration is demo-only and fail-closed; needs B-2 |
| G-9 | Medium | AI admission capacity released early | **FIXED** — permit tied to task lifetime; `BoundedSemaphore` |
| G-10 | Low | Relative path defaults | **FIXED** (DEV-006 Stage C) |
| G-11 | Medium | Test coverage gaps | **CLOSED (DEV-008)** — 372 tests, 0 skipped; trilingual suppression covered; provenance still blocked on M1 |
| G-15 | **Critical** | Impact credit forgeable (QA-007 P0-A) | **FIXED (DEV-008)** — server-issued task identity; exploit reproduced and closed |
| G-16 | **Critical** | Malformed AI boolean / contradictory spray text (QA-007 P0-B) | **FIXED (DEV-008)** — strict typing; AI steps suppressed whenever the guard blocks spraying |
| G-17 | High | Stale cache cleared spraying from past hours (QA-007 P1-C) | **FIXED (DEV-008)** — every serving path re-anchored to the current Colombo hour |
| G-18 | High | Duplicate registration by phone format; fixed lines accepted (QA-007 P1-D) | **FIXED (DEV-008)** — canonical E.164 at every boundary; migration 014 |
| G-19 | High | Placeholder number selectable for real SMS; seed touched a production account (QA-007 P1-E) | **FIXED (DEV-008)** — two gates, per-recipient eligibility, conflict-aware seeding |
| G-12 | Medium | 46.0 vs 46.2 vs 46.25 CO2e | **VALUE AGREES (46.2)**; prose diverges — TDR-001, M4 docs fix only |
| G-13 | Medium | LABELS.md `rice` vs `paddy` | **OPEN** — M4 |
| G-14 | Low | Fetch script deletes before fetching | **OPEN** — M4 |

---

## Blockers

| ID | Description | Required action |
|---|---|---|
| B-1 | Risk/ETA formula unapproved | Blocks `explain_risk` integration and any `risk_pct` value. Backend returns `null` + `formula_pending_approval`. |
| B-2 | Real SMS / production identity path | Blocks verified farmer registration and real SMS. Registration is demo-only until resolved. |
| B-3 | **New** — M1 has no crop-explorer or triage function | Blocks those two features entirely (coordination 9.1, 9.3). |
| B-4 | M4 rescue-plan dataset — **data now exists, contract does not** | `rescue_plans.json` v1.1 holds 5 plans, but `review_status = needs_expert_review` and `meta.assumed_keys` marks the field set proposed. Still blocks `GET /api/rescue-plan/{ds_id}` (QA007-C07). |
| B-5 | No approved agronomic task catalogue | Limits Smart To-Do to the two approved deferral actions (QA007-C10). |
| B-6 | **New (DEV-008)** — no approved task repeat/recurrence policy | Each (farmer, plot, action) is creditable once, so a genuine second deferral cannot be credited (QA007-C01). |
| B-7 | **New (DEV-008)** — no approved phone-verification or SMS-consent flow | `phone_verified_at` / `sms_consent_at` exist but nothing sets them, so real delivery reaches nobody (QA007-C05). |

---

## Endpoint inventory (14 live, plus /health)

8 locked and unchanged in contract:
`POST /api/auth/officer-claim`, `POST /api/auth/login`, `GET /api/weather/{ds_id}`,
`POST /api/crop-plan`, `POST /api/plant-doctor`, `POST /api/alerts/send`,
`POST /api/damage-report`, `GET /api/officer/dashboard`

1 locked route with a **DEV-008 breaking change** (QA007-C09):
`POST /api/todo-complete` — body is now `{"task_id": <int>}`; `action`, `acres`
and `plot_id` are rejected and derived server-side.

5 additive support routes (not yet in `docs/api_contract.md`, which M4 owns):
`POST /api/auth/farmer-register`, `GET /api/plots`, `POST /api/plots`,
`GET /api/todos/{plot_id}`, `GET /api/impact/me`

---

## Next authorized step

Await explicit authorization to stage and commit the 44-file backend checkpoint
(see `DEV008_FINAL_DAY2_ACCEPTANCE.md` §15.4), then independent Codex
re-verification of **DEV-008**, prioritised in §14. Day 3 work (SMS scheduler, flood
simulation, bonus features, deployment) is **not** authorized and was not started.

Send first, before anything else: **QA007-C09** — M3 cannot call
`POST /api/todo-complete` until it sends `task_id`.

Priority coordination, time-sensitive first:
1. M1 — crop-explorer / triage existence, provenance, dotenv isolation, demo cache
2. Technical Lead — risk formula (B-1), photo retention, contract ownership of 5 routes
3. M4 — rescue dataset, fallback refresh, TDR-001 prose, LABELS.md

---

## DEV-009 addendum (2026-12-07)

Remaining independently achievable backend work completed; full record in
`backend/docs/qa/DEV009_BACKEND_COMPLETION.md`.

* New modules: `datasets`, `risk`, `crop_balance`, `rescue_plans`,
  `flood_simulation`, `dashboard`, `auto_alerts`, `routes/officer`, `routes/demo`;
  migration 015 `demo_simulations`; 5 new routes (19 `/api` operations total).
* Tests: 372 -> **466 passed, 0 failed, 0 skipped**; 51/51 loopback HTTP checks;
  10/10 safety mutations killed.
* Still blocked: B-1 risk formula, B-3 explorer/triage, B-4 rescue review,
  B-6, B-7, QA007-C11 two-way SMS, GN targeting. New coordination QA009-C13..C16.
* Not committed. Next step requires authorisation: checkpoint commit, then
  cross-layer integration.
