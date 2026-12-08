# Core-16 Gate & Integration QA Log — Day 3 (Dec 8, 2026)

**Owner / Recorder:** Member 4 (Data / QA / Pitch)  
**Branch:** `feature/data-qa-pitch` (synced from `origin/dev` `3cb3a77`)  
**Scope:** Data & documentation alignment inside `data/` and `docs/` for M2 `DEV-009` + Day-3 Core-16 Gate requirements.

---

## 1. Completed Core-16 Data & Docs Gates

1. **Offline Weather Fallback Refresh (6-Hour `STALE_TTL_S` Gate):**
   - Updated `data/scripts/fetch_fallback_weather.py` to pull live Open-Meteo `current`, 78 contiguous `Asia/Colombo` (`+05:30`) hourly entries (`hourly_72h`), and 5 `daily` entries across all 12 DS coordinates from `data/ds_divisions.json`.
   - Executed live refresh on `2026-12-08T14:02+05:30` (`observed_at = 2026-12-08T14:00:00+05:30`); verified `backend.weather_service._load_fallback_file(ds_id)` loads 78 hourly entries + 5 daily entries for all 12 DS divisions.
   - **Note on `backend/tests/test_weather_fallback_wp3.py`:** `test_all_twelve_pinned_m4_files_are_schema_compatible` (only executed when `NOVA_M4_FALLBACK_DIR` is explicitly set) asserts the legacy Day-1/2 raw assumption (`hourly_72h == []`). Day-3 Core-16 upgraded all 12 files to full normalized 78h contiguous coverage so offline `spray_window_48h` and `PlantDoctor` Rain Guard remain functional within `STALE_TTL_S = 21600s`. M2 should update line 311 of that optional WP-3 assertion if `NOVA_M4_FALLBACK_DIR` is used in CI.

2. **API Contract Synchronization (`docs/api_contract.md`):**
   - Documented all 19 implemented routes and 10 Core-16 areas `(a)`–`(j)`, including auth/claim/register, `plots`, integer `task_id` `todo-complete`, `/api/impact/me`, `/api/weather/{ds_id}/spray-window`, `POST/GET /api/damage-report`, `/api/officer/dashboard`, `/api/officer/supply-demand`, `POST /api/demo/simulate-flood`, `POST /api/demo/reset`, and frontend (`frontend/src/api/client.js`) + AI (`crop_explorer_agent.py`, `triage_agent.py`) integration gaps.

3. **Dataset Consistency & SMS Policy (`no Reply 1/2`):**
   - **`data/mock/dashboard.json`:** Corrected `impact_totals.co2e_kg` from `1104.0` to `1108.8` (`24.0 acres × 46.2 kg CO2e/acre`), aligned `sms_stats` (`total_delivered: null`, `total_replies: null`, `reply_1_confirmed: null`, `reply_2_damage_sos: null`, `delivery_receipts_status: "not_integrated"`, `two_way_status: "not_enabled"`).
   - **`data/impact_factors.json` (`v1.2`):** Aligned `co2e_kg` note with `backend/impact.py` (`round(15 * 3.0 + 2.5 * 0.5, 1) = 46.2`) and removed `SMS reply 1` reference.
   - **`data/supply_demand.json` (`v1.2`):** Added explicit `units`, `classification_thresholds` (`±10%`, `proposed_pending_approval`), `salvage_allocation_rules`, `synthetic_dataset: true`, and updated `backend_alignment` to `GET /api/officer/supply-demand`.
   - **`data/rescue_plans.json` (`v1.2`):** Removed all `"Reply 1"` / `"Reply 2"` instructions across `si/ta/en` templates and timelines; retained `review_status: "needs_expert_review"`, DOA/DMC guideline citations, and `sign_off_required_by` publishability gate matching `backend/rescue_plans.py`.
   - **`data/flood_scenario.json` (`v1.2`):** Migrated `farmer_actions[0]` (`todo_complete`) from retired `{action, acres}` to `{task_id: 1|2}` (issued via `GET /api/todos/{plot_id}`), synced SMS dispatches/alerts to the cleaned `rp_flood_paddy` templates, and updated `meta` + `demo_timeline`.
   - **`data/scripts/validate_data.py`:** Updated `todo_complete` checks to require integer `task_id` and reject legacy `"Reply 1"` / `"Reply 2"` prompts inside SMS text/templates.

4. **Approved SMS Behavior Disclosure:**
   - Outbound SMS (`POST /api/alerts/send`) is one-way advisory only; `POST /api/sms/inbound` is not implemented (`two_way_status: "not_enabled"`).
   - **SMS replies do NOT credit Impact Counter.** Protective task confirmations happen strictly in the Farmer PWA (`POST /api/todo-complete` `{task_id}`).
   - **Dry-Run & Production Gates:** `backend/sms.py` operates in dry-run demo mode unless ALL production gates pass (`SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE!=1`, production officer identity, and per-recipient `phone_verified_at` + `sms_consent_at` with canonical non-synthetic numbers).
