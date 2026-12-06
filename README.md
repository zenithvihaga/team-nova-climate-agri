<h1 align="center">Team Nova — Climate-Smart Agri &amp; Disaster AI</h1>

<p align="center">
  <strong>AI Kasthiram 2026 · DevFest Sri Lanka · Track 2: Sustainability</strong><br/>
  Dual-Portal PWA + DS/GN Geo-Targeted Normal SMS for Sri Lankan Farmers &amp; Government Officers
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Google%20AI-Gemini%204%20%2B%20ADK-14532d?style=for-the-badge&amp;logo=google" alt="Gemini 4" />
  <img src="https://img.shields.io/badge/Frontend-React%20PWA%20%2B%20Leaflet-1d4ed8?style=for-the-badge&amp;logo=react" alt="React PWA" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20Twilio%20SMS-b45309?style=for-the-badge&amp;logo=fastapi" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Languages-සිංහල%20|%20தமிழ்%20|%20EN-065f46?style=for-the-badge" alt="Trilingual" />
</p>

## Why This Matters
- **Problem:** Sri Lankan farmers lose crops and fertilizer to sudden floods/rain, technical `mm` weather reports aren't actionable, and rural button-phone users miss internet-only alerts.
- **Solution:** One **Dual-Portal PWA + Normal SMS Engine** connecting Farmers and Government Officers across **3 Districts × 4 DS Divisions (12 DS)** in Sinhala, Tamil, and English.

## Core Features

### Farmer Portal (Mobile-First PWA)
- **Live + 5–10 Yr Weather Alerts (% + ETA):** Plain Sinhala/Tamil impact warnings (no raw `mm`) + 1-Click Voice Play.
- **48h Safe Spray Window:** Hourly rain/wind green bar showing the safest time to apply fertilizer or spray.
- **Rain-Safe Vision Plant Doctor:** Leaf photo + live humidity/rain → accurate disease cure &amp; rain-safe timing.
- **Multi-Plot Smart To-Do &amp; Impact Counter:** 1-Tap daily actions auto-track saved **Water (L), Fertilizer (kg), Energy (kWh), CO₂e (kg), and LKR**.
- **Beginner Soil Mode &amp; Crop Explorer:** Soil photo check + Success % + Rough Budget + 5 Verified Crops + any crop via Gemini Search Grounding.
- **72h Rescue Plan &amp; 1-Tap SOS:** Pre-storm harvest salvage steps + instant damage reporting.

### Government Officer Portal (Desktop Map)
- **Jurisdiction Zone-Lock:** Special DS codes (`AGRI-KAL-BUL-2026`) lock each area to its verified officer.
- **DS/GN Geo-Targeted Twilio SMS:** Auto-triggers on Red alerts (`>=80%`) + 1-Click broadcasts strictly to affected DS divisions.
- **AI Relief Triage &amp; Claim Slip:** Cross-checks SOS reports with live rainfall to rank HIGH/MED/LOW priority + 1-Click printable Claim Slip.
- **Crop Balance &amp; Simulate Flood Demo:** Prevents regional surplus/shortages + 1-Click live flood SMS simulation.

## Tech Stack
- **AI &amp; Agents:** Google **Gemini 4** (`google-genai`), Google ADK (`google-adk`), Gemini Google Search Grounding, Pydantic v2.
- **Backend &amp; Data:** Python 3.11, FastAPI, SQLite / Firestore, `APScheduler`, Open-Meteo APIs, Twilio SMS.
- **Frontend &amp; Hosting:** React 18 (Vite), Tailwind CSS, Leaflet Map, PWA (`manifest.json`), Firebase Hosting &amp; Google Cloud Run.

## Quick Start
```bash
# 1. Backend (Run from repo root)
python -m venv .venv
.\.venv\Scripts\activate
pip install -r backend/requirements.txt
cp .env.example .env
uvicorn backend.main:app --reload

# 2. Frontend
cd frontend
npm install
npm run dev
```

## Team Nova
- **Member 1 (Team Lead):** AI &amp; Gemini Agents (`ai_agents/`)
- **Member 2:** Backend, Weather &amp; Twilio SMS (`backend/`)
- **Member 3:** Frontend, Leaflet Map &amp; PWA (`frontend/`)
- **Member 4:** Data, QA, Deploy &amp; Pitch (`data/`, `docs/`)
