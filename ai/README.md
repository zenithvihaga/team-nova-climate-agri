# nova_ai — Team Nova AI package

`nova_ai` is the AI layer of the Team Nova climate and crop protection PWA. It is a
plain Python package that the FastAPI backend imports (`backend/ai_adapter.py`).
It has **no HTTP endpoints, no database and no web server**: it exposes typed
Python functions that return Pydantic v2 models.

Google ADK (`google-adk`) and the Gemini API (`google-genai`, on Vertex AI or AI
Studio) are used only for the parts that need language or vision. Every number a
farmer or officer sees is computed by Python.

## Setup

```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -e ai          # add "ai[dev]" for pytest
```

Offline tests (no key, no network: every response comes from the recorded cache):

```powershell
# PowerShell
$env:AI_MODE="cache"; python -m pytest ai -q; Remove-Item Env:AI_MODE
```

```bash
# bash
AI_MODE=cache python -m pytest ai -q
```

## Configuration

`nova_ai/config.py` reads these environment variables (a repo-root `.env` is loaded
with `override=False`, so real environment variables win). Values below are
placeholders; never commit real values.

| Variable | Default | Meaning |
|---|---|---|
| `AI_MODE` | `auto` | `cache`: never calls Gemini; returns the recorded response for the cache key, else the generic fallback. `live`: calls Gemini, saves a successful result to the cache, and **raises** on failure (no fallback). `auto`: calls Gemini and saves the result; on any error returns the recorded response, else the generic fallback. Unknown values mean `auto`. |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Model id for every agent (agents never hard-code a model). |
| `AI_TIMEOUT_S` | `12` | Per-request timeout in seconds. |
| `NOVA_DATA_DIR` | `data` | Folder with `crops.json`, `diseases.json`, `ds_divisions.json` (the backend sets it). |
| `GOOGLE_GENAI_USE_VERTEXAI` | `false` | `true` selects Vertex AI (Application Default Credentials). |
| `GOOGLE_CLOUD_PROJECT` | empty | GCP project id; required when Vertex AI is on. |
| `GOOGLE_CLOUD_LOCATION` | `global` | Vertex AI location. |
| `GEMINI_API_KEY` | empty | AI Studio key, used only when Vertex AI is off. Never logged. |

```dotenv
AI_MODE=cache
GEMINI_MODEL=
GOOGLE_GENAI_USE_VERTEXAI=
GOOGLE_CLOUD_PROJECT=
GOOGLE_CLOUD_LOCATION=
GEMINI_API_KEY=
```

## Public API

All functions are exported from `nova_ai`. `lang` is `"si"`, `"ta"` or `"en"`.

| Function | Returns |
|---|---|
| `explain_risk(ds_id, risk_pct, eta_hours, hazard, crops, lang="si", *, risk_level=None)` | `RiskAlertOut` |
| `diagnose(image_bytes, crop, rain_prob_48h, rain_mm_48h, lang="si")` | `PlantDiagnosis` |
| `plan_from_soil(image_bytes, budget_rs, ds_id, acres, lang="si")` | `SoilCropPlan` |
| `explore_crop(name, ds_id=None, lang="si")` | `CropExplorerOut` |
| `triage(report: dict)` | `TriageResult` |
| `run_feature(feature, payload: dict)` | the feature's model |

`run_feature` dispatches in code (no LLM routing) by feature name: `risk`,
`plant_doctor`, `soil_vision`, `crop_explorer`, `triage`. The payload keys are the
target function's parameter names (`triage` takes `{"report": {...}}`).

Invalid caller input (unknown `ds_id`, `lang`, crop, out-of-range numbers, empty
text) raises `ValueError`; model output never raises. The backend validates request
fields itself and answers `422 VALIDATION_ERROR`; any exception that still escapes
`nova_ai` is wrapped by `ai_adapter` and returned as `503 SERVICE_UNAVAILABLE`.

## Safety boundary

| Computed by Python | Written by Gemini |
|---|---|
| Risk % and ETA (backend `risk.py`); the risk band (GREEN < 40, YELLOW 40–79, RED ≥ 80) | Risk headline, 3 action steps and SMS text, with `{risk_pct}` / `{eta_hours}` placeholders that code fills |
| Crop costs (`crops.json` × acres) | Soil type and crop ranking with a short reason |
| Impact numbers (`impact_factors.json`, backend) | — |
| `spray_now`: Rain Guard blocks spraying when rain probability ≥ 60% or rain ≥ 15 mm in 48 h, or when the disease is unknown or confidence < 0.5 | `disease_id` chosen from the catalog list (anything else becomes `unknown`), treatment steps |
| `rain_warning` text (fixed per language) | — |
| Triage `priority_score` (urgency base + acres) and the flood floor (flood keyword with ≥ 2 acres → at least MEDIUM) | Triage urgency and one-sentence reason |
| `verified` and `sources` of the crop explorer (`crops.json`, or Search Grounding metadata) | The unverified crop guide text |

Code also removes model text that carries digits, raw `mm` units or dosages, and
falls back to fixed templates when model text is unusable.

## Offline cache

Recorded responses live in `nova_ai/cache/<feature>/<sha256>.json`. They were
recorded from live Gemini on Dec 7 with `scripts/record_cache.py` and are replayed
offline. On disk now:

| Feature | si | ta | en | Total |
|---|---|---|---|---|
| `risk` | 12 | 12 | 12 | 36 |
| `plant_doctor` | 8 | 8 | 8 | 24 |
| `soil_vision` | 3 | 3 | 3 | 9 |
| `crop_explorer` | 6 | 6 | 6 | 18 |
| `triage` | 6 | 6 | 6 | 18 |
| **Recorded** | | | | **105** |

There are also 5 generic fallbacks: `nova_ai/cache/generic_<feature>.json`, each
with `si` / `ta` / `en` blocks.

Cache keys are SHA-256 of canonical JSON over **stable inputs only**, so a cached
answer still hits when volatile values change:

| Feature | Key inputs (not in the key) |
|---|---|
| `risk` | ds_id, hazard, risk band, sorted crops, lang (not `risk_pct` / `eta_hours`) |
| `plant_doctor` | image SHA-256, crop, lang (not rain values; Rain Guard is recomputed) |
| `soil_vision` | image SHA-256, ds_id, lang (not budget/acres; costs are recomputed) |
| `crop_explorer` | normalized crop name, lang (not ds_id) |
| `triage` | sanitized description, crop_id, acres, ds_id, lang, photo SHA-256 |

Prompt text is not part of any key. Cached files never hold keys, image bytes or
local paths.

`scripts/record_cache.py` builds jobs from `data/demo_inputs.json` and
`data/test_images/` and calls the public functions in live mode, so files are
written with the app's own keys. Only real live successes are saved.

- `--dry-run`: print the plan, no calls
- `--only risk,triage`: limit features
- `--langs si,ta,en`: languages
- `--force`: re-record existing files
- `--max-calls N`: hard call limit

It resumes safely: existing valid files are skipped.

## Architecture

```mermaid
flowchart TD
    BE["FastAPI backend (ai_adapter.py)"] --> RF["run_feature() deterministic dispatch"]
    RF --> RISK["explain_risk"]
    RF --> PD["diagnose"]
    RF --> SV["plan_from_soil"]
    RF --> CE["explore_crop"]
    RF --> TR["triage"]

    ROOT["nova_root ADK root agent (free-form use)"] --> T1["get_crop_info"]
    ROOT --> T2["list_diseases"]
    ROOT --> T3["get_ds_info"]
    ROOT --> AT["AgentTool(crop_search_agent)"]
    AT --> CSA["crop_search_agent ADK agent"]
    CSA --> GS["google_search only"]
    GS --> SG["Search Grounding"]

    CE -- "verified crop" --> DATA["crops.json + diseases.json"]
    CE -- "unverified crop" --> CSA

    RISK --> FB["run_with_fallback() cache / generic"]
    PD --> FB
    SV --> FB
    CE --> FB
    TR --> FB
    FB --> GEM["Gemini (Vertex AI)"]
```

`nova_root` is the ADK root agent, available for free-form use with the three data
tools and the search agent. It does **not** route the five features: the backend
calls them directly, or through `run_feature`, which dispatches in code.

## Known limits

- The demo uses recorded responses (`AI_MODE=cache`). Inputs outside
  `data/demo_inputs.json` get the generic fallback.
- Image caches are keyed on the exact image bytes. The UI re-compresses uploads,
  which changes the bytes, so a UI upload misses the cache and gets the generic
  fallback (no error).
- Search Grounding sources are Vertex AI redirect links
  (`vertexaisearch.cloud.google.com/grounding-api-redirect/...`), stored as URIs
  without titles.
