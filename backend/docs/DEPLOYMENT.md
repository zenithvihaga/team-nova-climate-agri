# Backend deployment requirements (Cloud Run)

**Owner:** Member 2 (backend). **Status:** preparation only, nothing deployed.
README assigns deployment to Member 4, so this file states what the backend
needs; it is not a deployment script. No Dockerfile or Cloud Run configuration
exists anywhere in the repository at `475cf91`.

---

## 1. Process and entry point

| Item | Requirement |
|---|---|
| Command | `uvicorn backend.main:app --host 0.0.0.0 --port $PORT` (Cloud Run sets `PORT`) |
| Working directory | Repository root: the package is imported as `backend.*` |
| Workers | **One uvicorn worker per instance.** Rate limits, the weather cache, the AI admission semaphore and dataset caches are in-process (see section 3). |
| Health check | `GET /health` -- liveness only; it does not open the database |
| Request timeout | At least 30 s. AI routes allow `2 x AI_TIMEOUT_S + 5` (29 s at the default 12 s) |
| Startup | The lifespan hook runs migrations 002-015 transactionally; a failed migration aborts startup rather than serving a half-migrated schema |

## 2. Files the image must contain

| Path | Owner | Why |
|---|---|---|
| `backend/` | M2 | the application |
| `ai/nova_ai/` | M1 | imported lazily from `NOVA_AI_PATH` by `/api/crop-plan` and `/api/plant-doctor` |
| `data/` | M4 | read-only datasets (`NOVA_DATA_DIR`) including `fallback/` |

Must **not** be in the image: `.env`, `data/officer_codes.json` unless deliberately
provided as a secret, `*.db`, `backend/uploads/`, test images if size matters.

`backend/requirements.txt` currently mixes runtime and test dependencies
(`pytest`, `pytest-anyio`, `anyio[trio]`) and pins `apscheduler`, which no
backend or AI module imports. Splitting runtime from test requirements is
recommended before building an image; it is not done here because dependency
changes are outside this phase's authorisation.

## 3. State and persistence -- the decisive constraint

SQLite and every in-process structure live **per instance**:

| State | Where | Effect of a second instance | Effect of a restart |
|---|---|---|---|
| Users, claims, plots, tasks, impact, damage reports, SMS log, simulations | SQLite file | a different, divergent database | **lost** (Cloud Run's filesystem is in-memory) |
| Login / claim rate limits | memory | limits multiply by instance count | reset |
| Weather forecast and history cache | memory | extra provider calls | refetched |
| AI admission semaphore | memory | capacity multiplies | reset |
| Dataset caches | memory | none (read-only data) | re-read |

Therefore:

* **Demo deployment:** `--max-instances=1` and `--min-instances=1`, so there is
  exactly one database and it is not discarded between requests. Seed with
  `python -m backend.manage seed-demo` at startup or as a job. Accept that a new
  revision starts from an empty database.
* **Do not** put the SQLite file on a Cloud Storage FUSE mount: it does not give
  SQLite the file locking it relies on for `BEGIN IMMEDIATE`.
* **Production:** move to a managed database (the pitch's Phase 2 names
  Firestore; Cloud SQL is the closer fit for the existing SQL). Until then the
  backend is not production-ready for persistence, regardless of features.

## 4. Configuration and secrets

Secrets go in Secret Manager and are injected as environment variables:
`JWT_SECRET` (required, >= 32 random bytes), `GEMINI_API_KEY`,
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.

Set `NOVA_SKIP_DOTENV=1` in the container. M1's `nova_ai/config.py` still calls
`load_dotenv` at import (G-6), so the image must also not contain a `.env`.

Safe settings for the competition demo:

```
DEMO_MODE=1  SMS_DRY_RUN=1  SMS_REAL_SEND_APPROVED=0  AI_MODE=cache|auto
OFFICER_INVITES_ENABLED=0   NOVA_DATA_DIR=/app/data   NOVA_AI_PATH=/app/ai
DB_PATH=/app/backend/nova.db  CORS_ORIGINS=<exact Firebase Hosting origin(s)>
```

Real SMS requires `SMS_DRY_RUN=0`, `SMS_REAL_SEND_APPROVED=1`, `DEMO_MODE=0`, a
production officer and verified, consenting recipients -- and no approved flow
sets verification or consent yet (QA007-C05), so real delivery reaches nobody.

The repository-root `.env.example` (shared root configuration, not backend-owned)
does not list `DB_PATH`, `NOVA_AI_PATH`, `NOVA_SKIP_DOTENV`,
`OFFICER_INVITES_ENABLED`, `SMS_MAX_SEGMENTS`, `SMS_REAL_SEND_APPROVED`,
`WEATHER_TIMEOUT_S` or `MAX_UPLOAD_BYTES` (coordination QA009-C14).

## 5. CORS

`CORS_ORIGINS` must list the exact frontend origin(s), comma-separated, for
example the Firebase Hosting `https://<project>.web.app`. Credentials are
allowed, so a wildcard is not acceptable. Allowed methods: `GET, POST, OPTIONS`;
allowed headers: `Authorization, Content-Type, Idempotency-Key`. The final URL is
an integration-phase input from M3/M4.

## 6. Scheduling

No scheduler runs inside the app, deliberately. With scale-to-zero and parallel
instances an in-process timer neither fires reliably nor runs exactly once.
When automatic alerts are approved (risk formula B-1 plus alert wording), the
intended shape is Cloud Scheduler calling one authenticated backend endpoint
that runs `auto_alerts.run_cycle` and dispatches through `sms.dispatch`, whose
database-backed DS cooldown already prevents duplicate sends across instances.
That endpoint does not exist yet because nothing may trigger automatically.

## 7. Uploads

Images are validated and discarded in memory; only a SHA-256 and metadata are
stored. No bucket is needed until a photo-retention policy is approved.
