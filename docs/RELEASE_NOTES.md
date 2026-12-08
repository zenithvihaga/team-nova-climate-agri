# Team Nova v1.0 Release Notes

## Member 1 — AI (nova_ai)

`nova_ai` (`ai/`) is a Python package imported by the FastAPI backend through
`backend/ai_adapter.py`. It has no HTTP endpoints. It is built on Google ADK and
Gemini (Vertex AI or AI Studio), and every function returns a Pydantic v2 model.
Full details are in [`ai/README.md`](../ai/README.md).

### AI modules

| Function | Core # | Gemini does | Python computes |
|---|---|---|---|
| `explain_risk` | #5 | Headline, 3 action steps and SMS text in si/ta/en, using `{risk_pct}` / `{eta_hours}` placeholders | Fills in the real risk % and ETA, derives the risk band (GREEN < 40, YELLOW 40–79, RED ≥ 80), removes digits and `mm` units, enforces the SMS length limit (96 units for si/ta, 159 GSM-7 units for en), and falls back to templates |
| `diagnose` | #9 Rain-Safe Plant Doctor | Chooses a `disease_id` from the catalog, writes treatment steps | Maps any id outside `diseases.json` (or belonging to another crop) to `unknown`; Rain Guard sets `spray_now`; writes the fixed `rain_warning` text; filters out dosages; adds the "meet your agriculture advisor" step when confidence < 0.5 |
| `plan_from_soil` | #7 Beginner Mode | Soil type and a crop ranking with short reasons | Keeps only crops that exist in the catalog; all costs come from `crops.json` × acres |
| `explore_crop` | #8 | For crops that are not verified: a short guide from the ADK `crop_search_agent` (Google Search Grounding) | The 5 verified crops (`crops.json`) are answered from data with no model call; `verified` is always `False` on the search path; `sources` are read from grounding metadata |
| `triage` | #13 | Urgency (HIGH/MEDIUM/LOW) and a one-sentence reason | Flood floor (a flood keyword with ≥ 2 acres means at least MEDIUM); `priority_score` = urgency base + acres |
| `run_feature` | — | — | Single entry point that dispatches deterministically by feature name (`risk`, `plant_doctor`, `soil_vision`, `crop_explorer`, `triage`); no LLM routing |
| ADK `nova_root` | — | Free-form agent use | Has 3 data tools (`get_crop_info`, `list_diseases`, `get_ds_info`) plus `AgentTool(crop_search_agent)` |

### Runtime modes

| `AI_MODE` | Behaviour (`nova_ai/client.py` `run_with_fallback`) |
|---|---|
| `cache` | Never calls Gemini. Returns the recorded response for the cache key, else `generic_<feature>.json`. |
| `live` | Calls Gemini and saves a successful result to the cache. Raises on failure (no fallback). |
| `auto` (default; also used for unknown values) | Calls Gemini and saves the result. On any error, including an empty key or project, returns the recorded response, else `generic_<feature>.json`. |

**Recommended settings:**
- Demo: `AI_MODE=cache` (no credits are needed).
- Production with credits: `AI_MODE=auto`.

**Configuration (names only):**
- `AI_MODE`
- `GEMINI_MODEL`: the `nova_ai` default is `gemini-3.5-flash`. The backend pushes its own setting into `nova_ai`.
- `AI_TIMEOUT_S`: default 12 s.
- `NOVA_DATA_DIR`
- Vertex AI: `GOOGLE_GENAI_USE_VERTEXAI`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`.
- AI Studio: `GEMINI_API_KEY`.

### Verification

- Offline test suite: `214 passed in 2.22s` (run with `AI_MODE=cache`).
- Offline cache: 110 files in `ai/nova_ai/cache/`, made up of 105 recorded responses and 5 `generic_<feature>.json` fallbacks.

  | Feature | si | ta | en | Total |
  |---|---|---|---|---|
  | `risk` | 12 | 12 | 12 | 36 |
  | `plant_doctor` | 8 | 8 | 8 | 24 |
  | `soil_vision` | 3 | 3 | 3 | 9 |
  | `crop_explorer` | 6 | 6 | 6 | 18 |
  | `triage` | 6 | 6 | 6 | 18 |

- Responses were recorded from live Gemini on Dec 7 and are replayed offline. All 105 demo inputs in `data/demo_inputs.json` hit their recorded file.
- To reproduce:

  ```powershell
  $env:AI_MODE="cache"; python -m pytest ai -q
  ```

### Safety guardrails

- **Gemini never produces user-facing numbers.** All of the following are set by code:
  - Risk % and ETA: supplied by the backend (`backend/risk.py`); `nova_ai` only fills placeholders.
  - Costs: from `crops.json`.
  - Impact numbers: from `impact_factors.json`, in the backend.
  - `spray_now`: the Rain Guard blocks spraying when rain probability is ≥ 60% or rain is ≥ 15 mm in 48 h. It also blocks spraying when the disease is unknown or confidence is < 0.5.
  - `priority_score` and the triage flood floor.
  - Crop explorer `verified` / `sources`: from `crops.json` or the grounding metadata.
- Disease ids come only from `diseases.json`. Dosage patterns are removed from treatment steps.
- Farmer, report and crop-name text is treated as untrusted data (prompt-injection guard). Triage reports are sanitized and wrapped in delimiters.
- Pydantic v2 validates every input and output. Invalid caller input raises `ValueError`.
- No secrets are in the code or the cache. Cache files hold no keys, image bytes, local paths or phone numbers.

### Known limits

- There is no live AI after Dec 7 (the credits expired). The demo serves recorded responses, and inputs outside `data/demo_inputs.json` get the generic fallback.
- The UI re-encodes every uploaded photo in the browser (`frontend/src/utils/image.js`: JPEG quality 0.82, longest edge scaled down to at most 1024 px). This happens for every image, with no size threshold. The re-encoded bytes differ from the recorded test images, so UI uploads miss the image cache and get the generic fallback (no error).
- Search Grounding sources are Vertex AI redirect links (`vertexaisearch.cloud.google.com/grounding-api-redirect/...`), stored without titles.
- `run_feature` routes the 5 features deterministically. `nova_root` is not their router; it is available for free-form use.
- Sinhala and Tamil voice output uses the browser's `speechSynthesis`, so it depends on the TTS voices installed on the phone.

## Member 2 — Backend

_To be completed by Member 2._

## Member 3 — Frontend

_To be completed by Member 3._

## Member 4 — Data, QA & Pitch

_To be completed by Member 4._
