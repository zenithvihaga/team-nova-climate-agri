# Backend integration handover (v1.0)

**For:** Team Lead and system integration engineer. **From:** M2 (backend). **Date:** 2026-12-08.

| Item | Value |
|---|---|
| Repository | https://github.com/zenithvihaga/team-nova-climate-agri |
| Branch | `feature/fullstack-app` |
| Backend commit | the commit that adds this file: `git log -1 --format=%H -- backend/docs/INTEGRATION_HANDOVER.md` |
| Parent | `b4b9ee6a77ed43e83307e26389026a8a26ebea6a` |
| Verdict | **Backend: ready for system integration. Full application: not ready** |

Full evidence: `qa/DEV013_FINAL_BACKEND_ACCEPTANCE.md`. It was written before the commit; its
sections M, N and Q (git state and push procedure) are superseded by this file.

## Not yet done

* **No Docker image has been built** and nothing is deployed.
* **No browser end-to-end acceptance** has run.
* **No real SMS** was sent and no live AI was called.

## Merge into `dev`

This branch alone cannot run the AI and data features: it needs the `ai/` and `data/` folders
of `dev`. `dev` has not changed `backend/`, so the merge has no conflicts.

```powershell
git fetch origin
git switch -c integrate/backend origin/dev
git merge --no-ff origin/feature/fullstack-app
# run the setup and tests below, then open the pull request or push as the team agrees
```

## Setup (Python 3.11, tested with 3.11.9; PowerShell, repository root)

```powershell
py -3.11 -m venv backend\.venv        # skip if it exists
$py = "backend\.venv\Scripts\python.exe"
& $py -m pip install -r backend/requirements.txt    # an older venv must be upgraded
```

Tests (the three `NOVA_*` variables enable the tests that use M1 and M4 files):

```powershell
$env:AI_MODE = "cache"; $env:NOVA_SKIP_DOTENV = "1"
$env:NOVA_AI_TEST_PATH = "$PWD\ai"; $env:NOVA_AI_TEST_DATA = "$PWD\data"
$env:NOVA_M4_FALLBACK_DIR = "$PWD\data\fallback"
& $py -m pytest backend/tests -q
Remove-Item Env:NOVA_AI_TEST_PATH, Env:NOVA_AI_TEST_DATA, Env:NOVA_M4_FALLBACK_DIR
```

Demo start:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$env:JWT_SECRET = [Convert]::ToBase64String($b)
$env:NOVA_SKIP_DOTENV = "1"; $env:DEMO_MODE = "1"; $env:AI_MODE = "cache"
$env:SMS_DRY_RUN = "1"; $env:SMS_REAL_SEND_APPROVED = "0"; $env:AUTO_ALERTS_ENABLED = "0"
$env:CORS_ORIGINS = "http://localhost:5173"
& $py -m backend.manage init-db
& $py -m backend.manage seed-demo
& $py -m backend.manage warm-weather      # while online, before an offline demo
& $py -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Seeded farmers start at `+94700000001`, password `NovaDemo#2026` (public demo value). An
officer registers with `POST /api/auth/officer-claim` and code `AGRI-{DS}-2026`, for example
`AGRI-KAL-BUL-2026`; one officer per DS.

## Environment variables

| Name | Safe default | Note |
|---|---|---|
| `JWT_SECRET` | none, **required** | 32 random bytes or more; never commit |
| `DEMO_MODE` | `0` | `1` for the demo only |
| `AI_MODE` | `auto` (set `cache`) | `auto`/`live` spend credits and need `GEMINI_API_KEY` |
| `SMS_DRY_RUN` | `1` | |
| `SMS_REAL_SEND_APPROVED` | `0` | second, independent gate for real SMS |
| `AUTO_ALERTS_ENABLED` | `0` | with `AUTO_ALERTS_INTERVAL_MIN`, `AUTO_ALERT_LANG` |
| `CORS_ORIGINS` | `http://localhost:5173` | exact origins, `*` is refused |
| `TRUST_PROXY_HEADERS` | `0` | `1` only behind the Cloud Run proxy |
| `DB_PATH` | `backend/nova.db` | |
| `NOVA_DATA_DIR`, `NOVA_AI_PATH` | `<repo>/data`, `<repo>/ai` | |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `SMS_INBOUND_URL` | empty | real SMS and signed reply simulation |

Others are listed in `../WORKSPACE.md`.

## API

All responses are `{status, data, error}`, except the webhook's TwiML acknowledgement.

| Access | Routes |
|---|---|
| Public | `GET /health` · `POST /api/auth/login`, `/farmer-register` (demo mode), `/officer-claim` · `GET /api/weather/{ds_id}`, `/api/weather/{ds_id}/spray-window` |
| Farmer | `GET,POST /api/plots` · `GET /api/todos/{plot_id}` · `POST /api/todo-complete` · `GET /api/impact/me` · `POST /api/damage-report` · `POST /api/plant-doctor`, `/api/crop-plan`, `/api/crop-explorer` |
| Officer (own DS) | `GET /api/officer/dashboard`, `/api/officer/supply-demand` · `POST /api/alerts/send` · `POST /api/demo/simulate-flood`, `/api/demo/reset` |
| Signed in | `GET /api/rescue-plan/{ds_id}` (own DS) · `GET /api/damage-report/{report_id}` (owner or same-DS officer) |
| Provider signature | `POST /api/sms/inbound` |

Database migrations 002-018 run at startup, transactionally and without deleting rows.

## Test evidence

| Check | Result |
|---|---|
| Backend suite, working tree and simulated merge with `dev` and `feature/frontend` | 611 passed, 0 failed, on each |
| AI suite, cache mode | 214 passed |
| Loopback HTTP | 20/20 and 16/16; repeated on the files of this commit with `dev`'s `ai/` and `data/` |

## Frontend requirements (M3)

1. **Never show unknown, stale or unavailable risk as safe or green.**
   `components/AlertBanner.jsx` currently falls back to `'green'`.
2. The TypeScript UI on `feature/frontend` (`28b9f01`) imports `frontend/src/lib/`, which the
   root `.gitignore` rule `lib/` keeps out of git, and it calls API paths that do not exist.
   Decide which UI is demonstrated (recommended: the JSX UI on `dev`).
3. JSX UI field names: `claim_code`; `/api/demo/reset`; `/api/officer/supply-demand`;
   `ds_markers`; `tasks` and `{task_id, plot_id}`; `top_crops`; upload the SOS image as
   multipart `photo`; supply-demand `entries[].salvage_triggered` and `salvage.transfers`.
4. Send demo photos unchanged: cache hits need the original bytes.

File and line details: DEV-013 record, section L.

## Limits of providers and deployment

* **Offline weather:** a fallback forecast is current for six hours only. Refresh with
  `data/scripts/fetch_fallback_weather.py` before an offline demo (the committed files are
  good until about 20:00 on 2026-12-08) and run `warm-weather` for the ten-year baselines.
* **Real SMS** needs a delivery path accepted by Sri Lankan carriers (registered Sender ID),
  verified and consenting recipients, and explicit approval. Procedure:
  `qa/DEV010_TEST3_PROCEDURE.md`. Two-way replies are a labelled simulation.
* **Cloud Run:** commands in `DEPLOYMENT.md` (approval required, billable). Use exactly one
  instance. **SQLite data is not guaranteed to survive instance replacement.**
* **Cache AI** answers only recorded inputs; anything else is a labelled fallback, and triage
  is `unavailable`.
* Open rule questions R1-R7 for the Technical Lead: `qa/DEV012_FINAL_ACCEPTANCE.md` section 4.
