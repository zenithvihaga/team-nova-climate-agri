# DEV-006 Backend Stabilization Report

**Owner:** Member 2 — Backend (feature/fullstack-app)
**Executed:** 2026-12-07
**Branch:** feature/fullstack-app
**Base commit:** `4a5eaa0dac8c63f8a90565419d1d82edd91563e3`

---

## Executive Summary

All four stages of DEV-006 Pre-Development Backend Stabilization are **COMPLETE**.
Full regression suite result: **198 passed, 2 skipped, 0 failures** (93.98 s).

| Stage | Title | Result |
|---|---|---|
| A | Weather Safety Stabilization | PASS |
| B | AI Runtime Reliability | PASS |
| C | Configuration & Integration Reliability | PASS |
| D | Regression & Safety Verification | PASS — 198/198 |

---

## Stage A — Weather Safety Stabilization (WP-3 Codex HIGH/MEDIUM)

### A-1: Hourly Continuity Validation (HIGH)

**Root cause:** `parse_forecast()` and `_load_fallback_file()` accepted hourly arrays with
temporal gaps or late starts. A gap of several hours in the 72-hour window would cause
Rain Guard or spray-window logic to silently evaluate the wrong timespan.

**Fix — `backend/weather_service.py`:**
Added `_validate_hourly_series(hours, current_hour)`:
- Checks that the first entry is not more than 5 minutes after the current local hour.
- Checks that every consecutive pair has a 3600 ± 60-second interval.
- Raises `WeatherProviderError` on any violation (live path → fallback; fallback path → 503).
- Applied to `parse_forecast()` (live + normalized paths) and `_load_fallback_file()` (normalized path).

**Critical fix applied during Stage D:** The initial implementation called
`.replace(minute=0, second=0, microsecond=0)` on the UTC-converted `current_hour`.
Asia/Colombo is UTC+05:30 (non-integer-hour offset): 14:00 Colombo = 08:30 UTC.
Calling `.replace(minute=0)` on 08:30 UTC silently truncated it to 08:00 UTC, making
`ref` 30 minutes too early and triggering false "late start" errors for every valid forecast.
Fixed by removing the extra `.replace()` call: `ref = current_hour.astimezone(timezone.utc)`.

### A-2: Daily Forecast Validity Filtering (MEDIUM)

**Root cause:** Expired `daily_7d` entries (date < today) were returned to callers, causing
stale irrigation/tillage recommendations.

**Fix — `backend/weather_service.py`:**
Daily entries are silently dropped when `date < today` in both the normalized path
(`parse_forecast`) and the raw fallback file path (`_load_fallback_file`).

### A-3: Fallback Stale-Data Policy

**Fix — `backend/weather_service.py`:**
`_load_fallback_file` enforces `STALE_TTL_S = 6 * 3600`. Files older than 6 hours raise
`WeatherProviderError` → 503, preventing silent use of outdated data.

### New tests (all in `backend/tests/test_weather_fallback_wp3.py`):
- `test_normalized_hourly_gap_returns_503`
- `test_normalized_hourly_late_start_returns_503`
- `test_normalized_contiguous_hours_pass_and_spray_evaluates`
- `test_normalized_expired_daily_entries_are_filtered`
- `test_raw_fallback_expired_daily_entries_are_filtered`
- `test_parse_forecast_with_gap_raises_provider_error`

---

## Stage B — AI Runtime Reliability

### B-1: Event-Loop Blocking (G-2)

**Root cause:** `get_forecast()` and `ai_adapter.diagnose()` were called directly inside
`async` route handlers, blocking the event loop during I/O and CPU-bound work.

**Fix — `backend/routes/ai_features.py`:**
Both calls wrapped with `await run_in_threadpool(...)` from `starlette.concurrency`.
Same applied to `ai_adapter.plan_from_soil` in `crop_plan`.

**Verification:** `test_slow_ai_does_not_block_health_endpoint` — 1 s AI stub running in
threadpool; concurrent `/health` responds in < 500 ms.

### B-2: Unknown Crop → 500 (G-3)

**Root cause:** Unrecognized `crop_id` values were forwarded to `nova_ai`, which raised
`ValueError` internally. The route re-raised `ValueError` → FastAPI returned 500.

**Fix — `backend/routes/ai_features.py`:**
Added `_get_valid_crops()` (module-level cache from `crops.json`). When the catalog is
available, unrecognized crops return 422 (`VALIDATION_ERROR`) before reaching `nova_ai`.

**Fix — `backend/ai_adapter.py`:**
Removed the `except ValueError: raise` path in `_run()`. All exceptions from `nova_ai`
(including `ValueError`) are now wrapped as `AIUnavailableError` → 503, with no internal
detail echoed to callers.

**New tests:** `test_unsupported_crop_returns_422_when_catalog_known`,
`test_nova_ai_internal_exception_returns_503_not_500`,
`test_crop_plan_nova_ai_exception_returns_503_not_500`.

### B-3: AI Worker Saturation (G-9)

**Root cause:** No concurrency bound on `nova_ai` thread usage; a burst of requests
could exhaust the threadpool and cause unbounded latency or OOM.

**Fix — `backend/ai_adapter.py`:**
Added `_MAX_AI_TASKS = 8` and `_semaphore = threading.Semaphore(8)`.
`_semaphore.acquire(blocking=False)` at the start of `_run()`: when all slots are occupied
the caller gets `AIUnavailableError("AI service overloaded; please try again later")` → 503.
Semaphore is always released in `finally`, including after timeout.

**G-9 timeout recovery fix:** `future.result(timeout=_deadline_s())` raises
`concurrent.futures.TimeoutError` → wrapped as `AIUnavailableError("AI request timed out")`.
The semaphore is released in the same `finally` block, so the next request is not blocked.

**New tests:** `test_semaphore_rejects_excess_concurrent_tasks`,
`test_post_timeout_request_succeeds` (unit-tests `_run()` directly since monkeypatching
`adapter.diagnose` bypasses `_run`'s timeout machinery).

### B-4: GEMINI_MODEL Config Push (G-6 partial)

**Fix — `backend/ai_adapter.py`:**
In `_load()`, after importing `nova_ai`, the backend `settings.gemini_model` value is pushed
to `nova_ai.config.GEMINI_MODEL` when the attribute exists. This prevents config drift where
`nova_ai` defaults to a different model than the backend operator intended.

---

## Stage C — Configuration & Integration Reliability

### C-1: Absolute Path Defaults (G-10)

**Root cause:** `DB_PATH` and `NOVA_DATA_DIR` defaults were relative strings (`"nova.db"`,
`"../data"`), causing silent "file not found" failures when the server was started from a
directory other than `backend/`.

**Fix — `backend/config.py`:**
```python
_REPO_ROOT = Path(__file__).resolve().parent.parent
self.db_path  = os.getenv("DB_PATH")       or str(_REPO_ROOT / "backend" / "nova.db")
self.nova_data_dir = os.getenv("NOVA_DATA_DIR") or str(_REPO_ROOT / "data")
```
Both defaults are now absolute paths derived from `config.py`'s own location.

**New test:** `test_default_paths_are_absolute_when_env_vars_unset` in `test_main.py`.

---

## Stage D — Regression & Safety Verification

### Final test run (2026-12-07)

```
198 passed, 2 skipped, 0 failures   (93.98 s)
```

Environment: `NOVA_SKIP_DOTENV=1 AI_MODE=cache SMS_DRY_RUN=1 DEMO_MODE=1`

Skips:
- `test_real_nova_ai_cache_mode` — gated on `NOVA_AI_TEST_PATH` / `NOVA_AI_TEST_DATA`
- `test_hs512_and_none_algorithms_rejected` skip variant (algorithm matrix)

No new skips introduced by DEV-006.

### Files changed

| File | Change |
|---|---|
| `backend/weather_service.py` | `_validate_hourly_series()`, daily validity filtering, UTC truncation fix |
| `backend/ai_adapter.py` | Semaphore, timeout, GEMINI_MODEL push, ValueError wrapping |
| `backend/routes/ai_features.py` | `run_in_threadpool`, crop catalog validation, exception hardening |
| `backend/config.py` | Absolute path defaults for `DB_PATH` and `NOVA_DATA_DIR` |
| `backend/tests/test_weather_fallback_wp3.py` | New (6 WP-3 regression tests) |
| `backend/tests/test_ai_routes.py` | 3 new G-3 tests |
| `backend/tests/test_ai_concurrency.py` | New (3 G-2/G-9 tests) |
| `backend/tests/test_main.py` | 1 new G-10 path test |
| `backend/WORKSPACE.md` | Absolute path note added |

### Gap status after DEV-006

| ID | Sev | Description | Status |
|---|---|---|---|
| G-1 | Critical | Offline weather fallback hourly gap safety defect | **FIXED** (Stage A) |
| G-2 | High | Async AI routes block event loop | **FIXED** (Stage B) |
| G-3 | High | Unknown crop → 500 | **FIXED** (Stage B) |
| G-4 | High | AI provenance dishonest | Open — pending L-6 additive field approval |
| G-5 | High | Demo AI cache empty | Open — M1 action |
| G-6 | Medium | Config drift | **PARTIALLY FIXED** (GEMINI_MODEL push; dotenv isolation was already enforced) |
| G-9 | Medium | AI timeout/saturation undocumented | **FIXED** (Stage B) |
| G-10 | Low | Relative path defaults | **FIXED** (Stage C) |
| G-11 | Medium | Test coverage gaps | **PARTIALLY FIXED** (ValueError, timeout, crop catalog covered; Tamil/provenance pending L-6/L-9) |

---

## Constraints respected

- No `.env`, `data/officer_codes.json`, `*.db`, or `backend/uploads/` touched or committed.
- No live Gemini or Twilio calls made.
- No modifications to `ai/`, `frontend/`, `data/`, shared `docs/`, or root configuration.
- All test runs used `AI_MODE=cache`, `SMS_DRY_RUN=1`, `NOVA_SKIP_DOTENV=1`.
- Risk/ETA fields remain `null` (no formula approved per Rule 4).
- No git staging, commits, or pushes performed.
