# backend/ — Workspace Guide

Owner: Member 2 (Zenith). Branch: `feature/fullstack-app`.

---

## Commands

| Task | Command |
|---|---|
| Start dev server | `backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload` |
| Run tests | `backend\.venv\Scripts\python.exe -m pytest backend/tests/ -q` |
| Install dependencies | `backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt` |
| Create / migrate DB | `backend\.venv\Scripts\python.exe -m backend.manage init-db` |
| Seed demo farmers | `backend\.venv\Scripts\python.exe -m backend.manage seed-demo` (DEMO_MODE=1 only) |
| Issue officer invite | `backend\.venv\Scripts\python.exe -m backend.manage issue-invite --ds KAL-BUL --hours 48` |

Always use the explicit venv interpreter. Never `python` or `py`.
Manual acceptance testing: see `backend/MANUAL_TESTING.md`.

---

## Environment Variables

The backend reads the repo-root `.env` (never writes it) unless `NOVA_SKIP_DOTENV=1`.
Process environment variables always win over `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `JWT_SECRET` | **required** | HS256 key. Fail-fast if missing, < 32 bytes, a placeholder, or low-variety. |
| `DB_PATH` | `backend/nova.db` | SQLite database file. |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed origins. |
| `DEMO_MODE` | **`0` (fail-closed)** | `1` allows demo identities (public-code officers, seeded farmers). |
| `OFFICER_INVITES_ENABLED` | `0` | `1` enables invitation-based production officers (pending team approval). |
| `SMS_DRY_RUN` | `1` | Real SMS only when exactly `0` **and** DEMO_MODE≠1 **and** production officer **and** Twilio configured. |
| `SMS_COOLDOWN_MIN` | `30` | Minutes between dispatches per DS (0 disables). |
| `SMS_MAX_SEGMENTS` | `2` | Maximum real SMS segments per alert. |
| `RISK_SMS_THRESHOLD` | `80` | Reserved for risk-triggered SMS (blocked: no approved risk formula). |
| `AI_MODE` | `auto` | `auto`, `live`, `cache`; pushed into `nova_ai.config`. Use `cache` for testing. |
| `AI_TIMEOUT_S` | `12` | Per-attempt AI timeout; overall deadline is `2×AI_TIMEOUT_S+5`. |
| `GEMINI_MODEL` / `GEMINI_API_KEY` | — | Read by `nova_ai`. Never logged. |
| `WEATHER_TIMEOUT_S` | `8` | Open-Meteo timeout per attempt (2 attempts). |
| `MAX_UPLOAD_BYTES` | `5242880` | Image upload limit. |
| `NOVA_DATA_DIR` | `data` | M4 datasets (`ds_divisions.json`, `crops.json`, `diseases.json`, `fallback/`). |
| `NOVA_AI_PATH` | `<repo>/ai` | Folder containing the M1 `nova_ai` package. |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM_NUMBER` | — | Only used for real SMS. |
| `NOVA_SKIP_DOTENV` | `0` | `1` = do not read `.env` (tests and isolated manual testing). |

---

## Module Layout

```
backend/
├── config.py          — Settings; .env read-only loading; secret + numeric validation
├── constants.py       — 12 ds_ids, M4 coordinate snapshot (labelled), risk colour bands
├── db.py              — connection factory; transactional, idempotent migrations 002-007
├── security.py        — bcrypt; strict JWT (iss/iat/exp/sub/role/ds_id, type checks)
├── deps.py            — HTTPBearer auth, uniform 401, DB-verified role/DS/demo status
├── ratelimit.py       — in-process sliding-window limits for login / officer-claim
├── invites.py         — random single-use expiring DS-bound officer invitations (hash stored)
├── impact.py          — deterministic Impact Counter (CLAUDE.md Rule 4)
├── weather_service.py — Open-Meteo forecast + 10-yr archive, validation, cache, spray window
├── sms.py             — GSM-7/UCS-2 segmentation, cooldown, recipient filtering, dry-run/Twilio
├── uploads.py         — image upload validation (magic bytes, size), in-memory only
├── ai_adapter.py      — lazy nova_ai import, AI_MODE propagation, deadline, 503 on failure
├── manage.py          — CLI: init-db, seed-demo, issue-invite
├── main.py            — app, routers, envelope exception handlers, /health
├── routes/            — auth, weather, features (todo/damage/dashboard), alerts, ai_features
└── tests/             — pytest suite (conftest blocks network, forces dry-run + cache)
```

---

## Response Envelope Contract

```json
{ "status": "ok",    "data": { ... }, "error": null }
{ "status": "error", "data": null,    "error": { "code": "ERROR_CODE", "message": "..." } }
```

Error codes and HTTP statuses are locked in `docs/api_contract.md`.
Additions pending approval: `429 RATE_LIMITED` (auth throttling).

---

## Key Design Decisions

**bcrypt direct, PyJWT only.** passlib breaks on bcrypt 5.x; python-jose 3.3.0 has CVE-2024-33663/33664.

**Strict JWT.** HS256 only; `iss`, `iat`, `exp`, `sub`, `role`, `ds_id` required; every claim is
type-checked before any `in` test (QA-005B TypeError fix); lifetime ≤ 24 h. All token failures
return the same 401 body.

**Demo vs production identities (QA-005B).** `users.is_demo` (DEFAULT 1, fail-safe). Public
`AGRI-…-2026` codes are predictable and only create demo officers while `DEMO_MODE=1`. Every
account that existed before migration 003 is marked demo (`legacy_unverified`). Demo identities
are rejected at login and on every request whenever `DEMO_MODE≠1`. Officer claims, dashboards and
SMS recipients are scoped by `(ds_id, is_demo)`.

**Production officers = invitations (proposal).** `NOVA-INV-<43 random chars>`, SHA-256 stored,
48 h default expiry, DS-bound, consumed by a conditional UPDATE in the same transaction as the
account insert. Disabled until the team approves the contract change.

**Migrations.** One `BEGIN IMMEDIATE` transaction per migration, recorded atomically. No clamping,
deletion or deduplication: duplicate tasks and negative acreage are preserved; acres ≥ 0 is
enforced for new rows by triggers; invalid legacy rows are excluded from impact totals and
counted in `excluded_invalid_tasks`. Leftover `todo_log_new` from retired migration 001 is
recovered (empty → dropped; orphaned → restored; non-empty → abort with no changes).

**Task identity.** No `(user_id, action)` uniqueness: recurring and multi-plot completions are
separate occurrences. Optional `Idempotency-Key` header de-duplicates client retries (pending approval).

**Weather.** Coordinates only from `data/ds_divisions.json` or the verbatim M4 snapshot, labelled
`dataset` / `dataset_snapshot`. Provider payloads are fully validated (types, ranges, units,
alignment) before use. Risk %, hazard and ETA stay `null` until a deterministic formula is approved.

**ds_id never from the request body.** Always from the verified token, confirmed against the DB.
