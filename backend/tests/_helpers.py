"""Shared test helpers: ordered module reload list and token minting."""

from datetime import datetime, timedelta, timezone

import jwt as pyjwt

# Dependency order: settings first, routers and app last.
BACKEND_MODULES = [
    "backend.config",
    "backend.constants",
    "backend.envelope",
    "backend.body_limit",
    "backend.datasets",
    "backend.phone",
    "backend.db",
    "backend.catalog",
    "backend.todo_rules",
    "backend.security",
    "backend.ratelimit",
    "backend.invites",
    "backend.impact",
    "backend.tasks",
    "backend.deps",
    # weather_service imports risk, so risk reloads first.
    "backend.risk",
    "backend.weather_service",
    "backend.sms",
    "backend.uploads",
    "backend.ai_adapter",
    # rain_guard reads weather_service and ai_adapter, so it reloads after both.
    "backend.rain_guard",
    "backend.triage_service",
    "backend.crop_balance",
    "backend.rescue_plans",
    "backend.flood_simulation",
    "backend.dashboard",
    "backend.risk_alerts",
    "backend.auto_alerts",
    "backend.routes.auth",
    "backend.routes.weather",
    "backend.routes.features",
    "backend.routes.alerts",
    "backend.routes.ai_features",
    "backend.routes.ai_chat",
    "backend.routes.plots",
    "backend.routes.todos",
    "backend.routes.officer",
    "backend.routes.demo",
    "backend.routes.sms_inbound",
    "backend.routes.rescue",
    "backend.main",
    "backend.manage",
]


TEST_SECRET = "qa005b_test_secret_value_Zx81Lp0Wq7"


def reload_backend(monkeypatch, tmp_path, **env) -> None:
    """Point the backend at an isolated DB/data dir and reload every module."""
    import importlib
    import sys

    base = {
        "DB_PATH": str(tmp_path / "test.db"),
        "JWT_SECRET": TEST_SECRET,
        "CORS_ORIGINS": "http://localhost:5173",
        "SMS_DRY_RUN": "1",
        "DEMO_MODE": "1",
        "OFFICER_INVITES_ENABLED": "0",
        "NOVA_DATA_DIR": str(tmp_path / "data"),
        "SMS_COOLDOWN_MIN": "30",
        "AUTO_ALERTS_ENABLED": "0",
        "TWILIO_ACCOUNT_SID": "",
        "TWILIO_AUTH_TOKEN": "",
        "TWILIO_FROM_NUMBER": "",
        "SMS_PROVIDER": "twilio",
        "NOTIFY_USER_ID": "",
        "NOTIFY_API_KEY": "",
        "NOTIFY_SENDER_ID": "",
    }
    base.update(env)
    (tmp_path / "data").mkdir(exist_ok=True)
    for key, value in base.items():
        monkeypatch.setenv(key, value)
    for name in BACKEND_MODULES:
        if name in sys.modules:
            importlib.reload(sys.modules[name])


def seed_user(phone: str, role: str, ds_id: str, *, is_demo: int = 1, password: str | None = None) -> int:
    from backend.db import get_connection, init_schema
    from backend.security import hash_password

    conn = get_connection()
    try:
        init_schema(conn)
        pw_hash = hash_password(password) if password else "x"
        with conn:
            conn.execute(
                "INSERT INTO users (phone, role, ds_id, pw_hash, is_demo, provenance) VALUES (?,?,?,?,?,?)",
                (phone, role, ds_id, pw_hash, is_demo, "test"),
            )
        return conn.execute("SELECT id FROM users WHERE phone = ?", (phone,)).fetchone()[0]
    finally:
        conn.close()


def make_sms_eligible(*phones: str) -> None:
    """Make accounts approved test recipients, for real-delivery tests only.

    In production only ``manage enroll-test-recipient`` does this. A test that
    wants to exercise the send path must say so explicitly here, which keeps the
    fail-closed default visible.
    """
    from backend.db import get_connection

    conn = get_connection()
    try:
        with conn:
            for phone in phones:
                conn.execute(
                    "UPDATE users SET phone_verified_at = '2026-12-07T00:00:00Z', "
                    "sms_consent_at = '2026-12-07T00:00:00Z', provenance = 'test_recipient' "
                    "WHERE phone = ?",
                    (phone,),
                )
    finally:
        conn.close()


def bearer(user_id: int, role: str, ds_id: str) -> dict:
    return {"Authorization": "Bearer " + mint_token(TEST_SECRET, {"sub": str(user_id), "role": role, "ds_id": ds_id})}


def mint_token(secret: str, claims: dict, *, exp_offset_s: int = 3600, omit: tuple = ()) -> str:
    now = datetime.now(tz=timezone.utc)
    payload = {
        "iss": "team-nova-api",
        "iat": now - timedelta(seconds=5),
        "exp": now + timedelta(seconds=exp_offset_s),
        **claims,
    }
    for key in omit:
        payload.pop(key, None)
    return pyjwt.encode(payload, secret, algorithm="HS256")
