# Team Nova — Project Instructions & Guardrails

## Project Overview
- **Project:** Team Nova — AI Kasthiram Buildathon 2026 (Track 2: Sustainability)
- **Solution:** Dual-Portal Sri Lankan Climate, Disaster & Crop Protection PWA + DS/GN Geo-Targeted Normal SMS Engine.
- **Note:** This is the ONLY `CLAUDE.md` in the repository.

## Pilot Scope (12 DS Divisions)
Use the strict `ds_id` format across all data, APIs, auth claims, and UI filters:
- **Kalutara (`KAL`):** `KAL-BUL`, `KAL-AGA`, `KAL-PAL`, `KAL-BER`
- **Anuradhapura (`ANU`):** `ANU-NUW`, `ANU-KEK`, `ANU-THA`, `ANU-MED`
- **Nuwara Eliya (`NUE`):** `NUE-NUE`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT`

## Core Rules

1. **Rule 1 (Read First):**
   Before writing any code, always read `<your-folder>/WORKSPACE.md` and `docs/api_contract.md`.

2. **Rule 2 (Folder & Branch Ownership — NEVER edit another member's folder):**
   - `ai/` → Member 1 (`feature/ai-agents`)
   - `backend/` & `frontend/` → Full-Stack Member (`feature/fullstack-app`)
   - `data/` & `docs/` → Data, QA & Pitch (`feature/data-qa-pitch`)

3. **Rule 3 (Locked API Contract):**
   - All JSON payloads and responses MUST use `snake_case`.
   - Success envelope:
     ```json
     {"status": "ok", "data": {...}, "error": null}
     ```
   - Error envelope:
     ```json
     {"status": "error", "data": null, "error": {"code": "...", "message": "..."}}
     ```
   - Never trust `ds_id` from a client request body for officers or farmers — always read `ds_id` from the authenticated JWT / DB record.

4. **Rule 4 (Deterministic vs AI):**
   - Risk %, ETA, authentication, SMS recipient filtering, and Impact Counter model-based estimates are strictly deterministic — NEVER AI-guessed.
   - Deterministic Impact Counter estimates per acre protected:
     - Water saved: `4000 L`
     - Fertilizer saved: `15 kg`
     - Cost saved: `Rs. 4500`
     - Energy saved: `2.5 kWh`
     - Emissions avoided: `46.2 kg CO2e` via `round(15*3 + 2.5*0.5, 1)`

5. **Rule 5 (Priority & Credits):**
   - Finish all **Core 16 features** before starting any Bonus WOW features.
   - DevFest AI Credits expire after Dec 7 — always support `AI_MODE=auto|live|cache`.

6. **Rule 6 (Security):**
   - NEVER commit `.env`, `data/officer_codes.json`, `*.db`, or `backend/uploads/`.

7. **Rule 7 (Language):**
   - Write all explanations to the user in clear **Sinhala Unicode (සිංහලෙන්)** (never Singlish).
   - Write all code, comments, JSON keys, and commit messages in clean **English**.
