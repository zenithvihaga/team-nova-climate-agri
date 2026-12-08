# Backend deployment (Cloud Run)

**Owner:** Member 2 (backend). **Status (DEV-013, 2026-12-08):** prepared, **nothing
deployed**. No cloud resource has been created. Docker and `gcloud` are not
installed on the development machine, so the image has **never been built**. The
build context was emulated from `.dockerignore` and the application was started from
those files only (`docs/qa/DEV013_FINAL_BACKEND_ACCEPTANCE.md`, section K). That does
not test the image, its base packages or Cloud Run.

Every command in section 4 creates billable or public resources. Run it only
after explicit approval.

Local container check, once Docker is installed (free; run before any deploy):

```powershell
docker build -t nova-api .
$b = New-Object byte[] 48
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$env:JWT_SECRET = [Convert]::ToBase64String($b)
docker run --rm -p 8080:8080 -e JWT_SECRET -e DEMO_MODE=1 -e CORS_ORIGINS=http://localhost:5173 nova-api
# second terminal: Invoke-RestMethod http://localhost:8080/health ; docker ps  (expect "healthy")
```

---

## 1. What the image contains

Root [`Dockerfile`](../../Dockerfile) + [`.dockerignore`](../../.dockerignore) (allowlist).

| Path | Owner | Why |
|---|---|---|
| `backend/` (without tests, qa, docs) | M2 | the application |
| `ai/nova_ai/` including `cache/` (110 files) | M1 | recorded AI results for `AI_MODE=cache` |
| `data/*.json`, `data/fallback/` | M4 | read-only datasets and weather fallback |

Excluded: `.env`, `data/officer_codes.json`, `*.db`, `backend/uploads/`, virtual
environments, test images.

`nova_ai` is copied, not pip-installed: `ai/pyproject.toml` declares no package
data, so a normal install would silently drop the cache.

| Item | Value |
|---|---|
| Base | `python:3.11-slim`, non-root user |
| Command | `uvicorn backend.main:app --host 0.0.0.0 --port $PORT --workers 1` |
| Startup | `seed-demo` when `DEMO_MODE=1`; migrations 002-018 run transactionally, a failure aborts startup |
| Health | `GET /health` (liveness only; does not open the database). The Dockerfile `HEALTHCHECK` serves `docker run`; Cloud Run ignores it and by default only waits for the port. An HTTP startup or liveness probe on `/health` can be added in the service YAML |
| Request limits | body 64 KiB, or `MAX_UPLOAD_BYTES` + 256 KiB for multipart, else `413 PAYLOAD_TOO_LARGE`; 30 AI requests per farmer per 5 minutes (damage reports are never limited) |
| Image defaults | `AI_MODE=cache`, `SMS_DRY_RUN=1`, `SMS_REAL_SEND_APPROVED=0`, `DEMO_MODE=0`, `AUTO_ALERTS_ENABLED=0`, `TRUST_PROXY_HEADERS=0` (the deploy config sets `1` for Cloud Run) |

## 2. State and persistence: the decisive constraint

SQLite and every in-process structure live **per instance**, on an in-memory
filesystem. **This is not durable cloud storage.**

| State | Second instance | Restart / new revision |
|---|---|---|
| Users, officer claims, plots, tasks, impact, damage reports, triage, SMS log, replies | a separate, divergent database | **lost** |
| SMS cooldown (stored in SQLite) | each instance has its own: **duplicate alerts possible** | reset: an alert can be repeated at once |
| Login / claim rate limits | limits multiply | reset |
| Weather and dataset caches, AI admission semaphore | duplicated | reset |

Consequences:

* `--min-instances=1 --max-instances=1`: exactly one database. Cloud Run can still
  restart the instance, and can briefly run old and new revisions during a deploy.
* Do not deploy during a demo or an SMS test.
* Do not put the SQLite file on a Cloud Storage FUSE mount (no reliable locking).
* Production needs a managed database (Cloud SQL is the closest fit).

## 3. Public demo safety

`DEMO_MODE=1` is required for the demo (farmer registration and the
`AGRI-{DS}-2026` officer codes are closed otherwise). It also means:

* The codes are predictable and **each DS has one officer**. Anyone with the URL
  can claim a DS first. **Claim the officer accounts you need immediately after
  every deploy or restart.**
* Anyone can register a demo farmer. **Never enter a real person's phone number or
  details into the public demo.**
* Demo identities can never send a real SMS.
* The seeded farmer password is public in the repository.

Run the real-SMS test (`docs/qa/DEV010_TEST3_PROCEDURE.md`) locally with
`DEMO_MODE=0`, not on the public demo.

## 4. Deploy (approval required)

Prerequisites: Google Cloud SDK installed, a project with billing enabled, and a
role that can deploy Cloud Run, run Cloud Build and manage secrets. PowerShell,
from the repository root. Replace `PROJECT_ID`. The two frontend origins below come
from `frontend/.firebaserc` (project `team-nova-climate-agri`, default Hosting site);
change them if the frontend is hosted elsewhere.

```powershell
gcloud auth login
gcloud config set project PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com

# JWT secret: random, written without a newline, never printed
$f = "$env:TEMP\nova-jwt.txt"
$b = New-Object byte[] 48
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
[IO.File]::WriteAllText($f, [Convert]::ToBase64String($b))
gcloud secrets create nova-jwt-secret --data-file=$f
Remove-Item $f

$num = gcloud projects describe PROJECT_ID --format="value(projectNumber)"
gcloud secrets add-iam-policy-binding nova-jwt-secret --member="serviceAccount:$num-compute@developer.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"

# Non-secret settings (a file avoids shell quoting problems with commas)
@'
DEMO_MODE: "1"
AI_MODE: "cache"
SMS_DRY_RUN: "1"
SMS_REAL_SEND_APPROVED: "0"
AUTO_ALERTS_ENABLED: "0"
TRUST_PROXY_HEADERS: "1"
CORS_ORIGINS: "https://team-nova-climate-agri.web.app,https://team-nova-climate-agri.firebaseapp.com"
'@ | Set-Content -Encoding ascii "$env:TEMP\nova-env.yaml"

# STOP and check: this list must contain no .env, *.db or officer_codes.json
gcloud meta list-files-for-upload .

gcloud run deploy nova-api --source . --region asia-south1 --allow-unauthenticated --port 8080 --cpu 1 --memory 1Gi --min-instances 1 --max-instances 1 --timeout 60 --set-secrets JWT_SECRET=nova-jwt-secret:latest --env-vars-file "$env:TEMP\nova-env.yaml"
```

Notes:

* `--source` uploads according to `.gitignore` (there is no `.gcloudignore`), then
  builds with the root `Dockerfile`.
* If the build fails with a permission error, grant `roles/run.builder` to the
  same compute service account.
* **Cost:** `--min-instances=1` bills an idle instance continuously, and Cloud
  Build and Artifact Registry may bill beyond their free tiers. Check current
  pricing. After the event: `gcloud run services delete nova-api --region asia-south1`.

**Rollback:** `gcloud run revisions list --service nova-api --region asia-south1`,
then `gcloud run services update-traffic nova-api --region asia-south1 --to-revisions REVISION=100`
(the database starts empty again).

## 5. Post-deploy verification

```powershell
$u = gcloud run services describe nova-api --region asia-south1 --format="value(status.url)"
Invoke-RestMethod "$u/health"     # expect ai_mode=cache, sms_dry_run=true, demo_mode=true
$login = Invoke-RestMethod "$u/api/auth/login" -Method Post -ContentType "application/json" -Body '{"phone":"+94700000001","password":"NovaDemo#2026"}'
$farmer = @{ Authorization = "Bearer " + $login.data.token }
Invoke-RestMethod "$u/api/crop-explorer" -Method Post -Headers $farmer -ContentType "application/json" -Body '{"crop_name":"paddy","lang":"si"}'
Invoke-RestMethod "$u/api/damage-report" -Method Post -Headers $farmer -ContentType "application/json" -Body '{"description":"Deployment smoke test"}'
$claim = Invoke-RestMethod "$u/api/auth/officer-claim" -Method Post -ContentType "application/json" -Body '{"phone":"+94700000090","password":"REPLACE_WITH_A_PRIVATE_PASSWORD","claim_code":"AGRI-KAL-BUL-2026"}'
$officer = @{ Authorization = "Bearer " + $claim.data.token }
Invoke-RestMethod "$u/api/officer/dashboard" -Headers $officer
Invoke-RestMethod "$u/api/alerts/send" -Method Post -Headers $officer -ContentType "application/json" -Body '{"message":"TEST ONLY","lang":"en"}'   # expect dry_run=true
```

CORS: from the deployed frontend, check that the browser console shows no CORS
error. The frontend sets `VITE_API_BASE` to the service URL.

Proxy header (not verifiable before deployment): send 31 logins within 5 minutes
with a wrong password for different unused numbers, each with a different invented
`X-Forwarded-For` value. The IP limit (30) must still answer `429`. If it does
not, set `TRUST_PROXY_HEADERS: "0"` and report it.

## 6. Configuration reference

Secrets (Secret Manager): `JWT_SECRET` (required, at least 32 random bytes), and
only when needed `GEMINI_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
`TWILIO_FROM_NUMBER`. Other variables: `backend/WORKSPACE.md`.

`AI_MODE=cache` answers only inputs recorded by M1. Anything else returns an
explicit, labelled fallback (and triage is `unavailable`). Image matching is by exact
bytes: a client that re-encodes a photo misses the cache.
Switching to `auto` or `live` needs `GEMINI_API_KEY` and spends credits.

`CORS_ORIGINS` lists exact origins; credentials are allowed, so no wildcard.

## 7. Scheduling and weather

Automatic alerts are **off** (`AUTO_ALERTS_ENABLED=0`). When enabled, one loop in the
API process runs a cycle at startup and then every `AUTO_ALERTS_INTERVAL_MIN`.
Limitations on Cloud Run:

* with default CPU throttling the loop does not run reliably between requests; it
  needs `--no-cpu-throttling` (bills the instance's CPU continuously);
* a restart or redeploy runs a cycle immediately, with an empty cooldown history;
* more than one instance would mean more than one loop and separate cooldowns.

Risk uses Open-Meteo (no key). The first assessment of all divisions downloads ten
years of daily rainfall per division, two at a time, and stores it in SQLite; a new
instance downloads it again. The provider's free tier is rate limited: if it refuses,
risk shows `unavailable`, never green. Open the officer dashboard once before a demo.
A provider that times out is not called again for 30 seconds; cached or fallback data
is served meanwhile.

The committed weather fallback files cover a fixed period; when they run out, risk
without the live forecast is `unavailable`. For a local offline demo, run
`python -m backend.manage warm-weather` while online (stores the 12 ten-year baselines
in the local database). It cannot be run inside a Cloud Run instance; there, opening
the officer dashboard stores them.

## 8. Uploads

Images are validated and discarded in memory; only a SHA-256 and metadata are
stored. No bucket is needed.
