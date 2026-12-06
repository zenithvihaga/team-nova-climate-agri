# Member 4 Workspace — Data, QA, Deploy & Pitch (`data/` & `docs/`)

**Team Nova** · AI Kasthiram Buildathon 2026 (DevFest Sri Lanka 2026) · Track 2 — Sustainability  
**Role:** Member 4 (Data / QA / Deploy / Pitch) — *"Source of Truth" & Judge's Eye*  
**Workspace Boundary:** Only create or edit files inside `data/` and `docs/` (plus root `README.md` on Day 4 with Team Lead coordination). **Never modify `ai_agents/`, `backend/`, `frontend/`, `CLAUDE.md`, or `.env`.**  
**Code Freeze:** December 9, 2026 · 2:00 PM

---

## 1. Mandatory Data & Schema Rules

1. **`snake_case` JSON Keys Only**
   - Every key in every JSON file under `data/` must be `snake_case` (e.g., `ds_id`, `name_si`, `gn_samples`, `main_crops`, `demo_data`, `water_l`, `co2e_kg`).
   - Never use `camelCase` or `PascalCase` for JSON property names.

2. **`ds_id` Format: `KAL-BUL`**
   - Format is strictly uppercase `{DISTRICT_3}-{DS_3}` as defined in Document 00 Section 5.1:
     - **Kalutara:** `KAL-BUL` (Bulathsinhala), `KAL-AGA` (Agalawatta), `KAL-PAL` (Palindanuwara), `KAL-BER` (Beruwala)
     - **Anuradhapura:** `ANU-NUW` (Nuwaragam Palatha), `ANU-KEK` (Kekirawa), `ANU-THA` (Thambuttegama), `ANU-MED` (Medawachchiya)
     - **Nuwara Eliya:** `NUE-NUE` (Nuwara Eliya), `NUE-WAL` (Walapane), `NUE-HAN` (Hanguranketha), `NUE-KOT` (Kotmale)
   - Officer Special Code format: `AGRI-{DISTRICT}-{DS}-2026` (e.g., `AGRI-KAL-BUL-2026`).
   - Risk color thresholds: Green `< 40`, Yellow `40–79`, Red `>= 80` (`>= 80` triggers auto SMS).

3. **`"demo_data": true` Labeling (Honesty Before Judges)**
   - All demo, mock, synthetic, or illustrative datasets (e.g., `supply_demand.json`, `flood_scenario.json`, `mock/*.json`, `sample_farmers.json`) **must** include `"demo_data": true` so simulated/demo values are transparently distinguished from live sensor/API data.
   - Weather fallback files under `data/fallback/` must match M2 `open_meteo.py` `get_forecast()` schema and mark `"source": "fallback"`.

4. **Impact Figures & Sources (Zero Unsourced Claims)**
   - Every metric in `data/impact_factors.json` (`water_l`, `fertilizer_kg`, `money_rs`, `energy_kwh`, `co2e_kg`) must include both `assumption` and `source` fields.
   - Any value without an official published source must be explicitly labeled as an assumption (`"assumption"` / `"උපකල්පනය"`). Never inflate or fabricate numbers.
   - Document full methodology in `docs/impact_methodology.md`.

---

## 2. Security, Privacy & Licensing Guardrails

- **No Real Personal Data:** `data/sample_farmers.json` must use fictional farmer names. Real phone numbers are restricted strictly to consenting team members' verified phones (`2` in Kalutara DS, `1` in Anuradhapura DS for geo-targeting proof); all other farmer phone numbers must use synthetic placeholders (`+9470000000x`).
- **Secrets & Officer Codes:** Never commit `.env`, API keys (`AIza...`), or Twilio tokens (`AC...` / `auth_token`). `data/officer_codes.json` is gitignored—only commit `data/officer_codes.example.json` with fake codes.
- **Test Image Provenance:** `data/test_images/` (`leaf_01..08.jpg`, `soil_01..03.jpg`) may only contain team-captured photos or verified open-license images. Record exact source, license, and expected `disease_id` / soil type in `data/test_images/LABELS.md`.
- **Pitch & Video Hygiene:** Blur or omit API keys, Twilio consoles, and full phone numbers in all screenshots/recordings. Clearly state that the build is a **prototype** with a **12 DS division pilot**.
- **Contract Change Rule:** Never silently change an API route, JSON key, or schema. Announce `CONTRACT CHANGE:` in team chat, update `docs/api_contract.md`, and obtain approval from Team Lead (M1) and affected members.

---

## 3. Standard Commands

```bash
# Activate virtual environment (Windows: .venv\Scripts\activate)
source .venv/bin/activate

# Fetch 12 DS weather forecast + 10-year archive fallbacks
python data/scripts/fetch_fallback_weather.py

# Validate all JSON datasets, 12 ds_ids, and 12 fallbacks (run before every commit)
python data/scripts/validate_data.py

# Quick JSON syntax check
python -m json.tool data/ds_divisions.json > /dev/null
```

---

## 4. Deliverables & Team Touchpoints

| Day | Key Files (`data/` & `docs/`) | Primary Consumers |
| :--- | :--- | :--- |
| **Day 1 (Dec 6)** | `WORKSPACE.md`, `ds_divisions.json`, `crops.json`, `diseases.json`, `officer_codes.example.json`, `scripts/fetch_fallback_weather.py`, `fallback/weather_{ds_id}.json` (×12), `test_images/*` + `LABELS.md`, `mock/weather_KAL-BUL.json` + `dashboard.json`, `scripts/validate_data.py`, `docs/api_contract.md`, `docs/qa/test1_dec06.md` | M1 (`nova_ai`), M2 (`seed.py`, `open_meteo.py`), M3 (`RiskMap`, mock API) |
| **Day 2 (Dec 7)** | `sample_farmers.json`, `impact_factors.json`, `rescue_plans.json`, `supply_demand.json`, `flood_scenario.json`, `demo_inputs.json`, `docs/qa/test2_dec07.md` | M1 (`record_cache.py`), M2 (`seed.py`, `impact.py`, `reports.py`, `supply_demand.py`, `demo.py`) |
| **Day 3 (Dec 8)** | `audio/*.mp3` (8 clips), `docs/impact_methodology.md`, `docs/adoption_path.md`, `docs/demo_script.md`, `docs/qa/test3_dec08.md`, `docs/pitch/pitch_outline.md` | M3 (`useVoice.js`), Pitch Deck, Full Team |
| **Day 4 (Dec 9)** | `docs/qa/test4_dec09_final.md`, `README.md` (root), `docs/pitch/TeamNova_Pitch.pdf`, `docs/submission.md` | Code Freeze (2:00 PM), Final Submission |
