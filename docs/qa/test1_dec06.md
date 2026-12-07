# Test #1 QA Log — Day 1 (Dec 6, 2026 — 9:30 PM · Closed Dec 7)

**Lead / Recorder:** Member 4 (Data & QA)  
**Branch / Commit:** `feature/data-qa-pitch` / `dev` (reconciled against repo state at `bd7c713`)  
**Environment:** Local Offline QA (`backend/.venv` not pre-installed; verified using scratch venv + Python stdlib)

## Integration Gate Checklist

| # | Owner | Test / Command | Expected Result | Actual Result | Status | Fix Commit / Tracking |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | M1 | `python ai/tests/run_smoke.py` (8 leaf + 3 soil + risk si/ta/en) + `pytest ai/tests` | All schema-valid PASS; `>= 9/11` real test images accurately identified | Offline unit/schema suite `pytest ai/tests -q`: **96 passed in 3.96s**. Live `run_smoke.py` (`>= 9/11` Gemini Vision check) not executed in offline QA (requires live `GEMINI_API_KEY` + M1 execution). | PARTIAL (Offline PASS; Live Smoke Unverified) | `799817d` (PR #2); M1 to attach live `run_smoke.py` score |
| 2 | M2 | `curl localhost:8000/api/weather/KAL-BUL` (online & Wi-Fi off) + `pytest backend/tests/test_weather.py` | Valid envelope, `risk_pct`, `eta_hours`, `source: "live"`; Wi-Fi off -> `source: "fallback"` | `pytest backend/tests/test_weather.py`: **all 18 tests PASSED** (live, cached, stale, fallback, 404, 503, 48h spray window, 10y history anomaly). Live `risk_pct`/`eta_hours` intentionally `null` (`formula_pending_approval`). | PARTIAL (Unit PASS; Risk Formula Pending) | `35cd851` (PR #3); M4/M1 to approve risk formula |
| 3 | M2 | Duplicate `/api/auth/officer-claim` + `pytest backend/tests/test_auth.py` | `403 DS_ALREADY_CLAIMED`; pytest PASS | `pytest backend/tests` (incl. `test_auth.py`, `test_deps.py`, `test_security_qa005b.py`): **174 passed, 1 skipped** (`test_real_nova_ai_cache_mode` skipped without `nova_ai` installed). `403 DS_ALREADY_CLAIMED` verified. | PASS | `a76b601` / `35cd851` |
| 4 | M2 | `python backend/scripts/sms_smoke.py` | Verified phone receives real SMS (Blind Spot B check) | `backend/scripts/sms_smoke.py` does not exist in `backend/` yet; `backend/sms.py` dry-run & cooldown (`429 SMS_COOLDOWN`, UCS-2/GSM-7) pass in `test_alerts.py`, but real Twilio SMS smoke test was not run. | FAIL (Not Implemented) | Owner: M2 — add `sms_smoke.py` & verify real SMS before Test #3 |
| 5 | M3 | `npm run dev` -> Login (farmer/officer), 3 languages, RiskMap | Real auth API works; SI/TA/EN switch; 12 DS markers in correct positions | `frontend/` contains only `.gitkeep`; no Vite/React app or UI components committed yet. | FAIL (Not Implemented) | Owner: M3 — scaffold & integrate frontend before Test #2 |
| 6 | M4 | `python data/scripts/validate_data.py` + `docs/api_contract.md` | PASS (0 errors), 12 fallback files, M1 + M2 contract sign-off | `validate_data.py`: **PASS (0 errors, 8 warnings)** across 24 JSON files, 12 DS divisions, 12 fallback weather files (`data/fallback/weather_*.json`), 11 labeled test images (`data/test_images/LABELS.md`). `docs/api_contract.md` fully synced with `backend/routes/*.py`. | PASS (Awaiting M1+M2 Sign-Off) | `bd7c713` + contract update |

## Gate Summary & Follow-ups (Closed Dec 7)
- **Overall Day 1 Gate Result:** **CONDITIONAL / INCOMPLETE** — Data (`M4`), Backend core (`M2`, 174 tests pass), and AI offline schemas (`M1`, 96 tests pass) are solid, but **Frontend (`M3`)** and **Live Twilio SMS smoke (`M2`)** remain open blockers.
- **Action Items Carried Into Day 2 (Dec 7):**
  1. **M1:** Run `ai/tests/run_smoke.py` with live key to verify `>= 9/11` on `data/test_images/`, and generate `ai/nova_ai/cache/` before AI credits expire tonight (Dec 7).
  2. **M2:** Add `backend/scripts/sms_smoke.py` for live Twilio check; align `DEMO_FARMERS` phone `+94700000002` (`KAL-BUL` vs `KAL-AGA`) with `data/sample_farmers.json`; sign off `docs/api_contract.md`.
  3. **M3:** Deliver Vite/React frontend (`Login`, `OfficerClaim`, `RiskMap`, SI/TA/EN i18n) and connect to backend.
  4. **M4:** Confirm 4 `soil_zone` entries (`KAL-BER`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT`) and `co2e_kg` grid emission factor (`0.4` vs `0.5` kg CO2e/kWh) before pitch.
