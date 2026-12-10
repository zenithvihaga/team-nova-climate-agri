# DEV-006 / QA-WP-3 — Independent acceptance review

**Date:** 2026-12-07. **Reviewed state:** `feature/fullstack-app` at HEAD `4a5eaa0`, with existing uncommitted WP-3 backend changes. **Verdict:** WP-3 backend implementation is **not technically accepted yet** because normalized hourly gaps can pass validation and generate misleading safe-spray advice. Current M4 files being stale is a separate data-readiness issue.

## Independent results and scope

I read CLAUDE.md, backend/WORKSPACE.md, docs/api_contract.md, DEV006_LOG.md, WP-0_BASELINE.md, WP-3_IMPLEMENTATION.md, and the exact weather source/test diff. I made no production or persistent test edits. The changed existing `test_fallback_file_then_503` retains its 503 and fallback assertions; it adds a fresh timestamp so it tests the new eligibility requirement rather than weakening a check. The new WP-3 tests are supplemental.

| Check | Actual result |
|---|---|
| Focused `pytest backend/tests/test_weather.py backend/tests/test_weather_fallback_wp3.py backend/tests/test_ai_routes.py -q --tb=short` | Exit 0; 51 passed, 1 warning, 6.18 s |
| Full `pytest backend/tests -q --tb=short` with pinned M1/M4 export variables | Exit 0; 187 passed, 2 warnings, 35.27 s |
| Independent temporary synthetic boundary probes | Raw freshness 5h59 accepted, 6h01 rejected; future +4m accepted, +6m rejected; 7h-old observation rejected; wrong DS, missing/malformed rain, and unknown raw source rejected. No source file was changed. |

Tests used the existing Python 3.11 venv, `NOVA_SKIP_DOTENV=1`, `AI_MODE=cache`, `SMS_DRY_RUN=1`, no provider credentials, and temporary fixtures. The pinned M1/M4 paths came from the exact dev export recorded in WP-0. No Gemini call or SMS occurred. I did not repeat a loopback server run in this focused review; the developer's fresh timestamped loopback result is separate evidence.

## Findings ranked by severity

### HIGH — hourly gaps can approve an unsafe spray window

`backend/weather_service.py:_load_fallback_file` (around lines 477-494) checks increasing timestamps but not one-hour spacing or that the first entry covers the current hour. A synthetic normalized series with a gap was accepted with 71 remaining hours. `spray_window_48h` (around line 322) treats adjacent array entries as consecutive clock hours. A direct probe of 06:00, 08:00 and 09:00 with otherwise safe measurements returned `is_safe_now=true` and a reported window ending 10:00, despite missing 07:00. `rain_totals` likewise reports an entry count as hours. **Required correction:** reject or explicitly mark incomplete any non-contiguous or late-start hourly series before it reaches spray and Rain Guard calculations; add tests for gaps, duplicates, shifted start, and 48-hour coverage. Duplicates are already rejected. This blocks technical acceptance of WP-3.

### MEDIUM — expired daily forecast can be presented as current

The raw adapter at `backend/weather_service.py:_load_fallback_file` (around lines 520-540) validates daily date syntax and aligned arrays but not the forecast validity period. A synthetic file with fresh fetch/current timestamps and a daily date three days old was accepted. **Required correction:** require a daily period applicable to the current local date and reject or clearly omit expired daily data; test expired and missing days without inventing replacements.

### MEDIUM — unit provenance is not independently established

The pinned M4 files carry `source=open-meteo-fallback` but no explicit units block. The loader validates plausible ranges and maps values to Celsius, mm and km/h response keys. Its source-label check does not prove units. A cross-team generator guarantee or approved units metadata is required before claiming unit provenance is fully verified. This is a data-contract dependency, distinct from the hourly-gap backend defect.

### LOW — normalized source label is ignored

A normalized fixture labeled `source=live` was accepted from a fallback file. The API still labels the serving path `fallback`, so it does not claim the response was fetched live, but the file's underlying provenance is unverified. Require a documented normalized-file source policy when the data contract is finalized.

## Verdict by area

| Area | Verdict | Basis |
|---|---|---|
| Backend raw parser correctness | **PARTIAL** | All 12 pinned shapes pass; expired daily period still passes. |
| Freshness and timestamp safety | **PARTIAL** | Fetch/observation six-hour boundaries work; forecast daily period and hourly coverage do not. |
| Rain Guard and spray safety | **FAIL** | Missing raw hourly data fails closed, but a normalized gap can create a false safe window. |
| Regression and API compatibility | **PASS** for tested paths | 187 tests pass; existing envelope and risk/ETA-null behavior remain. Passing suite misses identified edge cases. |
| Actual offline demo readiness | **BLOCKED by M4 data** | All pinned files are structurally valid but too old under the six-hour policy. |

The absence of fresh M4 files does not itself prevent technical acceptance; the confirmed backend hourly-gap defect does. WP-2 may proceed **only under its own separate authorization**, with no implication that WP-3 is accepted or ready to merge/release.

## TEAM COORDINATION REQUIRED

**New confirmed cross-team finding — M4 / Technical Lead, Medium:** The raw fallback dataset does not state units, while the backend response assigns unit names. Evidence: pinned `data/fallback/weather_{ds_id}.json` fields and the adapter's mapping. Required decision: document generator-guaranteed Celsius/mm/km/h units or approve explicit units metadata in the shared data contract. Acceptance: all refreshed files carry verifiable units or an approved generator specification. This does **not** block fixing the hourly-gap backend defect; until resolved, do not claim independent unit provenance. Ready-to-send: “QA-WP-3 found that fallback values are mapped into named response units but the source files contain no units metadata. Please confirm and document the generator's units, or propose contract-approved units fields before the next refresh.”

The earlier COORD-WP3-01 M4 refresh requirement remains: all 12 files need real new timestamps and observations for offline demo eligibility. No new M1 interface or risk-formula coordination is required for the backend gap correction.

## Repository preservation

The review created this backend-owned QA evidence file and updated DEV006_LOG.md only. Existing production source, persistent tests, other workspaces, shared contract and WP-0 evidence were preserved. No staging, commit, push, merge, deployment, real SMS or Gemini call occurred.
