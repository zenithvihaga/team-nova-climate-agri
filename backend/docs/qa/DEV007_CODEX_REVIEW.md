# QA-007 — Independent backend acceptance and M4 coordination review

**2026-12-07, Asia/Colombo. Overall verdict: FAIL for complete DEV-006/007 acceptance; PARTIAL implementation.** No production source or persistent test was changed. The 44 backend Python files had identical SHA-256 hashes before and after QA (temporary before/after inventories, zero differences).

## Source state and controls

Backend: feature/fullstack-app at HEAD 4a5eaa0dac8c63f8a90565419d1d82edd91563e3 **plus current uncommitted source and tests**. Read-only remote verification established latest M1 feature/ai-agents **ab0f6cba271789a929599b2c97738e71d54d5d60** and M4 feature/data-qa-pitch **9aa2e973b147d570319428980a50ad659d1610e2**. Isolated exports are in %TEMP%/nova_qa007_codex/m1_latest/ai and m4_latest/data. Tests imported backend.main and backend.db from this working tree, and nova_ai from the pinned M1 export. M1 changed client/config/tests and later prompts/smoke since previous pin 9a2fd84. M4 added farmer, rescue, supply, flood data and validator and subsequently expanded them since pin 01063d2. No backend snapshot was substituted.

The sandboxed venv launch failed with a misleading missing-Python message; scoped execution outside the sandbox worked and reported Python 3.11.9. No Python install or venv recreation occurred. The final suite used a cryptographically random 48-byte process JWT secret, NOVA_SKIP_DOTENV=1, AI_MODE=cache, SMS_DRY_RUN=1, DEMO_MODE=1, empty Gemini/Twilio credentials, GOOGLE_GENAI_USE_VERTEXAI=0, pinned paths and temporary DBs. Independent probes used local stubs and mocked SMS delivery. No live Gemini, Open-Meteo, Twilio, real SMS, or verification message was sent.

## Actual execution

| Check | Actual result |
|---|---|
| Final full suite: backend/.venv/Scripts/python.exe -m pytest backend/tests -q -ra --tb=short, repository cwd, latest pins | **Exit 0; 285 passed, 0 failed, 0 skipped, 2 warnings; pytest 51.39 s, stopwatch 52.79 s.** Both formerly gated M1 cache and 12-file M4 integration tests ran. Warnings: Starlette/AnyIO deprecated BlockingPortal alias and test HS512 key shorter than SHA512 recommendation. |
| Earlier local-ref run, superseded by final pins | Exit 0, 285 passed, 0 skipped, 2 warnings, 57.49 s. Initial temporary-cwd collection failed exit 2 on a nonexistent Octave path; repository-cwd retry passed. |
| One-worker loopback Uvicorn, deterministic 2 s AI stub | Exit 0. Registration 201, Plant Doctor 200. Five baseline health calls 252.2–287.1 ms; five while AI ran 249.8–310.1 ms. No observed AI-induced delay. The developer's absolute 3 ms claim was not reproduced with this fresh-connection client; the prior WP-0 2984 ms used another harness, so absolute figures are not directly comparable. Server stopped. |
| Independent TestClient, disposable DB | Exit 0. Registration 201, exact duplicate 409, plot 201 with JWT DS, cross-farmer To-Do 404, damage JSON 201. **Two arbitrary invented actions at 999 acres each on a 1-acre plot returned 200; Impact credited 1,998 acres and 92,307.6 kg CO2e.** Different payload under one idempotency key replayed old action without conflict. Local, international and bare country-code variants created separate accounts. |
| Direct AI/weather | Exit 0. Eight running futures retained eight permits after caller timeouts; ninth overloaded; permits recovered on completion; submit failure returned its permit. Current M1 exports diagnose, plan_from_soil and explain_risk, but no explore_crop or triage. Backend GEMINI_MODEL sentinel propagated; cache mode and empty key confirmed. Live parser accepted Colombo +05:30, excluded yesterday, and rejected gap, duplicate, late start and wrong units. |
| Migration/AI safety probe, disposable DB | Exit 0. Upgrading from schema 007 preserved user and todo; rerun idempotent; 008–011 present; foreign_key_check empty. **Demo seed attached a plot to a pre-existing production account** with seed phone 02. Unsafe rain forced spray_now false but retained “Spray now despite the rain” as a treatment step. Under dry weather, malformed AI spray_now string “false” produced **spray_now true**; invalid confidence was coerced to zero in a 200 response. |
| Stale cache probe | Exit 0. Three-hour-old cached forecast was labelled stale but past safe hours 13–15 made spray_window_48h.is_safe_now true while the actual 16:00 Colombo hour had 80% rain probability. Expired daily entry remained. |
| SMS/DB probe | Exit 0. Fake Twilio received only the same-DS production placeholder phone; demo and cross-DS phones excluded; cooldown enforced. Users table has no consent or phone-verification columns. Injected migration failure rolled back table and marker. No real send. |
| Latest M4 validator | Exit 0; 24 JSON files, 9 warnings: four unchecked soil zones, two insufficient demo soil budgets, CO2e methodology needs_check, and two code cross-checks skipped because standalone M4 export lacks backend/impact.py. Direct factor comparison below covers those. |

The developer's 283 passed/2 skipped reconciles to **285 collected cases** with M1 and M4 opt-in integration paths set; in the final run both executed and there were no skips. The developer's twelve HTTP workflows were not all replayed independently; this review directly exercised the listed HTTP paths and the complete integrated suite. Passing tests do not prove untested safety invariants.

## Acceptance and DEV-006 defect resolution

| Area | Verdict | Evidence |
|---|---|---|
| A. DEV-006 stabilization | **PARTIAL** | G-9 permit lifetime, G-2 responsiveness, live daily filtering, crop snapshot and Colombo conversion verified; stale cache and AI safety output fail. |
| B. DEV-007 Day 2 | **FAIL** | Registration/plots/To-Do generation/damage function, but task completion and Impact are forgeable. Explorer, triage and rescue route incomplete. |
| C. Security/data integrity | **FAIL** | P0 impact and AI advice, P1 phone/seed defects. JWT role/DS and tested migrations pass. |
| D. M1/M4 integration | **PARTIAL** | Formerly skipped tests pass in cache mode; no packaged M1 cache or live proof; M4 fallback stale. |
| E. API compatibility | **PARTIAL** | Nine locked routes remain; five additive operations and 409/new fields lack shared-contract approval. |
| F. Regression | **PASS** execution, **PARTIAL** acceptance coverage | 285/0/0, two warnings, adversarial defects outside suite. |
| G. SMS/geography | **PARTIAL** | JWT DS, role, demo, dry-run and cooldown hold; production eligibility lacks consent/ownership. |
| H. M4 findings | **PARTIAL** | Phone 02 mismatch confirmed; latest dataset has 24 rather than 15 farmers; rescue/supply now exist. |
| I. Day 3 readiness | **PARTIAL** | Unrelated isolated development can proceed; real SMS/automation and Day 2 acceptance cannot. |

| DEV-006 item | Verified disposition |
|---|---|
| G-1 gaps, late start, UTC half hour, live daily | Parser checks pass; all real fallback files still stale/no hourly; stale in-memory cache can falsely report safe now. |
| G-2 event-loop block | One-worker slow-AI loopback caused no measurable health delay relative to its own baseline. |
| G-3 crop/input | CORE_CROP_IDS equals latest M4 five IDs (carrot, chilli, paddy, potato, tomato); mango 422 in suite. Malformed string boolean can still authorize spraying. |
| G-4/G-5 provenance/cache | Open. Latest M1 has no packaged nova_ai/cache directory. AI_MODE=cache integration used generic fallback, neither recorded cache nor live Gemini. is_fallback is not proof of origin. |
| G-6/G-10 config/paths | Model push verified; absolute defaults previously verified. Latest M1 config still calls load_dotenv at import regardless of NOVA_SKIP_DOTENV. |
| G-9 admission | Verified bound: **eight submitted running/queued futures**, four workers, permits held until future completion/cancellation. Nonblocking admission, controlled overload; no waiting queue. |

## Confirmed defects and positive limits

1. **P0 Impact fabrication** — routes/features.py todo_complete accepts client action and acres after checking only plot ownership. There is no issued task identity, supported-action validation, plot-acreage derivation or completion lifecycle. No idempotency key permits unlimited repeats; a reused key with different payload silently returns the first row. routes/todos.py aggregates these rows faithfully, so Rule 4 coefficients including 46.2 amplify the fraud. Transactional insertion does not make an action legitimate. Blocks Impact Counter and external impact claims.
2. **P0 AI safety response** — routes/ai_features.py correctly overrides the AI boolean when backend Rain Guard is active, but forwards contradictory treatment text. bool('false') becomes true in dry weather. Invalid confidence silently becomes 0, while malformed plan costs/suitability can become zero in a 200 response. Strict schema validation and deterministic unsafe-weather text are needed; clamping untrusted data can make it look authoritative.
3. **P1 stale weather** — weather_service.py returns cached/stale hourly and daily arrays without re-anchoring to current Colombo hour. A realistic 3-hour stale fixture reported is_safe_now true from past hours despite current 80% rain. Expired daily dates survive across the cache boundary. The serving source label stale was honest; safety interpretation was not.
4. **P1 phone identity** — routes/auth.py uses a broad 9–15 digit regex and exact-string persistence/login. It accepts fixed line 011..., foreign +1..., bare 94... and duplicate renderings of one mobile. [TRCSL's national numbering manual](https://www.trc.gov.lk/content/files/numbering/numberingmanual.pdf) specifies ten-digit national numbers and reserves 07 for cellular mobile. Canonical +94 E.164 should accept valid local/international mobile formats without hard-coding carriers. Number format does not prove ownership, consent or SMS delivery eligibility. Demo-only registration still fails closed outside DEMO_MODE.
5. **P1 seeding contamination/M4 mismatch** — manage.py assigns +94700000002 to KAL-BUL; latest M4 assigns it KAL-AGA. INSERT OR IGNORE preserves an existing phone, then adds plots to any matching account, even a production one; reproduced. Repeated seeding is count-idempotent but not identity-safe. Choose mapping with M4/Lead and reject conflicts without overwriting users.
6. **P1 production SMS eligibility, rollout gated** — sms.py filters by officer DS and is_demo, reserves cooldown atomically and defaults to dry-run. It does not store/check consent or verified ownership. A fake production user with a placeholder number was selected for mocked real delivery. Preserve dry-run until an approved eligible-recipient state exists. Synthetic numbers are placeholders, not proven unassigned.

Positive bounds: plot API enforces owned reads, supported crop, finite positive acreage <=1000, max 50 and unique (user_id,name); suite exercises concurrent duplicate creation. Migrations 008 plots, 009 nullable todo plot link, 010 optional user name and 011 location/photo metadata preserve old records, pass FK checks and rollback on injected failure. Smart To-Do emits only two Rain Guard deferrals with complete 48-hour evidence; unavailable weather emits no tasks. Damage JSON/multipart persists farmer DS, validates coordinates/upload and stores SHA-256/MIME/length, **not bytes**. assessment_status remains not_requested; metadata alone cannot later support visual triage. Risk scores/ETA remain null rather than invented. A richer task catalogue and photo retention need approved scope.

Maintainability note: backend/catalog.py caches the first dataset/snapshot choice for the process lifetime and catches every parse/read exception before falling back to the labelled snapshot. This is safe for a fixed deployment configuration and prevents mango reaching M1, but a runtime dataset refresh would require an explicit cache reset/restart and malformed catalogs could otherwise be masked by the snapshot. This is P2 operational documentation, not a reason for a broad refactor.

## Latest M4 verification

| Dataset | Actual latest state and decision |
|---|---|
| sample_farmers.json | **24 unique phones** +94700000001–24, two in each valid DS, no duplicates; all file consent_sms fields true. Phone 02 is KAL-AGA. Backend seeds only four hard-coded phones and does not import consent; no proof placeholders are unassigned or owned. Structurally valid demo data, not yet approved as single source of truth. |
| rescue_plans.json | **Five** flood/drought/disease/heavy-rain plans, each with five phases and si/ta/en fallback alerts. review_status=needs_expert_review, team-written guidance, no backend route or approved risk trigger. Prior “dataset missing” dependency is resolved; expert review and interface are not. |
| supply_demand.json | 22 entries, 12 DS, five approved crops; checked balance arithmetic had zero mismatches. demo_data=true and yield_basis=assumption. No backend consumer, salvage matcher or dashboard integration; Day 3 synthetic input, not real market evidence. |
| impact_factors.json | 4000 L, 15 kg, Rs 4500, 2.5 kWh, 46.2 kg CO2e match Rule 4/backend. Prose “~1 kg” electricity implies 0.4 kg/kWh and 46.0 total; code uses 0.5, 46.25 rounded by Python ties-to-even to 46.2. TDR-001 remains a methodology/prose decision; QA did not change approved value. |
| twelve fallback files | All fetched 2026-12-06T14:24:52.694066+00:00, current time 2026-12-06T19:45 Colombo, no hourly array or units block. Schema test passes but operational six-hour freshness fails on Dec 7. No fabricated timestamps or hourly values used. |

## API inventory, mandatory coverage and score

Exactly **14** implemented /api method/path operations. Nine locked: POST /api/auth/officer-claim, POST /api/auth/login, GET /api/weather/{ds_id}, POST /api/crop-plan, POST /api/plant-doctor, POST /api/todo-complete, POST /api/alerts/send, POST /api/damage-report, GET /api/officer/dashboard. Five additive: POST /api/auth/farmer-register, GET /api/plots, POST /api/plots, GET /api/todos/{plot_id}, GET /api/impact/me. /health is an additional operational route. Locked envelopes and snake_case hold in tested paths; 409 duplicates and additive schemas need contract-owner reconciliation. No inbound SMS, crop explorer, rescue, supply/demand, AI triage or auto-alert operation exists.

The authoritative Document 00/Core 16 list is still absent from the repository. The following **14 provisional backend capability groups** trace the README and this review; they cannot certify the exact official mandatory list. Equal weights: PASS=1, PARTIAL=0.5, FAIL/BLOCKED=0. This is an acceptance score, not test coverage or implementation percentage.

| # | Capability | State |
|---:|---|---|
| 1 | Zone-locked auth, registration, login | PARTIAL: phone identity |
| 2 | Live/history weather, risk/ETA | PARTIAL: risk/ETA null pending formula |
| 3 | 48-hour spray window | FAIL: stale cache |
| 4 | Rain-safe Plant Doctor | FAIL: malformed boolean/text |
| 5 | Soil photo/crop plan | PARTIAL: generic fallback, coercion |
| 6 | Universal Crop Explorer | BLOCKED: no M1 function |
| 7 | Multi-plot | PASS |
| 8 | Smart To-Do generation/completion | FAIL: completion forgeable |
| 9 | Impact Counter | FAIL: inflated totals |
| 10 | SOS/damage | PARTIAL: photo/triage scope |
| 11 | 72-hour rescue | BLOCKED: review/route |
| 12 | Officer dashboard/relief triage | PARTIAL: dashboard works, triage absent |
| 13 | Geo SMS/automatic/reply | PARTIAL: manual dry-run only |
| 14 | Crop balance/flood simulation | BLOCKED: backend feature absent |

**Acceptance score: 1 PASS + 6 PARTIAL = 4/14 = 28.6%.** Confirm the real mandatory mapping before treating this as a delivery percentage. Neither 285 passing tests nor 14 operations proves full core completion.

## SMS and Day 3 boundary

Manual dispatch has officer JWT DS, role, demo, dry-run and cooldown protections. Risk threshold is configuration only: no approved deterministic risk/ETA method, scheduler, source/freshness rule, consent state or automatic dispatch exists. No inbound webhook, signature check, replay store, alert correlation, Reply 1 completion, Reply 2 assistance or dashboard reply queue exists. [Twilio's current Sri Lanka SMS guideline](https://www.twilio.com/en-us/guidelines/lk/sms) states two-way SMS support **No**. A Twilio-only reply flow should not be promised; verify another provider or approve clearly labelled simulation. Automatic and reply flows are planned Day 3 work, not regressions in implemented Day 2 routes. Never send real alerts from stale, simulated or unverified weather.

## Consolidated corrective plan for Claude Code — recommendation only

| Category | Practical correction, affected modules, regression and acceptance |
|---|---|
| **A P0 impact** | Technical Lead approves task identity/repeat window. M2 uses server-issued task state and derives action/plot/acreage in routes/features.py, routes/todos.py, todo_rules.py and a migration if needed. Keep legacy shape only via explicit contract decision, without unverified credit. Test invented action/999 acres, no-key repeats, cross-plot, concurrent same task, mismatched idempotency key and aggregates. No unearned row contributes impact. |
| **A P0 AI safety** | Strictly validate M1 fields/types/ranges before 200; require real bool and finite values. When guard active/unknown, suppress AI steps that could advise spraying and issue deterministic caution. Test string false, NaN/inf, missing fields, unsafe trilingual text. No unsafe 200 or leaked 500. M1/Lead agree response and language policy. |
| **A P1 weather cache** | Revalidate/trim hourly and daily on every cache/stale read; require 48 contiguous future hours and current-hour alignment; no stale safety clearance without approved freshness rule. In weather_service.py test safe past/current rain, midnight, short window and missing rain. |
| **A P1 identity/seed** | Normalize valid Sri Lankan mobile to +94 at all auth/seed boundaries; migrate duplicate formats conflict-aware. In manage.py seed only matching demo farmer/DS/provenance; report conflicts. Test existing production phone, M4 phone 02, repeated run and login aliases. M4/Lead choose geography authority. |
| **A P1 SMS gate** | Keep real send disabled pending verified ownership, explicit consent and eligible production record; query only eligible recipients. DB/sms.py tests use fake client to prove no unverified/nonconsenting/placeholder call. Requires Lead approval. |
| **B remaining Day 2** | Add explorer/triage only after M1 callable schemas; rescue only after expert review/contract; decide photo evidence policy; expand To-Do only from approved agronomic rules. Role, failure, provenance and persistence tests required. |
| **C planned Day 3** | Approved risk formula precedes scheduler; inbound reply needs proven provider or simulation plus signature/replay/correlation; supply/flood uses labelled synthetic data and deterministic calculations. No implementation authorized in this QA. |
| **D shared dependencies** | M1 dotenv/provenance/cache; M4 genuine fallback refresh/units, impact prose, rescue review; M4/Lead additive contract and authoritative Core 16 list. Until resolved: cache mode, dry-run SMS, null risk, absent rescue/auto/reply routes. |

## TEAM COORDINATION REQUIRED

Resolved request: **rescue dataset creation**; the file now exists. Remaining and new dependencies:

| ID / owner / severity | Evidence, required action, acceptance, gate and ready-to-send message |
|---|---|
| QA007-C01 M2 + Technical Lead, **P0 new** | Invented 999-acre action twice credited 1998 acres on a 1-acre plot. Approve repeat/task identity; M2 derive credited values from issued server task. Accept: forged/repeated actions cannot increase totals. Blocks Day 2 acceptance; suppress external impact claims. **Message:** “QA-007 reproduced 1,998 credited acres from a 1-acre plot. Please approve task identity/repeat rules and server-authoritative impact credit.” |
| QA007-C02 M2 + M1, **P0 new** | String false became spray_now true; unsafe rain retained “Spray now” treatment text. Strict typed output and deterministic unsafe guidance. Accept: contradictory/malformed multilingual output fails closed. Blocks Plant Doctor acceptance; keep boolean guard false. **Message:** “Please reject malformed AI booleans and suppress contradictory spray instructions under the backend Rain Guard.” |
| QA007-C03 M2, **P1 new** | 3-hour stale cache showed safe-now from past hours despite current 80% rain. Re-anchor cache. Accept: current unsafe/short coverage never clears spray; expired daily omitted. Blocks weather safety; display stale source without safety clearance. **Message:** “Please re-anchor cached weather on every serve; QA reproduced false safe-now from past hours.” |
| QA007-C04 M2 + M4/Lead, **P1 new** | Backend phone 02 KAL-BUL vs M4 KAL-AGA; seed placed plot on production user. Choose mapping, conflict-aware seed and canonical phone. Accept: no account class/DS conflict silently changed. Blocks demo-data acceptance only; do not overwrite rows. **Message:** “Latest M4 has 24 farmers and phone 02 in KAL-AGA; backend assigns KAL-BUL and can attach demo plots to production. Please choose mapping and make seed conflict-aware.” |
| QA007-C05 Lead + M2, **P1 expanded B-2** | No consent/verification columns; mocked real send selected a production-labelled placeholder. Approve verification/consent policy and DB/send gate. Accept: no unverified, nonconsenting or placeholder recipient selected. Blocks real SMS/production registration only; maintain dry-run. **Message:** “Before real SMS, please approve and enforce verified phone ownership and consent; current query selects any matching production farmer.” |
| QA007-C06 M1, **P1/P2 existing** | Latest package lacks explore_crop/triage, ignores NOVA_SKIP_DOTENV at import, has no packaged cache/per-call source. Publish callable schemas, isolation and source/cache plan. Accept: isolated import, verifiable result source and deterministic demo cache. Blocks those AI features/demo only; use generic fallback honestly. **Message:** “Please publish explorer/triage schemas and fix dotenv isolation/provenance; latest M1 has no packaged cache artifacts.” |
| QA007-C07 M4 + expert reviewer, **P2 changed** | Five rescue plans now exist but need expert review; no route/trigger contract. Approve guidance, provenance, applicability and interface. Accept: reviewed trilingual guidance and no unapproved auto-SMS. Blocks rescue publication only; route absent. **Message:** “Rescue data exists now; please complete expert safety review and approve its field/trigger contract before backend use.” |
| QA007-C08 M4, **P2 existing** | Twelve weather files stale/no hourly/units; CO2e prose conflicts with approved 46.2. Refresh genuine observations, document units, resolve TDR-001 text. Accept: six-hour demo eligibility and sourced consistent methodology. Demo gate; keep weather unavailable/no spray, value 46.2. **Message:** “Please refresh genuine fallback observations, document units and reconcile the 0.4/0.5 grid-factor prose without silently changing 46.2.” |
| QA007-C09 M4 + Lead + M3, **P2 existing** | Contract lists nine operations, backend has five additive plus new fields/409; Core 16 list missing. Approve/version schema and scope. Accept: published 14-operation contract and mandatory checklist acknowledged by consumers. Final integration gate; no QA contract edit. **Message:** “Please approve the five Day 2 operations, additive fields/409 and provide the authoritative Core 16 list.” |
| QA007-C10 Lead + M4, **P2 existing** | Only two To-Do rules have basis; damage bytes discarded. Decide task catalogue and metadata-only sufficiency or image retention/access/deletion. Accept: approved triggers, benefits and photo policy. Feature-scope gate; keep limited tasks and not_requested triage. **Message:** “Please define approved task repeat/benefit rules and confirm whether photo metadata alone satisfies SOS/triage.” |
| QA007-C11 Lead/provider, **external Day 3 new** | Official Twilio LK guideline says two-way SMS No; no inbound route. Verify alternate provider or approve labelled simulation. Accept: demonstrated inbound capability or approved simulation plus signature/replay/correlation contract. Blocks real Reply 1/2 only; no inbound route. **Message:** “Twilio lists Sri Lanka two-way SMS as unsupported. Please confirm another inbound provider or approve an explicit simulation before Reply 1/2.” |

## Handover and scope

**Day 3 recommendation: READY for isolated non-SMS, non-safety feature development; NOT READY for Day 2 acceptance, real delivery or release/demo claiming complete core coverage.** Correct P0 impact and AI safety first. External M1/M4 dependencies should not freeze unrelated work.

Final working tree retains the original 15 modified tracked backend files (WORKSPACE.md, ai_adapter.py, config.py, constants.py, db.py, main.py, manage.py, routes/ai_features.py, routes/auth.py, routes/features.py, tests/_helpers.py, tests/test_ai_routes.py, tests/test_main.py, tests/test_weather.py, weather_service.py), the original untracked backend code/tests (catalog.py, routes/plots.py, routes/todos.py, todo_rules.py, test_ai_concurrency.py, test_damage_report_dev007.py, test_plots_todos_dev007.py, test_stabilization_dev007.py, test_weather_fallback_wp3.py), and untracked backend/docs/. This review and the DEV007 log add only QA documentation. Fetch updated remote-tracking refs only. No stage, commit, push, merge, branch switch, production/test edit, install, venv rebuild, deployment, live Gemini or real SMS occurred.
