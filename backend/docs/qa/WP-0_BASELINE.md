# DEV-006 WP-0 integrated baseline — 2026-12-07

**Verdict: FAIL for integrated demo readiness; PASS for baseline verification.** No production or persistent test code was changed. The tests below used the existing Python 3.11.9 environment, temporary Git archive exports, temporary SQLite databases, cache mode, demo identities, SMS dry-run, disabled officer invitations, and cleared Gemini/Twilio credentials. A random temporary JWT key was generated without printing it. No real Gemini or Twilio call was made.

## Revisions and isolation

| Tree | Exact revision | Test location |
|---|---|---|
| Standalone feature/fullstack-app | `4a5eaa0` | unique `%TEMP%/nova_wp0_*/standalone` archive |
| Integrated dev | `35cd851` | unique `%TEMP%/nova_wp0_*/integrated` complete archive |
| M1 in integrated dev | `9a2fd84` | `integrated/ai/` |
| M4 in integrated dev | `dc3df92` | `integrated/data/` |

Import checks resolved `backend` and `nova_ai` inside the integrated export. After a read-only `git fetch origin`, `origin/dev` and M1 remained at those revisions; M4 tracking advanced to `07d7eb2`. The latter is **not** part of the pinned dev tree tested here.

## Test evidence

| Run | Working directory and command | Exit | Actual result |
|---|---|---:|---|
| Dependency check | project root, `backend/.venv/Scripts/python.exe -m pip check` | 0 | No broken requirements |
| Standalone backend | standalone export, `python -m pytest backend/tests -q --tb=short` using project venv | 0 | 174 passed, 1 skipped, 2 warnings, 33.47 s |
| Integrated backend | complete dev export, same command with `NOVA_AI_TEST_PATH` and `NOVA_AI_TEST_DATA` set to exported paths | 0 | 175 passed, 2 warnings, 36.46 s |
| M1 offline | complete dev export, `python -m pytest ai -q --tb=short` | 0 | 96 passed, 2.01 s |
| M4 validator | complete dev export, `python data/scripts/validate_data.py` | 0 | PASS, 18 JSON files, 4 `needs_check` soil-zone warnings |

The standalone skip is the gated real `nova_ai` integration test; it ran in the integrated suite. The warnings were Starlette/AnyIO deprecation and a deliberately short HS512 test key. The previous 174/1 and 175-pass reports are reproduced for these exact revisions.

## Loopback HTTP and defect investigations

An isolated Uvicorn process used a temporary harness that replaced Open-Meteo forecast calls with an immediate offline error. The harness and server were stopped; no external provider was contacted. `init-db` and `seed-demo` succeeded with a temporary database. `/health`, `/docs`, and `/openapi.json` each returned 200; demo login returned 200; farmer access to the officer dashboard returned 403. The first smoke attempt failed before startup because its synthetic JWT secret lacked variety; it was corrected to a random key and the second isolated attempt succeeded. No production configuration was changed.

| ID | Evidence | Result |
|---|---|---|
| G-1 weather fallback | `GET /api/weather/KAL-BUL` with provider forced offline returned HTTP 503 / `SERVICE_UNAVAILABLE`. All 12 actual dev fallback files exist, but `weather_service._load_fallback_file` accepted 0/12 because each lacks `hourly_72h`; see `backend/weather_service.py:447-466`. No warm in-memory cache was present. | **REPRODUCED** |
| G-2 event-loop blocking | Real loopback HTTP with a temporary deterministic 2 s `ai_adapter.diagnose` stub. Three baseline `/health` measurements rounded to 0 ms; while Plant Doctor was active, three measurements were 2984, 0, 0 ms. Plant Doctor returned 200. This demonstrates a delayed request on this single Uvicorn worker, not a claim about every worker; see `backend/routes/ai_features.py:68-109`. | **REPRODUCED** |
| G-3 unsupported crop | Real M1 package in cache mode, synthetic farmer token, M4 `leaf_01.jpg`, `crop=mango`: HTTP 500 / `INTERNAL_ERROR`; see `backend/routes/ai_features.py:68-109` and `backend/ai_adapter.py`. A preliminary 8 s client attempt timed out; a 45 s bounded retry returned 500. | **REPRODUCED** |

Crop Plan over loopback, a bounded public live Open-Meteo request, all manual scenarios, AI cache provenance, model drift and the newer M4-only revision were not independently exercised in WP-0. The runtime G-1 result is forced-offline; it is not a live-weather result. Temporary database and archive artifacts are outside the working tree.

## Acceptance implications

The investigation gate is met, but the backend **fails demo reliability acceptance** because G-1 and G-3 produce server errors and G-2 delays concurrent requests. Do not start WP-1 through WP-8 without separate authorization. Risk/ETA remains a partially specified product decision; no formula was invented. Real SMS proof remains separately authorized work.
