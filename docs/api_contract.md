# Team Nova — Locked API Contract

> **Note:** Initial stub created by M1; Member 4 owns full schema expansion on `feature/data-qa-pitch`.

---

## 1. JSON Envelope & Naming Convention

All request/response JSON keys MUST use **`snake_case`**.

### Success Envelope
```json
{
  "status": "ok",
  "data": {},
  "error": null
}
```

### Error Envelope
```json
{
  "status": "error",
  "data": null,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error description"
  }
}
```

> **Security Rule:** Never trust `ds_id` from a client request body for officers or farmers — always derive `ds_id` from the verified JWT / database user record.

---

## 2. Pilot Geo Scope (`ds_id`) & Officer Special Code Format

### Valid `ds_id` Values (12 Pilot DS Divisions)
| District | `ds_id` Values |
| :--- | :--- |
| Kalutara (`KAL`) | `KAL-BUL`, `KAL-AGA`, `KAL-PAL`, `KAL-BER` |
| Anuradhapura (`ANU`) | `ANU-NUW`, `ANU-KEK`, `ANU-THA`, `ANU-MED` |
| Nuwara Eliya (`NUE`) | `NUE-NUE`, `NUE-WAL`, `NUE-HAN`, `NUE-KOT` |

### Officer Special Code Format
- Pattern: `AGRI-{DISTRICT}-{DS}-2026`
- Example: `AGRI-KAL-BUL-2026`

---

## 3. Locked Endpoints (9 Endpoints)

| # | Method & Path | Role / Auth | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | `POST /api/auth/officer-claim` | Public (Special Code) | Claim an Officer account for a `ds_id` using `AGRI-{DISTRICT}-{DS}-2026` |
| 2 | `POST /api/auth/login` | Public | Authenticate Farmer or Officer and issue JWT |
| 3 | `GET /api/weather/{ds_id}` | Public / Authenticated | Fetch weather, deterministic risk %, and hazard outlook for a `ds_id` |
| 4 | `POST /api/crop-plan` | Farmer (JWT) | Generate climate-resilient crop protection / planting plan |
| 5 | `POST /api/plant-doctor` | Farmer (JWT) | Analyze crop/leaf image & symptoms for disease/stress guidance |
| 6 | `POST /api/todo-complete` | Farmer (JWT) | Mark protection action complete and update deterministic Impact Counter |
| 7 | `POST /api/alerts/send` | Officer (JWT) | Dispatch geo-targeted normal SMS alert to farmers in officer's `ds_id` |
| 8 | `POST /api/damage-report` | Farmer (JWT) | Submit crop/disaster damage report tied to farmer's `ds_id` |
| 9 | `GET /api/officer/dashboard` | Officer (JWT) | Retrieve DS-scoped officer telemetry, alerts, and damage reports |

---

## 4. Standard Error Codes

| HTTP Status | Error Code (`error.code`) | Description |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Malformed request or invalid parameters |
| `401` | `UNAUTHORIZED` | Missing, expired, or invalid JWT / credentials |
| `403` | `DS_ALREADY_CLAIMED` | Officer special code / `ds_id` has already been claimed |
| `403` | `FORBIDDEN_ROLE` | Authenticated user role is not permitted for this endpoint |
| `404` | `NOT_FOUND` | Requested resource or `ds_id` not found |
| `422` | `VALIDATION_ERROR` | Schema / field validation failed |
| `429` | `SMS_COOLDOWN` | SMS dispatch blocked due to active cooldown window (`SMS_COOLDOWN_MIN`) |
| `503` | `SERVICE_UNAVAILABLE` | Upstream AI/SMS provider unavailable without cache fallback |
