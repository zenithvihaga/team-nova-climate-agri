# DEV-006 WP-3 — Weather fallback implementation and verification

**Date:** 2026-12-07. **Verdict:** G-1 schema incompatibility resolved for valid, fresh M4 files; current pinned files remain ineligible because they are stale. WP-3 is partial for immediate offline demo readiness until M4 refreshes its fallback data. No risk/ETA formula, AI module, data file, shared contract, or SMS behavior was changed.

## Root cause and change

`backend/weather_service.py:_load_fallback_file` previously required pre-normalized `hourly_72h` and `current`. The 12 M4 files contain raw Open-Meteo `current` and columnar `daily` blocks, with no hourly block. Thus the old loader rejected all of them.

The loader now accepts the existing normalized format and the valid M4 raw format. It validates DS binding, M4's `open-meteo-fallback` source label, timezone-aware fetch and observation timestamps, finite weather values and aligned daily arrays. Raw `current` and `daily` fields are normalized to the existing response keys. Missing hourly evidence stays `hourly_72h=[]`; the existing spray window and Rain Guard remain fail-closed. `data_age_s` is computed from `fetched_at`. The existing six-hour `STALE_TTL_S` limit is applied to both fetch and observation ages. Future timestamps beyond five minutes are rejected. Bad or stale files still yield the existing 503 envelope when no live/cache data exists.

The normalized format remains accepted when it has a valid timestamp and observation time. A further safety review found that undated normalized files could previously carry apparently safe hourly entries; those files are now rejected instead of bypassing freshness checks. Normalized hourly entries are validated and trimmed to future hours; fewer than 48 future hours yield an empty list so spray guidance fails closed. The existing public response shape is preserved: `current.observed_at`, `source`, and `data_age_s` convey observation and provenance; the internal `generated_at` retains the file timestamp. Exposing a new top-level `fetched_at` response field would be an additive API contract change and needs M3/M4 approval, so it was not added.

```mermaid
flowchart LR
  A[M4 raw file] --> B[Old loader requires hourly_72h] --> C[Reject] --> D[503 offline]
```

```mermaid
flowchart LR
  A[M4 raw or normalized file] --> B[DS, timestamps, values, arrays validated]
  B --> C{Age within 6 h?}
  C -- No --> D[503 offline]
  C -- Yes --> E[Normalize current and daily]
  E --> F[Hourly stays empty when absent]
  F --> G[200 fallback; spray blocked; risk null]
```

## Individual pinned M4 file results

The pinned data is from integrated dev `35cd851` / M4 `dc3df92`. A diff against newer M4 `07d7eb2` found no change under `data/fallback/`. Each file passed the raw-schema test with the age window widened **for schema assessment only**. At the actual check time, all files were about 17.3 hours old and failed the unchanged six-hour age policy. This is correct stale-data rejection, not a claim that current offline demo data is usable.

| DS | Raw schema | Current freshness | Reason |
|---|---|---|---|
| ANU-KEK | PASS | REJECT | >6 h |
| ANU-MED | PASS | REJECT | >6 h |
| ANU-NUW | PASS | REJECT | >6 h |
| ANU-THA | PASS | REJECT | >6 h |
| KAL-AGA | PASS | REJECT | >6 h |
| KAL-BER | PASS | REJECT | >6 h |
| KAL-BUL | PASS | REJECT | >6 h |
| KAL-PAL | PASS | REJECT | >6 h |
| NUE-HAN | PASS | REJECT | >6 h |
| NUE-KOT | PASS | REJECT | >6 h |
| NUE-NUE | PASS | REJECT | >6 h |
| NUE-WAL | PASS | REJECT | >6 h |

## Executed tests and runtime evidence

All commands used the existing `backend/.venv/Scripts/python.exe`, `AI_MODE=cache`, `SMS_DRY_RUN=1`, cleared provider credentials, and a temporary pinned M4 export. No live provider call was made.

| Command | Exit | Actual result |
|---|---:|---|
| `python -m pytest backend/tests/test_weather.py backend/tests/test_weather_fallback_wp3.py -q --tb=short` | 0 | 32 passed, 1 warning, 4.46 s (last targeted run before source-label assertion) |
| `python -m pytest backend/tests -q --tb=short` with pinned M1/M4 paths | 0 | 187 passed, 2 warnings, 80.13 s (final run) |

The persistent WP-3 tests cover a cold-start raw fallback, missing hourly evidence, Rain Guard fail-closed behavior, invalid source labels and fields, invalid and old timestamps, and each of the 12 pinned files. Existing weather tests cover live/fresh cache/stale cache, normalized fallback, unavailable data, history, and spray rules. The full suite also exercises M1 integration.

An isolated loopback Uvicorn process with Open-Meteo calls blocked returned **HTTP 200**, `source=fallback`, `hourly_72h=[]`, `spray_window_48h.is_safe_now=false`, `risk_pct=null`, and a populated `data_age_s` for a timestamp-refreshed *temporary copy* of M4 KAL-BUL. The temporary copy also refreshed `current.time`; the original pinned file was not changed. The server was stopped. No real SMS or Gemini call occurred.

## Remaining dependencies and limits

- M4 must refresh all 12 fallback files near the demo time to make them eligible under the six-hour policy. The backend must continue returning 503 for stale originals.
- M4's raw files do not carry an explicit units block. The adapter recognizes the M4 source label and validates plausible numeric ranges, but explicit unit provenance remains a data-contract decision. It does not convert or invent measurements.
- Undated normalized files now fail closed. Producers of the normalized format must include timezone-aware `generated_at` or `fetched_at` and a valid `current.observed_at`; this is a safety compatibility change within the backend loader.
- No hourly forecast or rain probability is fabricated. The fallback cannot establish a safe spray window or Rain Guard approval without hourly evidence.
- Exposing raw `fetched_at` as a new API field needs contract-owner approval. The current response retains `current.observed_at` and `data_age_s`.

## Engineering decision record

The original failure was caused by an overly narrow parser, not missing weather observations. Alternatives considered were (1) changing M4's files, which violates workspace ownership; (2) fabricating hourly entries, which could produce unsafe spray advice; and (3) weakening validation to accept any JSON, which would mask stale or malformed data. The selected backend adapter preserves the existing API shape, accepts both supported schemas, and rejects observations outside the existing six-hour stale-data policy. The additional normalized-format check closes a previously accepted undated path without adding a new abstraction. Regression risk is that older normalized fallback producers without timestamps now receive 503; they must supply timestamps rather than bypassing age validation.

## TEAM COORDINATION REQUIRED

### COORD-WP3-01 — M4 fallback refresh (confirmed)

- **Affected member / priority / defect:** M4; **Critical**; G-1 / WP-3.
- **Problem and evidence:** The 12 pinned `data/fallback/weather_{ds_id}.json` files are structurally valid under the new adapter but were approximately 17.3 hours old at verification; the existing six-hour policy rejects all 12.
- **Required action:** Refresh files near the team demo, retaining timezone-aware `fetched_at`, a plausible `current.time`, correct DS identity, and raw current/daily measurements. Do not add fabricated hourly arrays.
- **Relevant interface:** `data/fallback/weather_{ds_id}.json` consumed by `backend.weather_service._load_fallback_file`; expected output is `source=fallback`, measured `data_age_s`, honest current/daily fields, `hourly_72h=[]` when unavailable.
- **Acceptance / blocking:** Each of 12 fresh files passes schema and age checks and a cold-start offline HTTP request returns 200. **Blocks current offline demo readiness**, not backend implementation.
- **Safe temporary behavior:** Return 503 for old files; never label them live or approve spraying.
- **Ready-to-send message:** “WP-3 now parses your raw fallback schema. All 12 pinned files are older than the backend's six-hour safety window. Please regenerate them near the demo, keeping real fetch and observation times and no invented hourly forecast. We will rerun the offline HTTP gate against the refreshed set.”

### COORD-WP3-02 — API metadata decision (confirmed)

- **Affected members / priority / defect:** M3 and Technical Lead, with M4 contract ownership; **Medium**; G-10 / WP-3.
- **Problem and evidence:** The backend can preserve the file fetch timestamp internally and return `data_age_s` and `current.observed_at`, but adding a top-level `fetched_at` response field changes the shared JSON shape.
- **Required decision:** Approve an additive `fetched_at` field in `docs/api_contract.md` and frontend handling, or confirm existing age and observation fields are sufficient.
- **Relevant interface:** `GET /api/weather/{ds_id}` response `data` object. Current output keeps the existing shape.
- **Acceptance / blocking:** Written contract decision and M3 acknowledgement; **does not block the safe WP-3 adapter**, but blocks exposing the extra timestamp field.
- **Safe temporary behavior:** Return existing `source`, `data_age_s`, and `current.observed_at` only.
- **Ready-to-send message:** “WP-3 retains the existing weather response shape. Should we add a top-level `fetched_at` field for fallback provenance, or is `data_age_s` plus `current.observed_at` sufficient? Please approve any shared contract change with M3 and M4 before we add it.”

### COORD-WP3-03 — Normalized fallback producers (confirmed)

- **Affected member / priority / defect:** M4 or any producer of pre-normalized fallback files; **Medium**; WP-3 safety review.
- **Problem and evidence:** Undated normalized files previously bypassed age checks and could contain spray-safe hourly entries. A new regression test proves they now return 503.
- **Required action:** Include a timezone-aware `generated_at` or `fetched_at` and a valid `current.observed_at`; supply at least 48 genuine future hourly entries before expecting spray-window guidance.
- **Relevant interface:** Normalized fallback JSON accepted by `_load_fallback_file` with `current`, `hourly_72h`, and `daily`.
- **Acceptance / blocking:** A timestamped file is accepted only within the six-hour window, and incomplete hourly evidence cannot mark spraying safe. **Blocks only undated legacy fallback files.**
- **Safe temporary behavior:** Reject undated files with 503 when no other source exists.
- **Ready-to-send message:** “The weather loader now rejects normalized fallback files without a fetch timestamp and observation time, because their hourly entries could otherwise bypass freshness checks. Please add timezone-aware timestamps to any normalized fallback producer and keep incomplete hourly forecasts empty.”

### COORD-WP3-04 — Raw fallback units (confirmed)

- **Affected member / priority / defect:** M4 and Technical Lead; **Medium**; WP-3 data integrity.
- **Problem and evidence:** The pinned raw files identify `source=open-meteo-fallback` but do not state temperature, rainfall or wind units in the file. M4's fetch script copies provider fields without an explicit units block or conversion metadata.
- **Required decision:** Document the units guaranteed by the M4 generator or add explicit units to the shared data schema with approval. The backend must not guess or silently convert a future differently configured provider response.
- **Relevant interface:** `data/fallback/weather_{ds_id}.json`, `data/scripts/fetch_fallback_weather.py`, `_load_fallback_file`; expected current/daily fields remain in the backend's existing Celsius, mm and km/h response units.
- **Acceptance / blocking:** A reviewed generator contract or validated explicit units for all 12 files. **Does not block the current parser correction**, but blocks a fully evidenced unit-provenance claim.
- **Safe temporary behavior:** Accept only the known M4 source label and plausible values; reject unknown source labels and make no conversion.
- **Ready-to-send message:** “WP-3 now parses your raw fallback files and requires the M4 source label. The files do not state measurement units. Please confirm and document the generator's temperature, rainfall and wind units, or propose explicit units metadata for contract approval before future refreshes.”

**M1:** No AI interface change is required. Rain Guard receives no fabricated hourly evidence and remains fail-closed; no M1 coordination is required for this WP-3 change. **Optional suggestion:** M1 can add a separate offline Rain Guard integration assertion after M4 refreshes the files. Risk methodology, SMS policy, and environmental formulas were not changed.
