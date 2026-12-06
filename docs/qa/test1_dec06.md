# Test #1 QA Log — Day 1 (Dec 6, 2026 — 9:30 PM)

**Lead / Recorder:** Member 4 (Data & QA)
**Branch / Commit:** `dev`
**Environment:** Local (AI Credits Active)

## Integration Gate Checklist

| # | Owner | Test / Command | Expected Result | Actual Result | Status | Fix Commit |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | M1 | `python ai/tests/run_smoke.py` (8 leaf + 3 soil + risk si/ta/en) | All schema-valid PASS; >= 9/11 images accurately identified | _Pending 9:30 PM_ | PENDING | - |
| 2 | M2 | `curl localhost:8000/api/weather/KAL-BUL` (online & Wi-Fi off) | Valid envelope, `risk_pct`, `eta_hours`, `source: "live"`; Wi-Fi off -> `source: "fallback"` | _Pending 9:30 PM_ | PENDING | - |
| 3 | M2 | Duplicate `/api/auth/officer-claim` + `pytest backend/tests/test_auth.py` | 403 `DS_ALREADY_CLAIMED`; pytest PASS | _Pending 9:30 PM_ | PENDING | - |
| 4 | M2 | `python backend/scripts/sms_smoke.py` | Verified phone receives real SMS (Blind Spot B check) | _Pending 9:30 PM_ | PENDING | - |
| 5 | M3 | `npm run dev` -> Login (farmer/officer), 3 languages, RiskMap | Real auth API works; SI/TA/EN switch; 12 DS markers in correct positions | _Pending 9:30 PM_ | PENDING | - |
| 6 | M4 | `python data/scripts/validate_data.py` + `docs/api_contract.md` | PASS (0 errors), 12 fallback files, M1 + M2 contract sign-off | PASS (0 errors, 4 `needs_check` warnings) | PASS | - |

## Notes & Follow-ups
- 4 `soil_zone` entries (`KAL-BER`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT`) marked `needs_check` — verify against DOA agro-ecological zone map before pitch.