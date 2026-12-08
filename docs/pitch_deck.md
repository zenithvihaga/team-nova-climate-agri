# AgriNova — Pitch Deck (Team Nova)

**Event:** AI Kasthiram Buildathon 2026 (DevFest Sri Lanka) · **Track 2 — Sustainability**  
**Status:** Working Prototype · 12 DS Division Pilot (`3 Districts × 4 DS Divisions`)  
**Languages:** සිංහල (Sinhala) · தமிழ் (Tamil) · English

---

## Slide 1: Title & Team Nova
**AgriNova: Climate-Smart Agri & Disaster AI**  
*Dual-Portal PWA + DS/GN Geo-Targeted Normal SMS Engine for Sri Lankan Farmers & Government Officers*

- **Track:** Track 2 — Sustainability (Climate, Water, Agriculture & Disaster Resilience)
- **Pilot Scope:** 12 Divisional Secretariat (DS) Divisions across **Kalutara**, **Anuradhapura**, and **Nuwara Eliya**
- **Team Nova:**
  - **Member 1 (Team Lead):** AI & Google Gemini / ADK Agents (`ai/`)
  - **Member 2:** FastAPI Backend, Deterministic Weather/Impact & Twilio SMS (`backend/`)
  - **Member 3:** Mobile-First React PWA, Leaflet Map & Trilingual UI (`frontend/`)
  - **Member 4:** Verified Data, QA Gates, Deployment & Pitch (`data/`, `docs/`, `README.md`)

---

## Slide 2: Problem Statement
**Sri Lankan smallholder farmers lose harvests, inputs, and livelihoods to sudden weather shocks:**

1. **Technical Forecasts Aren't Actionable:** Raw rainfall numbers (`45 mm`) do not tell a farmer whether to delay fertilizer spraying or drain a paddy bay.
2. **Chemical Runoff & Crop Loss:** Spraying ahead of unannounced 48-hour heavy rain wastes expensive agrochemicals and pollutes waterways.
3. **Digital Exclusion of Feature-Phone Farmers:** Many rural farmers use basic button phones without mobile data—internet-only apps leave them behind.
4. **Disconnected Disaster & Supply Coordination:** Officers lack real-time DS/GN-scoped field damage triage and cross-district surplus-to-deficit crop routing, leading to post-harvest waste.

---

## Slide 3: The AgriNova Solution
**One connected ecosystem bridging smartphone farmers, button-phone farmers, and government officers:**

- **Farmer Mobile-First PWA (`සිංහල / தமிழ் / EN`):** Plain-language hazard alerts (`% risk + ETA`, zero raw `mm`), 1-click audio playback, Rain-Safe Plant Doctor, Beginner Soil Mode, 72h Rescue Plans, and 1-Tap Impact To-Dos.
- **Zero-Internet Normal SMS Engine (`Twilio`):** Geo-targeted 2-segment one-way advisory SMS alerts (`<= 96` UTF-16 units for Sinhala/Tamil, `<= 159` GSM-7 units for English; dry-run by default unless verified ownership + opt-in consent + production gates are enabled). Farmers confirm tasks & SOS inside the **Farmer PWA (`Done` / `1-Tap SOS`)**; SMS replies do not credit impact in v1.
- **Government Officer Portal (`Zone-Locked`):** Special DS claim codes (`AGRI-KAL-BUL-2026`) lock each officer to their own DS division for 1-click geo-filtered broadcasts, AI-assisted SOS triage, and Zero-Waste Crop Balance monitoring.

---

## Slide 4: Core Features & Trilingual UX (`SI / TA / EN + SMS`)

| Farmer Experience (Smartphone PWA + Feature Phone SMS) | Officer Experience (DS-Scoped Desktop Map) |
| :--- | :--- |
| **Plain-Language Weather + 48h Safe Spray Window:** Clear green/yellow/red risk bands, ETA hours, and 3-hour dry-daylight spray bars (`wind < 15 km/h`, `rain = 0 mm`). | **Officer Zone-Lock:** Strict `ds_id` binding via JWT + database `officer_claims` (`403 DS_ALREADY_CLAIMED` on duplicate claim). |
| **Rain-Safe Vision Plant Doctor:** Leaf photo + deterministic 48h Rain Guard (`rain_prob >= 60%` or `rain >= 15 mm` blocks spraying) + DOA-style non-dosage steps. | **Geo-Targeted Broadcasts + Cooldown:** Strictly filters recipients by officer `ds_id`; enforces 30-min cooldown (`429 SMS_COOLDOWN`). |
| **Beginner Soil Mode & Crop Explorer:** Soil photo + budget check against 5 DOA-referenced core crops (`paddy`, `chilli`, `tomato`, `carrot`, `potato`). | **AI Disaster Triage (`HIGH / MEDIUM / LOW`):** Ranks incoming SOS reports cross-checked against forecast severity. |
| **72h Rescue Plans & Impact To-Do:** Pre-disaster steps (`0-6h`, `6-24h`, `24-72h`) across `flood`, `drought`, `heavy_rain` in `si/ta/en`. | **Zero-Waste Salvage Balance:** Highlights regional surpluses & deficits across 5 crops × 3 districts (`supply_demand.json`). |

---

## Slide 5: Google AI & System Architecture (`ADK` + Deterministic Safety)
**Deterministic Safety Where Lives & Money Matter · Google AI Where Reasoning Shines**

![Google ADK & Deterministic AI Architecture](diagrams/adk_architecture_light.jpg)

```
Farmer PWA (SI/TA/EN) ──┐                      ┌──► Open-Meteo Forecast/10y Archive
Officer Map (Zone-Lock) ┼─► FastAPI (backend/) ┼──► Fallback JSON (12 DS offline, 78h)
Feature Phone (1-Way SMS)┘  (JWT, SQLite,      └──► nova_ai (ai/ — Google ADK + Gemini)
                             Rain Guard,            └─► AI_MODE=auto|live|cache (110 files)
                             Impact Counter)
```

- **Google ADK (`nova_root`) & Deterministic Routing:** Dedicated Search Grounding `AgentTool` (`crop_search_agent` with `google_search` only) pairs with deterministic routing & safety guardrails in Python (`run_feature()`, `run_with_fallback()`).
- **Zero Invented Numbers (Gemini Never Fabricates Math):** **Risk %, ETA, LKR crop costs, Rain Guard (`spray_now`), and triage priority score** are all computed deterministically in code (`crops.json`, `backend/risk.py`, `backend/rain_guard.py`, `triage_agent.py`) — Gemini never generates numeric claims.
- **Recorded Live Cache Replay (`AI_MODE=cache`):** Demo responses were recorded Dec 7 from live Gemini (`gemini-3.5-flash` via Vertex AI — `105` recorded scenario responses across `si/ta/en` + `5` `generic_<feature>.json` fallbacks) and replay deterministically offline via `AI_MODE=cache`, paired with `12` DS Open-Meteo fallback files (`data/fallback/`).

---

## Slide 6: Live Flood Scenario & Verified Data Metrics
**Scenario: `kalutara_monsoon_flood_demo` (`data/flood_scenario.json`, `"demo_data": true`)**

1. **Simulated Monsoon Trigger (Kalutara 4 DS Override):**
   - `KAL-BUL` (Bulathsinhala): **92% Risk · Red · ETA 6h**
   - `KAL-AGA` (Agalawatta): **88% Risk · Red · ETA 8h**
   - `KAL-PAL` (Palindanuwara): **84% Risk · Red · ETA 10h**
   - `KAL-BER` (Beruwala): **81% Risk · Red · ETA 12h**
2. **Geo-Filter Leak Proof (`24` Demo Farmers across `12` DS Divisions):**
   - **8 / 8** Kalutara farmers (`IDs 1, 2, 3, 6, 7, 16, 17, 18`) receive localized `si`/`ta` SMS alerts.
   - **0 / 16** Anuradhapura & Nuwara Eliya farmers (`IDs 4, 5, 8–15, 19–24`) receive alerts (**Zero cross-DS leak**).
   - Repeat officer dispatch triggers **`429 SMS_COOLDOWN`**.
3. **Verified Impact & Validation Metrics:**
   - Farmer 1 (`KAL-BUL`) confirms drainage clearing across **3.5 acres** (`2.5 + 1.0` plots) → **`14,000 L` water · `52.5 kg` fertilizer · `Rs. 15,750` · `8.75 kWh` · `161.7 kg CO2e` avoided** (at **`46.2 kg CO2e/acre`**).
   - **Data & Test Integrity:** `24` JSON files validated (**0 errors**), `63` AI demo scenarios (`demo_inputs.json`), **`174` backend tests + `96` AI tests passing**.

---

## Slide 7: Measurable Sustainability Impact & Data Honesty
**Every number is deterministic, documented, and transparently labeled (`model_estimate` / `demo_data: true`):**

| Metric (Per Acre Protected) | Value | Basis & Source (`data/impact_factors.json`) |
| :--- | :---: | :--- |
| **Water Saved** | `4,000 L` | Skipping 1 unnecessary irrigation cycle (~1 mm depth ≈ 4,047 L/acre; FAO Irrigation Manual assumption) |
| **Fertilizer Saved** | `15 kg` | Deferring top-dressing ahead of `>= 60%` 48h rain prevents runoff (DOA Sri Lanka split-dose assumption) |
| **Cost Saved** | `Rs. 4,500` | Avoided wasted fertilizer + pump/spray labour per acre (DOA SEPC Cost of Cultivation illustrative estimate) |
| **Energy Saved** | `2.5 kWh` | Skipped ~1.7 hr shallow-well/low-lift 1.5 kW pump operation (prototype calculation) |
| **CO₂e Avoided** | `46.2 kg` | `15 kg × 3.0 kg CO2e/kg` fertilizer + `2.5 kWh × 0.5 kg CO2e/kWh` (`round(46.25, 1)` in `backend/impact.py`) |

- **Zero-Waste Salvage (`data/supply_demand.json`):** Illustrative `5 crops × 3 districts` balance routes surplus **Anuradhapura** paddy/chilli/tomato & **Nuwara Eliya** carrot/potato to deficit **Kalutara** divisions.

---

## Slide 8: Market, Scalability & Government Alignment
**Built to plug directly into Sri Lanka's existing agricultural governance — zero new hardware required:**

- **Adoption Path (Agrarian Service Centres & Agriculture Instructors):**
  - Officers claim their existing **DS jurisdiction** using official zone codes; Agriculture Instructors onboard farmers at local **Agrarian Service Centres (ASCs)**.
  - **Inclusive by Design:** Smartphone users get full PWA Vision AI + `Done`/`SOS` confirmations; feature-phone farmers receive zero-internet normal SMS alerts with Phase 2 gateway/reply expansion planned after verified opt-in rollout.
- **Scaling Path (`Prototype -> National Rollout`):**
  - **Phase 1 (Current Prototype):** `12` DS Divisions across `3` agro-ecological zones (Wet Low-Country, Dry Zone, Up-Country Wet/Intermediate).
  - **Phase 2 (Production Hardening):** Migrate SQLite → **Cloud Firestore**, Twilio trial → **Local Sri Lankan Short Code / Dialog-Mobitel SMS Gateway** (verified ownership + opt-in consent gates), and formalize DOA/DMC risk formula & PUCSL grid emission factors.
  - **Phase 3 (Island-Wide):** Scale seamlessly across all **25 Districts / 331 DS Divisions** using the same `ds_id` architecture.

---

## Slide 9: Build Roadmap & Execution Proof
- **Day 1–2 (Completed & Verified):**
  - `data/` truth layer: `12` DS divisions, `5` DOA-referenced crops, `8` non-dosage diseases, `12` Open-Meteo fallback files, `11` labeled test images, `24` synthetic farmers, `3×3×3` rescue plans, `5×3` supply-demand, `63` demo inputs — **`validate_data.py` PASS (0 errors)**.
  - `ai/` & `backend/`: FastAPI + SQLite + PyJWT/bcrypt + Open-Meteo + Rain Guard + Twilio dry-run + Impact Counter — **`96` AI tests & `174` backend tests PASS**.
- **Day 3–4 (Integration, SMS & Freeze):**
  - Record `63/63` Gemini cache responses (`record_cache.py`) & Sinhala/Tamil voice `.mp3` clips before Dec 7 credit expiry.
  - Connect React/Leaflet PWA (`frontend/`), run live 3-phone Twilio geo-filter verification (Test #3), deploy Backend (Google Cloud Run) & Frontend (Firebase Hosting), and lock `v1.0` at Dec 9 2:00 PM Code Freeze.

---

## Slide 10: Closing — Why AgriNova Wins Track 2
- **Covers 4 Track-2 Pillars Together:** Climate Adaptation, Water Conservation, Sustainable Agriculture & Disaster Resilience (+ Zero-Waste Crop Salvage).
- **Real Community Reach:** Works on both smartphones (PWA + `Done`/`SOS`) and basic button phones (one-way 2-segment Sinhala/Tamil SMS).
- **Engineering Discipline:** Deterministic safety rules wrap Google Gemini + ADK, with `100%` offline fallback readiness and transparent, sourced sustainability metrics.

**Team Nova · AI Kasthiram Buildathon 2026 · Track 2: Sustainability**
