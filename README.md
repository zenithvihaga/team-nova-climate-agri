# AgriNova — Climate-Smart Agriculture & Disaster Resilience AI (Team Nova)

**AI Kasthiram Buildathon 2026 · DevFest Sri Lanka · Track: Sustainability**  
*Trilingual (EN / SI / TA + Singlish & Tanglish) Dual-Portal Web Application + Zone-Locked Live SMS Engine for Sri Lankan Farmers & Agricultural Officers*

- **Future Vision Video (60s — Beyond the Farm):** [Watch on Google Drive](https://drive.google.com/file/d/1h6Z2CTMtIfDF4o4lU-cRDUo45GSKObvj/view?usp=sharing)
- **Pitch & Docs:** `docs/AgriNova_Pitch_Deck.pdf` · `docs/api_contract.md` · `docs/qa/test3_dec08.md`

---

## 1. Project Overview
AgriNova connects Sri Lankan smallholder farmers (on smartphones or basic feature phones) and Divisional Secretariat (DS) Agricultural Officers in one closed-loop climate-resilience platform. **Google Gemini (`gemini-3.5-flash`) + Google ADK** operate inside deterministic Python truth guardrails (72-hour climate risk index, 48-hour Rain-Guard spray safety, zone-locked Officer RBAC, 5-gate Notify.lk live SMS controls, and deterministic water/fertilizer/kWh/CO2e/LKR savings).

> **Prototype Scope:** Covers 12 DS divisions across Kalutara (Wet), Anuradhapura (Dry), and Nuwara Eliya (Up-Country) and 5 pilot crops (`paddy`, `chilli`, `tomato`, `carrot`, `potato`). Climate risk banners are clearly labeled as prototype rule-based indices—not official DMC or Meteorology Department warnings.

---

## 2. Key Features

### Farmer Portal (Trilingual EN / SI / TA)
- **Live 72h Weather & Climate Risk:** Open-Meteo hourly forecast with cached 12-DS fallback, Green/Yellow/Red risk index, and safe field spray windows.
- **My Farm & Beginner Soil Vision:** Plot management plus multimodal Gemini soil-photo assessment, ranked suitable crops, and a 4-part per-acre LKR cost breakdown (Seed, Fertilizer, Labour, Machinery).
- **Smart Daily Farming Tasks & Impact Tracker:** One-tap protective actions (e.g., skip irrigation, defer fertilizer before rain) that deterministically calculate water (L), fertilizer (kg), pump kWh, CO2e, and LKR savings.
- **AI Plant Doctor (Rain-Safe Vision):** Multimodal Gemini leaf diagnosis paired with deterministic 48h Rain-Guard safety warnings and non-chemical DOA prevention steps.
- **Universal AI Crop Explorer:** Verified pilot crop specs plus Google Search-grounded guides via ADK with Singlish/Tanglish/typo crop name resolution.
- **Disaster Protection & One-Tap SOS:** Verified Sri Lankan emergency hotlines (`117` DMC, `1920` DOA, `119`/`1990`) and one-tap plot damage/SOS reporting.
- **Live Gemini AI Assistant (`POST /api/ai/chat`):** Floating trilingual assistant supporting English, Sinhala, Tamil, Singlish, and Tanglish with IP rate limiting and safe fallback.

### Agricultural Officer Portal (Zone-Locked DS RBAC)
- **Geospatial DS Risk Map & Analytics:** Leaflet map scoped strictly to the officer's authorized DS division, Crop Intelligence, and privacy-masked Farmer Directory.
- **Geo-Targeted Live SMS (`Notify.lk`):** 5-gate server-protected live trilingual SMS dispatch verified end-to-end on real Sri Lankan mobile phones (`SLTMobitel`), reaching feature-phone farmers without internet.
- **Relief Triage, Zero-Waste Supply & PDF Reports:** Prioritized SOS damage triage queue, regional crop surplus/deficit transfer guidance, and print-ready PDF report generation.

---

## 3. System Architecture

```mermaid
flowchart TD
    UI["React + Vite Frontend<br/>(EN / SI / TA)"] --> FP["Farmer Portal"]
    UI --> OP["Officer Portal<br/>(Zone-Locked RBAC)"]

    FP --> API["FastAPI Backend<br/>(JWT + Rate Limits)"]
    OP --> API

    API --> DB["SQLite (nova.db)<br/>Plots, Tasks & SOS"]
    API --> M4["M4 Deterministic Engine<br/>Risk Index & Rain-Guard"]
    API --> SMS["5-Gate SMS Controller<br/>(EN / SI / TA)"]
    API --> CHAT["/api/ai/chat<br/>Trilingual Assistant"]
    API --> AI["ai_adapter.py<br/>run_feature()"]

    M4 --> OM["Open-Meteo 72h<br/>Weather API"]
    M4 --> DATA["crops.json +<br/>ds_divisions.json"]
    SMS --> NTF["Notify.lk Gateway<br/>(Live Feature-Phone SMS)"]

    AI --> R1["explain_risk"]
    AI --> R2["diagnose (Plant Vision)"]
    AI --> R3["plan_from_soil (Soil Vision)"]
    AI --> R4["triage"]
    AI --> R5["explore_crop"]

    R1 --> FB["run_with_fallback()<br/>Timeout + 117/1920 Safe"]
    R2 --> FB
    R3 --> FB
    R4 --> FB
    CHAT --> FB
    R5 -->|"verified crop"| DATA
    R5 -->|"unverified crop"| CS["crop_search_agent (ADK)"]

    FB --> GEM["Gemini API<br/>(gemini-3.5-flash · AI Studio)"]

    ROOT["nova_root (ADK Root Agent)"] --> T1["get_crop_info"]
    ROOT --> T2["list_diseases"]
    ROOT --> T3["get_ds_info"]
    ROOT --> T4["AgentTool(crop_search_agent)"]
    T4 --> CS
    CS --> GS["google_search Grounding"]
```

---

## 4. Verified Automated Tests
- **Backend (`pytest backend -q`):** `653 passed, 7 skipped` (including `/api/ai/chat`, RBAC zone-lock, Rain-Guard, Notify.lk SMS gates)
- **AI / ADK (`cd ai && pytest tests -q`):** `215 passed` (schemas, safety guardrails, Singlish/Tanglish crop search, fallback)
- **Frontend (`cd frontend && npm test`):** `34 passed` Vitest tests + clean production `npm run build`
- **Data Truth Validator (`python data/scripts/validate_data.py`):** `RESULT: PASS` (0 errors)

---

## 5. Quick Setup & Run Instructions

### Backend (FastAPI — Port 8000)
```powershell
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend\requirements.txt

$env:NOVA_SKIP_DOTENV = "1"
$env:JWT_SECRET = "local-dev-secret-at-least-32-bytes-long-12345678"
$env:DEMO_MODE = "1"
$env:SMS_DRY_RUN = "1"
$env:AI_MODE = "auto"
$env:GEMINI_MODEL = "gemini-3.5-flash"
$env:GEMINI_API_KEY = "YOUR_GOOGLE_AI_STUDIO_KEY"
$env:NOVA_DATA_DIR = "data"
$env:NOVA_AI_PATH = "ai"

python -m backend.manage init-db
python -m backend.manage seed-demo
uvicorn backend.main:app --reload --port 8000
```

### Frontend (React + Vite — Port 5173)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (Demo Farmer: `0700000001` / `NovaDemo#2026` · Demo Officer Claim Codes: `AGRI-KAL-BUL-2026`, `AGRI-ANU-KEK-2026`).
