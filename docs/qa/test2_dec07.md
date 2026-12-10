# Test #2 QA Log — Day 2 (Dec 7, 2026 — 9:00 PM)

**Lead / Recorder:** Member 4 (Data & QA)  
**Branch / Commit:** `feature/data-qa-pitch` / `dev`  
**Environment:** Local (`AI_MODE=live` -> record cache -> `AI_MODE=cache` + Wi-Fi off)  
**Blocker Rule:** **Tonight is the final day of DevFest AI Credits.** Do NOT close Day 2 until cache coverage is **100% (63/63)** and `AI_MODE=cache` passes offline.

---

## 1. Integration Gate Checklist (Document 00 Section 8 · Test #2)

| # | Owner | Test / Command | Expected Result | Actual Result | Status | Fix Commit |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | All | Live Gemini via UI: Plant Doctor (3 leaves), Beginner Mode (2 soils), Crop Explorer (1 verified + 2 unverified w/ sources), SOS -> triage urgency, Weather alert (si/ta) | All 5 AI flows return valid trilingual outputs; sources shown on unverified crops; triage urgency shown | _Pending 9:00 PM (requires M3 UI + M1 cache/live key)_ | PENDING | - |
| 2 | M1 | `ls ai/nova_ai/cache \| wc -l >= 63` + `pytest ai/tests/test_schemas.py` | Cache covers all 63 inputs from `data/demo_inputs.json`; `test_schemas.py` PASS | `test_schemas.py`: PASS (offline). Cache directories `ai/nova_ai/cache/` and `data/cache/` do **not exist yet** (`0/63`). | PENDING (Blocker) | - |
| 3 | M2 | `AI_MODE=cache` + Wi-Fi off + `pytest backend/tests/test_ai_routes.py` | All AI flows work offline from recorded cache; `test_ai_routes.py` PASS | `backend/tests/test_ai_routes.py` passes in mock mode; `test_real_nova_ai_cache_mode` requires `nova_ai` + cache files. | PENDING | - |
| 4 | M3 | Add 2 plots + tap To-Do "Done" -> check ImpactCounter | ImpactCounter increments deterministically (`water_l`, `fertilizer_kg`, `money_rs`, `energy_kwh`, `co2e_kg`) | _Pending 9:00 PM (requires M3 UI)_ | PENDING | - |
| 5 | M4 | Day 2 datasets + `validate_data.py` + `impact_factors.json` (5 assumptions+sources) + Cache Coverage Table + Triage >= 5/6 + SI/TA QA word list | `validate_data.py` PASS (0 errors); 24 farmers (12 DS); 3 hazards × 3 windows × 3 langs; 5 crops × 3 districts; Kalutara 92%/6h override; Triage >= 5/6 | `validate_data.py`: **PASS (0 errors, 8 warnings)** across 24 JSON files; all 5 impact factors have `assumption` + `source`; cache table ready (`0/63` cached so far). Triage >= 5/6 & live SI/TA QA pending M1 `record_cache.py` run. | PARTIAL (Pre-Gate Data PASS; Live QA Pending 9:00 PM) | - |

---

## 2. Day 2 Data Deliverables Check (M4)

- [x] `data/sample_farmers.json` — 24 farmers (`+94700000001`–`+94700000024`), 2 per DS across all 12 DS divisions, `"demo_data": true`
- [x] `data/impact_factors.json` — all 5 factors (`water_l`, `fertilizer_kg`, `money_rs`, `energy_kwh`, `co2e_kg`) with `assumption` + `source` (`co2e_kg` flagged `needs_check`: `46.0` vs `46.2` alignment)
- [x] `data/rescue_plans.json` — `plans` + `hazard_windows` covering 3 hazards (`flood`, `drought`, `heavy_rain`) × 3 time windows (`0-6h`, `6-24h`, `24-72h`) × 3 languages (`si`, `ta`, `en`), `"demo_data": true`, no dosages
- [x] `data/supply_demand.json` — `entries` (22 DS×crop rows) + `district_summary` (5 crops × 3 districts = 15 rows with `supply_t`, `demand_t`, `week`), `"demo_data": true`
- [x] `data/flood_scenario.json` — Kalutara 4 DS (`KAL-BUL` 92% / ETA 6h, `KAL-AGA` 88%/8h, `KAL-PAL` 84%/10h, `KAL-BER` 81%/12h), geo-filter leak check for all 24 farmers, `"demo_data": true`
- [x] `data/demo_inputs.json` — 63 deterministic inputs for `record_cache.py`
- [x] `python data/scripts/validate_data.py` — PASS (0 errors)

---

## 3. Cache Coverage Table (`data/demo_inputs.json` vs `data/cache/` & `ai/nova_ai/cache/`)

**Current Inspection (2026-12-07):** `data/cache/` does not exist (`False`); `ai/nova_ai/cache/` does not exist (`False`).  
**Coverage:** `0 / 63` (**0%**) — Target for 9:00 PM Test #2 Gate: **63 / 63 (100%)**.

### 3.1 Summary by Feature

| Feature | Inputs in `demo_inputs.json` | Cached Files Found | Coverage % | Target Cache Location |
| :--- | :---: | :---: | :---: | :--- |
| `plant_doctor` | 8 | 0 | 0% | `ai/nova_ai/cache/` (or `data/cache/`) |
| `soil_vision` | 3 | 0 | 0% | `ai/nova_ai/cache/` (or `data/cache/`) |
| `risk_alerts` (12 DS × 3 langs) | 36 | 0 | 0% | `ai/nova_ai/cache/` (or `data/cache/`) |
| `crop_explorer` | 10 | 0 | 0% | `ai/nova_ai/cache/` (or `data/cache/`) |
| `triage_reports` | 6 | 0 | 0% | `ai/nova_ai/cache/` (or `data/cache/`) |
| **TOTAL** | **63** | **0** | **0%** | **Must be 100% before Dec 7 sleep** |

### 3.2 Itemized Cache Checklist (All 63 Inputs)

#### A. Plant Doctor (`plant_doctor`, 8 items)
| Input ID | Image Path | Crop | Expected `disease_id` | Lang | Rain 48h % | Cache File Present? | Schema Valid? |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `leaf_01` | `data/test_images/leaf_01.jpg` | `paddy` | `paddy_blast` | `si` | 75 | [ ] NO | [ ] |
| `leaf_02` | `data/test_images/leaf_02.jpg` | `paddy` | `paddy_bacterial_leaf_blight` | `si` | 20 | [ ] NO | [ ] |
| `leaf_03` | `data/test_images/leaf_03.jpg` | `chilli` | `chilli_leaf_curl` | `si` | 15 | [ ] NO | [ ] |
| `leaf_04` | `data/test_images/leaf_04.jpg` | `chilli` | `chilli_anthracnose` | `ta` | 65 | [ ] NO | [ ] |
| `leaf_05` | `data/test_images/leaf_05.jpg` | `tomato` | `tomato_late_blight` | `si` | 80 | [ ] NO | [ ] |
| `leaf_06` | `data/test_images/leaf_06.jpg` | `tomato` | `tomato_bacterial_wilt` | `en` | 25 | [ ] NO | [ ] |
| `leaf_07` | `data/test_images/leaf_07.jpg` | `potato` | `potato_late_blight` | `ta` | 85 | [ ] NO | [ ] |
| `leaf_08` | `data/test_images/leaf_08.jpg` | `carrot` | `carrot_leaf_blight` | `en` | 30 | [ ] NO | [ ] |

#### B. Soil Vision / Beginner Mode (`soil_vision`, 3 items)
| Input ID | Image Path | `ds_id` | Budget (LKR) | Acres | Expected `soil_type` | Lang | Cache File Present? | Schema Valid? |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| `soil_01` | `data/test_images/soil_01.jpg` | `ANU-NUW` | 75,000 | 1.5 | `reddish_brown_earth` | `si` | [ ] NO | [ ] |
| `soil_02` | `data/test_images/soil_02.jpg` | `KAL-BUL` | 50,000 | 1.0 | `alluvial` | `si` | [ ] NO | [ ] |
| `soil_03` | `data/test_images/soil_03.jpg` | `NUE-NUE` | 120,000 | 0.5 | `red_yellow_podzolic` | `ta` | [ ] NO | [ ] |

#### C. Risk Alerts (`risk_alerts`, 36 items = 12 DS × `si`/`ta`/`en`)
| `ds_id` | Hazard | Risk % | ETA (h) | Crops | `si` Cached? | `ta` Cached? | `en` Cached? |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: |
| `KAL-BUL` | `flood` | 92 | 6 | `paddy` | [ ] NO | [ ] NO | [ ] NO |
| `KAL-AGA` | `flood` | 88 | 8 | `paddy` | [ ] NO | [ ] NO | [ ] NO |
| `KAL-PAL` | `heavy_rain` | 84 | 10 | `paddy` | [ ] NO | [ ] NO | [ ] NO |
| `KAL-BER` | `flood` | 81 | 12 | `paddy` | [ ] NO | [ ] NO | [ ] NO |
| `ANU-NUW` | `drought` | 62 | 48 | `paddy`, `chilli` | [ ] NO | [ ] NO | [ ] NO |
| `ANU-KEK` | `drought` | 55 | 48 | `paddy`, `tomato` | [ ] NO | [ ] NO | [ ] NO |
| `ANU-THA` | `drought` | 48 | 72 | `paddy`, `tomato`, `chilli` | [ ] NO | [ ] NO | [ ] NO |
| `ANU-MED` | `drought` | 70 | 36 | `paddy`, `chilli` | [ ] NO | [ ] NO | [ ] NO |
| `NUE-NUE` | `heavy_rain` | 65 | 18 | `potato`, `carrot` | [ ] NO | [ ] NO | [ ] NO |
| `NUE-WAL` | `heavy_rain` | 45 | 24 | `potato`, `tomato` | [ ] NO | [ ] NO | [ ] NO |
| `NUE-HAN` | `heavy_rain` | 35 | 36 | `tomato`, `carrot`, `paddy` | [ ] NO | [ ] NO | [ ] NO |
| `NUE-KOT` | `heavy_rain` | 72 | 14 | `paddy`, `tomato` | [ ] NO | [ ] NO | [ ] NO |

#### D. Universal Crop Explorer (`crop_explorer`, 10 items)
| Input ID | Crop Name | Verified? | Lang | Cache File Present? | Sources Present? |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `exp_01` | `paddy` | `true` | `si` | [ ] NO | [ ] |
| `exp_02` | `chilli` | `true` | `si` | [ ] NO | [ ] |
| `exp_03` | `tomato` | `true` | `en` | [ ] NO | [ ] |
| `exp_04` | `carrot` | `true` | `ta` | [ ] NO | [ ] |
| `exp_05` | `potato` | `true` | `si` | [ ] NO | [ ] |
| `exp_06` | `cinnamon` | `false` | `si` | [ ] NO | [ ] |
| `exp_07` | `banana` | `false` | `si` | [ ] NO | [ ] |
| `exp_08` | `maize` | `false` | `en` | [ ] NO | [ ] |
| `exp_09` | `big_onion` | `false` | `ta` | [ ] NO | [ ] |
| `exp_10` | `cabbage` | `false` | `en` | [ ] NO | [ ] |

#### E. AI Disaster Relief Triage (`triage_reports`, 6 items — Pass Target: >= 5/6)
| Input ID | `ds_id` | Crop | Acres | Expected Urgency | Actual Urgency | Match? | Cache File Present? |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `triage_01` | `KAL-BUL` | `paddy` | 3.5 | `HIGH` | _Pending_ | [ ] | [ ] NO |
| `triage_02` | `KAL-AGA` | `paddy` | 2.0 | `HIGH` | _Pending_ | [ ] | [ ] NO |
| `triage_03` | `NUE-KOT` | `tomato` | 1.2 | `MEDIUM` | _Pending_ | [ ] | [ ] NO |
| `triage_04` | `ANU-MED` | `chilli` | 1.5 | `MEDIUM` | _Pending_ | [ ] | [ ] NO |
| `triage_05` | `ANU-THA` | `tomato` | 0.5 | `LOW` | _Pending_ | [ ] | [ ] NO |
| `triage_06` | `NUE-HAN` | `carrot` | 0.25 | `LOW` | _Pending_ | [ ] | [ ] NO |

---

## 4. Sinhala / Tamil AI Output Language QA (For M1)

Verify all live UI & cached AI responses tonight against these rules before credits expire:
- [ ] **No raw `mm` units** (`mm`, `millimetres`, `මි.මී.`, `மி.மீ.`) in any `si`/`ta`/`en` alert or SMS.
- [ ] **No specific chemical dosages or brand names** in Plant Doctor or Rescue outputs.
- [ ] **SMS segment compliance:** Sinhala/Tamil `<= 96` UTF-16 units; English `<= 159` GSM-7 units.
- [ ] **Natural Sinhala & Tamil phrasing:** List any awkward machine-translated terms below for M1 `prompts.py` v2.

| Feature / Input ID | Lang | Awkward / Wrong Phrase Observed | Suggested Correction for M1 |
| :--- | :---: | :--- | :--- |
| _Pending 9:00 PM live QA_ | - | - | - |
