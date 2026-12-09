# AgriNova — Test #3 End-to-End Demo & Physical SMS Geo-Filter Script

> **Target Schedule:** Tonight, **Dec 8, 2026 — 9:00 PM IST (`+05:30`)**  
> **Primary Scenario:** `kalutara_monsoon_flood_demo` ([flood_scenario.json](file:///c:/Users/mavli/team-nova-climate-agri/data/flood_scenario.json))  
> **Lead Recorder:** Member 4 (Data & QA) · **Operators:** M1 (AI), M2 (Backend/SMS), M3 (Frontend)

---

## 1. Pre-Flight Checklist (Run at 8:40 PM IST)

1. **Refresh Live Fallback Weather (< 6h `STALE_TTL_S` Gate):**
   ```powershell
   python data/scripts/fetch_fallback_weather.py
   python data/scripts/validate_data.py   # Must output PASS (0 errors)
   ```
   *(Dec 9 refresh at **`10:45+05:30`** is valid offline until **`2026-12-09T16:45:00+05:30`**; re-run within `< 6h` before any later demo. Also run `python -m backend.manage warm-weather` while online to populate the 10-year `weather_archive` baseline for computed risk.)*
2. **Initialize & Seed Demo Database:**
   ```powershell
   $env:DEMO_MODE="1"; $env:AI_MODE="cache"; $env:AUTO_ALERTS_ENABLED="0"
   python -m backend.manage init-db
   python -m backend.manage seed-demo
   uvicorn backend.main:app --host 0.0.0.0 --port 8000 --workers 1
   ```
3. **Environment Safety Mode:**
   - **Software Demo / Dry-Run:** `DEMO_MODE=1`, `SMS_DRY_RUN=1`, `SMS_REAL_SEND_APPROVED=0`, `AI_MODE=cache` (replays all `105` recorded Dec 7 Gemini outputs + `5` generic fallbacks).
   - **Physical 3-Phone SMS Geo-Filter Proof (Blind Spot B — per [DEV010_TEST3_PROCEDURE.md](file:///c:/Users/mavli/team-nova-climate-agri/backend/docs/qa/DEV010_TEST3_PROCEDURE.md)):**
     * Requires `DEMO_MODE=0`, `OFFICER_INVITES_ENABLED=1`, `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `AUTO_ALERTS_ENABLED=0`, selectable `SMS_PROVIDER=twilio` (Twilio credentials) OR `SMS_PROVIDER=notify_lk` (`NOTIFY_USER_ID`, `NOTIFY_API_KEY`, `NOTIFY_SENDER_ID`, verified for Sri Lanka handset delivery), and `python -m backend.manage enroll-test-recipient --phone ... --ds ... --confirm-consent --evidence "..."` (verified with `preview-recipients`; max 2 KAL, 1 ANU; rollback immediately after via `revoke-test-recipients`).

---

## 2. Physical 3-Phone Geo-Filter Cast (`KAL ×2`, `ANU ×1`)

| Role | Phone Allocation | Assigned `ds_id` | Language | Expected SMS Result |
| :--- | :--- | :---: | :---: | :--- |
| **Farmer Phone 1 (`KAL #1`)** | Team Member Phone A (Twilio verified / synthetic `+94700000001` in dry-run) | `KAL-BUL` (Bulathsinhala) | `si` | **MUST RECEIVE** `KAL-BUL` flood alert (`92%`, ETA `6h`) |
| **Farmer Phone 2 (`KAL #2`)** | Team Member Phone B (Twilio verified / synthetic `+94700000002` in dry-run) | `KAL-AGA` (Agalawatta) | `ta` / `si` | **MUST RECEIVE** `KAL-AGA` flood alert (`88%`, ETA `8h`) |
| **Control Phone 3 (`ANU #1`)** | Team Member Phone C (Twilio verified / synthetic `+94700000004` in dry-run) | `ANU-THA` (Thambuttegama) | `si` | **MUST RECEIVE NOTHING (0 SMS)** — proves zero cross-DS geo-leak |

> **IMPORTANT SMS POLICY (`DEV-010`–`DEV-013`):** `POST /api/sms/inbound` exists only as a **signed Twilio simulation webhook** (`two_way_mode: "labelled_simulation"`), because Twilio does not support two-way inbound SMS for Sri Lanka. Outbound handset alerts must stay **one-way** (`<= 96` UTF-16 SI/TA, `<= 159` GSM-7 EN, zero raw `mm`, zero `"Reply 1 / 2"` prompts; for live Test #3, send an explicit `TEST ONLY` advisory). A simulated `"1"` reply **credits NO impact** — real Impact credits happen exclusively via Farmer PWA `POST /api/todo-complete`.

---

## 3. Live Walkthrough Script (10-Minute Sequence)

### Step A — Public Weather, Computed Risk & 72h Rescue Plans (`~1 min`)
1. Open public landing page or call `GET /api/weather/KAL-BUL` and `GET /api/weather/KAL-BUL/spray-window`.
2. Show plain-language Sinhala/Tamil/English conditions, **48h Safe Spray Window**, and `risk_status: "computed"` (`nova_prototype_risk_v1` with 10y historical monthly baseline). Signed-in users can also view localized 72h preparedness steps via `GET /api/rescue-plan/{ds_id}` (prototype guidance, legacy reply prompts stripped).
3. **Offline Fallback Proof (Optional):** Switch provider offline -> endpoint serves `data/fallback/weather_KAL-BUL.json` (`source: "fallback"`, `72+` contiguous `+05:30` hours, `spray_window_48h` stays operational).

### Step B — Officer Zone-Lock & Flood Simulation (`~2 min`)
1. Open Officer Portal -> Claim/Login for `KAL-BUL` using `AGRI-KAL-BUL-2026` (`POST /api/auth/officer-claim`, then re-submit to demonstrate **`403 DS_ALREADY_CLAIMED`**).
2. Click **"Simulate Monsoon Flood"** (`POST /api/demo/simulate-flood`):
   - **Kalutara 4 DS turn RED on 12-DS Leaflet Map:**
     * `KAL-BUL` (Bulathsinhala): **92% RED · ETA 6h**
     * `KAL-AGA` (Agalawatta): **88% RED · ETA 8h**
     * `KAL-PAL` (Palindanuwara): **84% RED · ETA 10h**
     * `KAL-BER` (Beruwala): **81% RED · ETA 12h**
   - Verify `automatic_dispatch: false` — no SMS fires without explicit officer approval.

### Step C — 3-Phone Geo-Filtered SMS Broadcast & Cooldown (`~2 min`)
1. `KAL-BUL` Officer sends prefilled Sinhala alert (`POST /api/alerts/send`):
   > `ගංවතුර අවදානම 92%, පැය 6කින්. කාණු පිරිසිදු කර පොහොර නවත්වන්න. App හි Done/SOS බලන්න`
2. `KAL-AGA` Officer sends prefilled Tamil alert (`POST /api/alerts/send`):
   > `வெள்ள அபாயம் 88%, 8 மணியில். வடிகால் சுத்தம் செய்க, உரம் இடாதீர். App Done/SOS`
3. **Verify Geo-Filter Gate (PASS / FAIL Criterion):**
   - **Phone A (`KAL-BUL`) & Phone B (`KAL-AGA`):** SMS received with localized instructions (zero raw `mm`, `<= 2` SMS segments).
   - **Phone C (`ANU-THA`):** **Zero SMS received**. Any SMS to `ANU-THA` or any non-Kalutara DS is an **IMMEDIATE TEST #3 FAIL**.
4. Press Send a second time on `KAL-BUL` within 30 minutes -> Backend returns **`429 SMS_COOLDOWN`**.
5. *(Optional Inbound Webhook Simulation)* Send signed Twilio request to `POST /api/sms/inbound` (`X-Twilio-Signature` + `SMS_INBOUND_URL`): `"1"` logs acknowledgement in `sms_replies` without crediting impact; `"2"` opens a bare SOS report (1/24h cap).

### Step D — Farmer PWA: Plant Doctor, Crop Plan & To-Do Impact (`~3 min`)
1. Log in as `KAL-BUL` Farmer (`+94700000001`, Phone A):
   - **Plant Doctor (`POST /api/plant-doctor`):** Upload `data/test_images/leaf_01.jpg` (`paddy`, `si`, `<= 2 MB` kept untouched by `image.js`). Rain Guard blocks unsafe spraying (`rain_prob >= 60%` or `rain >= 15 mm` -> `spray_now: false`, `ai_treatment_steps_suppressed: true`, zero chemical dosages).
   - **Beginner Soil Mode (`POST /api/crop-plan`):** Upload `data/test_images/soil_02.jpg`, budget `Rs. 50,000`, `1.0` acre -> deterministic LKR cost breakdown from `data/crops.json`.
   - **Universal Crop Explorer (`POST /api/crop-explorer`):** Query `paddy` (verified from DOA catalog, `verified: true`) and an unverified crop (`cucumber` / `mung`, grounded search sources) — **now wired live on FastAPI (`b536b8f`)**.
2. **Server-Issued Task Completion (`GET /api/todos/{plot_id}` -> `POST /api/todo-complete`):**
   - Complete drainage tasks on both plots (`f001_p1`: `2.5 ac`, `f001_p2`: `1.0 ac` via integer `{task_id}`).
   - Check Impact Counter (`GET /api/impact/me`): **`3.5 acres` protected -> `14,000 L` water · `52.5 kg` fertilizer · `Rs. 15,750` · `8.75 kWh` · `161.7 kg CO2e` avoided** (at `46.2 kg CO2e/acre`, labeled `model_estimate`).

### Step E — 1-Tap SOS Damage Report, Crop Balance & Reset (`~2 min`)
1. Log in as `KAL-AGA` Farmer (`+94700000002`, Phone B) -> submit **1-Tap SOS** (`POST /api/damage-report`, `2.0 acres` paddy, `Omatta`).
2. Switch back to Officer Portal -> inspect:
   - **Officer Overview KPIs, Scoped Farmers & Relief Queue (`GET /api/officer/dashboard`):** Shows scoped `registered_farmers` (`Active: N (7d)`), `N plots, X ac`, crop breakdown donut, masked-phone farmers table (`••••XXXX`), and SOS report with **`triage_service.py` AI triage** (`urgency`, `priority_score`) + `GET /api/damage-report/{report_id}` printable claim slip (no claim code leaked).
   - **Zero-Waste Crop Balance (`GET /api/officer/supply-demand`):** Shows `5 crops × 3 districts` with ratified `surplus_pct > 20` (`salvage_triggered`) and nearest-surplus transfers.
3. Click **Reset Demo** (`POST /api/demo/reset`) -> ends flood simulation cleanly while preserving accounts, impact totals, damage reports, and SMS cooldown state.
