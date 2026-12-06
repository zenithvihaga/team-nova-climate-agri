# ai/WORKSPACE.md — Member 1 (AI & Agents)

Read the root `CLAUDE.md` first. This file adds the rules for `ai/` only.

## Layout
```
ai/
├── WORKSPACE.md        this file
├── pyproject.toml      package nova_ai  (pip install -e ai)
├── nova_ai/
│   ├── __init__.py     public functions the backend imports
│   ├── config.py       env settings: GEMINI_API_KEY, GEMINI_MODEL, AI_MODE, AI_TIMEOUT_S
│   ├── schemas.py      Pydantic v2 contract (DONE)
│   ├── client.py       generate_json(): Gemini call + timeout + 1 retry + validation
│   ├── fallback.py     cache_key(), load/save cached JSON, generic fallback
│   ├── prompts/        one .md system prompt per agent
│   ├── agents/         risk_agent, plant_doctor_agent, soil_vision_agent,
│   │                   crop_explorer_agent, triage_agent, orchestrator (ADK)
│   └── cache/          recorded Gemini responses (*.json, committed)
└── tests/              pytest
```

## Rules
1. Do not create HTTP endpoints. Export plain Python functions; the backend wraps them.
2. Inputs with numbers come from the backend (`WeatherData` etc.). Gemini returns text only.
3. Every agent function must return a valid schema object even when Gemini fails:
   live → cache → generic fallback (`AI_MODE=live|cache|auto`, default `auto`).
4. Never edit `backend/`, `frontend/`, `data/`. Read `data/*.json` through `NOVA_DATA_DIR`.
5. Each new file ships with a pytest test that runs without an API key.

## Commands (run from repo root)
```
pip install -e ai
python -m pytest ai/tests -q
```
