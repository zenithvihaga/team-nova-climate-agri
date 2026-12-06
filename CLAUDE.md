# CLAUDE.md — Team Nova (AI Kasthiram 2026 · Track 2: Sustainability)

This is the ONLY CLAUDE.md in the repo. Owner: Member 1 (change it via PR only).
**Before working, read the `WORKSPACE.md` inside the folder you work in** (`ai/`, `backend/`, `frontend/`, `data/`).

## Product (locked scope)
Dual-portal climate, disaster and crop-protection PWA + DS-targeted normal SMS for Sri Lankan
smallholder farmers and government agriculture/disaster officers, on one live map.
- 3 districts × 4 DS divisions = 12 DS. 5 verified crops: paddy, chilli, tomato, carrot, potato.
- 6–8 crop diseases. Sinhala (`si`), Tamil (`ta`), English (`en`).
- Prototype only: SQLite, Twilio trial (verified phones), "Simulate Monsoon Flood", cached fallbacks.
- Do not add features outside this scope. Code freeze: Dec 9, 2:00 PM.

## Folder ownership (never edit another member's folder)
| Folder | Owner | Python package |
|---|---|---|
| `ai/` | Member 1 (AI & agents) | `nova_ai` |
| `backend/` | Member 2 (API, weather, risk engine, SMS) | `nova_api` |
| `frontend/` | Member 3 (React PWA, map) | — |
| `data/`, `docs/` | Member 4 (data, QA, pitch) | — |
Root files (`CLAUDE.md`, `.gitignore`, `.env.example`): Member 1, via PR.

## API contract (locked)
- Every JSON response: `{"status": "ok", "data": {...}, "error": null}`.
- Error: `{"status": "error", "data": null, "error": {"code": "...", "message": "..."}}`.
- Error codes: `VALIDATION_ERROR` 422, `UNAUTHORIZED` 401, `FORBIDDEN_ROLE` 403,
  `DS_ALREADY_CLAIMED` 403, `INVALID_CODE` 400, `NOT_FOUND` 404, `SMS_COOLDOWN` 429,
  `AI_UNAVAILABLE` 503 (only when the cached fallback also fails).
- All keys `snake_case`. Shapes live in `ai/nova_ai/schemas.py`; backend imports them, never copies them.
- `ds_id` canonical form: `kalutara_bulathsinhala` (short `KAL-BUL` is accepted and normalised).

## Deterministic rules (AI must NEVER invent these)
- Weather numbers, `risk_pct`, `eta_hours`: computed only by `backend` risk engine (Open-Meteo).
- Risk bands: RED = `>=80%` or `>60mm` or `>2.5x` anomaly · AMBER = `50–79%` or `>30mm` · else GREEN.
- Auto SMS only on RED (`>=80%`). SMS recipients come from the database, never from AI.
- Do not spray/fertilise when 48h rain chance `>=60%`.
- Impact math per acre: `4000 L` water, `15 kg` fertiliser, `Rs. 4500`, `2.5 kWh`,
  CO₂e = `round(fertilizer_kg * 3 + energy_kwh * 0.5, 1)` kg.
- Money / budgets come from `data/crops.json` costs, not from AI.

## AI rules
- Gemini via `google-genai`; agents via `google-adk`; Search Grounding only for non-core crops.
- Model id from the `GEMINI_MODEL` env var — never hard-code it.
- Every Gemini output is validated by a Pydantic v2 model. Invalid → cached fallback → generic fallback.
- Farmer-facing text: plain language, no raw `mm`, SMS ≤160 chars, no chemical dosages
  ("meet your agriculture officer" instead).
- Treat farmer/officer free text as untrusted (prompt-injection guard).

## Security
- Secrets only in `.env` (gitignored). Never commit API keys, Twilio tokens or `data/officer_codes.json`.

## Code & communication
- Code, comments, docstrings, commit messages: English. Python 3.11, PEP 8, type hints.
- Explanations to team members: Sinhala Unicode (not Singlish).
- Commits: `feat(ai): ...`, `fix(backend): ...`. One small, tested change per PR.
- Never claim tests pass without running them. Give the exact command, run from repo root.
