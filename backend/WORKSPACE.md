# backend/ — Workspace Guide

Owner: Member 2 (Zenith). Branch: `feature/fullstack-app`.

---

## Commands

| Task | Command |
|---|---|
| Start dev server | `backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload` |
| Run tests | `backend\.venv\Scripts\python.exe -m pytest backend/tests/ -v` |
| Install dependencies | `backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt` |

Always use the explicit venv interpreter. Never `python` or `py`.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in values. The application refuses to start if any `_require()` variable is missing or empty.

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | **Yes — fail-fast** | HMAC-SHA256 signing key for JWTs. Minimum 32 bytes recommended. |
| `DB_PATH` | No (default: `backend/nova.db`) | Path to the SQLite database file. |
| `CORS_ORIGINS` | No (default: `http://localhost:5173`) | Comma-separated list of allowed CORS origins. |
| `SMS_DRY_RUN` | No (default: `1`) | Set to `0` to enable real Twilio SMS dispatch. Keep `1` during development. |
| `DEMO_MODE` | No (default: `1`) | Enables demo data seeding. |
| `SMS_COOLDOWN_MIN` | No (default: `30`) | Minimum minutes between SMS dispatches per DS division. |
| `RISK_SMS_THRESHOLD` | No (default: `80`) | Risk % above which automatic SMS is considered. |
| `AI_MODE` | No (default: `auto`) | `auto`, `live`, or `cache`. Controls AI provider usage. |
| `GEMINI_MODEL` | No (default: `gemini-2.5-flash`) | Gemini model identifier. |
| `AI_TIMEOUT_S` | No (default: `12`) | Seconds before AI request is aborted. |
| `TWILIO_ACCOUNT_SID` | No | Twilio account SID (only used when `SMS_DRY_RUN=0`). |
| `TWILIO_AUTH_TOKEN` | No | Twilio auth token (only used when `SMS_DRY_RUN=0`). |
| `TWILIO_FROM_NUMBER` | No | Twilio originating phone number. |
| `NOVA_DATA_DIR` | No (default: `data`) | Path to the shared data directory. |

---

## Module Layout

```
backend/
├── __init__.py          — package marker (empty)
├── config.py            — Settings class; env-var-driven singleton; fail-fast on JWT_SECRET
├── constants.py         — VALID_DS_IDS: frozenset of the 12 pilot DS division identifiers
├── db.py                — SQLite connection factory (WAL, FK-on) + init_schema (5 tables)
├── envelope.py          — ok(data) / error(code, message) — the two JSON envelope helpers
├── main.py              — FastAPI app: lifespan, CORS, exception handlers, /health, 7 stubs
├── security.py          — hash_password, verify_password (bcrypt), create/decode_access_token (PyJWT)
├── routes/
│   ├── __init__.py      — package marker
│   └── auth.py          — POST /api/auth/officer-claim, POST /api/auth/login
└── tests/
    ├── __init__.py      — package marker
    ├── test_main.py     — health envelope, 404 envelope, schema table tests
    └── test_auth.py     — auth endpoint tests (officer-claim, login, security unit tests)
```

---

## Response Envelope Contract

Every response body must be one of these two shapes (snake_case keys throughout):

```json
{ "status": "ok",    "data": { ... }, "error": null }
{ "status": "error", "data": null,    "error": { "code": "ERROR_CODE", "message": "..." } }
```

Error codes and HTTP statuses are locked in `docs/api_contract.md`.

---

## Key Design Decisions

**bcrypt direct, not passlib.**
`passlib 1.7.4` raises `ValueError` on every hash call against `bcrypt 5.x` because bcrypt removed `__about__`. `bcrypt.hashpw` / `bcrypt.checkpw` work correctly on 5.1.0. `security.py` calls them directly with an explicit 72-byte UTF-8 limit enforced before the call.

**PyJWT, not python-jose.**
`python-jose 3.3.0` carries CVE-2024-33663 (algorithm confusion, CVSS 9.1) and CVE-2024-33664 (ReDoS, CVSS 7.5), fixed only in 3.4.0 which had not been released. The API spec names PyJWT. Both were removed from `requirements.txt` and uninstalled from the venv.

**JWT_SECRET fail-fast.**
An empty signing secret allows any attacker to forge valid tokens. `config.py` calls `_require("JWT_SECRET")` in `Settings.__init__`, raising `RuntimeError` before the app binds to any port if the variable is absent or empty.

**DS allowlist in constants.py.**
`data/ds_divisions.json` does not exist in the repository. The 12 valid `ds_id` values are hardcoded as a `frozenset` in `backend/constants.py`, sourced from `docs/api_contract.md`. When `data/ds_divisions.json` is created by M4, `constants.py` should be updated to load from it.

**Transactional officer claim.**
The `officer_claims.ds_id` column has a `UNIQUE` constraint. Two concurrent claims on the same DS division are rejected at the database level, not by a read-then-write check. The `users` INSERT and `officer_claims` INSERT run inside a single `with conn:` transaction; both roll back on any `IntegrityError`.

**ds_id never from request body.**
Per the locked security rule: `ds_id` is extracted from the officer claim code and stored in the JWT. Authenticated routes read it from the token only.
