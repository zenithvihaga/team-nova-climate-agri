"""Environment-driven settings for the Team Nova backend.

Fail-fast rules:
- JWT_SECRET must be present, at least 32 bytes, and not a known placeholder.
- Numeric settings must parse and stay inside sane bounds.

The repository-root ``.env`` is read (never written) unless NOVA_SKIP_DOTENV=1.
Variables already present in the process environment always win over ``.env``.
"""

import os
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parent.parent

MIN_JWT_SECRET_BYTES = 32
_PLACEHOLDER_MARKERS = ("change_me", "changeme", "your_", "placeholder", "example")


def _load_dotenv_if_allowed() -> None:
    if os.getenv("NOVA_SKIP_DOTENV", "0") == "1":
        return
    env_file = _REPO_ROOT / ".env"
    if not env_file.is_file():
        return
    try:
        from dotenv import load_dotenv
    except ImportError:  # python-dotenv is optional
        return
    load_dotenv(dotenv_path=env_file, override=False)


def _require(key: str) -> str:
    val = os.getenv(key)
    if not val:
        raise RuntimeError(f"Required environment variable '{key}' is not set")
    return val


def _validate_jwt_secret(secret: str) -> str:
    if len(secret.encode("utf-8")) < MIN_JWT_SECRET_BYTES:
        raise RuntimeError(
            f"JWT_SECRET must be at least {MIN_JWT_SECRET_BYTES} bytes long"
        )
    lowered = secret.lower()
    if any(marker in lowered for marker in _PLACEHOLDER_MARKERS):
        raise RuntimeError("JWT_SECRET looks like a placeholder value; set a random secret")
    if len(set(secret)) < 8:
        raise RuntimeError("JWT_SECRET has too little variety; set a random secret")
    return secret


def _int_env(key: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.getenv(key)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw.strip())
    except ValueError as exc:
        raise RuntimeError(f"Environment variable '{key}' must be an integer") from exc
    if not minimum <= value <= maximum:
        raise RuntimeError(f"Environment variable '{key}' must be between {minimum} and {maximum}")
    return value


def _flag(key: str, default: str) -> bool:
    return os.getenv(key, default).strip() == "1"


class Settings:
    jwt_secret: str = ""
    db_path: str = ""
    nova_data_dir: str = ""
    nova_ai_path: str = ""
    cors_origins: list[str] = []
    sms_dry_run: bool = True
    sms_real_send_approved: bool = False
    demo_mode: bool = False
    officer_invites_enabled: bool = False
    sms_cooldown_min: int = 30
    sms_max_segments: int = 2
    risk_sms_threshold: int = 80
    ai_mode: str = "auto"
    gemini_model: str = ""
    ai_timeout_s: int = 12
    weather_timeout_s: int = 8
    max_upload_bytes: int = 5 * 1024 * 1024
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    sms_provider: str = "twilio"
    notify_user_id: str = ""
    notify_api_key: str = ""
    notify_sender_id: str = "NotifyDEMO"
    sms_inbound_url: str = ""
    trust_proxy_headers: bool = False
    auto_alerts_enabled: bool = False
    auto_alerts_interval_min: int = 30
    auto_alert_lang: str = "si"

    def __init__(self) -> None:
        _load_dotenv_if_allowed()
        self.jwt_secret = _validate_jwt_secret(_require("JWT_SECRET"))
        # Defaults are absolute paths from the repo root so the backend works
        # regardless of the working directory the server is started from.
        self.db_path = os.getenv("DB_PATH") or str(_REPO_ROOT / "backend" / "nova.db")
        self.nova_data_dir = os.getenv("NOVA_DATA_DIR") or str(_REPO_ROOT / "data")
        self.nova_ai_path = os.getenv("NOVA_AI_PATH", str(_REPO_ROOT / "ai"))
        raw_cors = os.getenv("CORS_ORIGINS", "http://localhost:5173")
        self.cors_origins = [o.strip() for o in raw_cors.split(",") if o.strip()]
        # Credentialed CORS with a wildcard would reflect any website's origin.
        if "*" in self.cors_origins:
            raise RuntimeError("CORS_ORIGINS must list exact origins; '*' is not allowed")
        # Real SMS only when SMS_DRY_RUN is exactly "0".
        self.sms_dry_run = os.getenv("SMS_DRY_RUN", "1").strip() != "0"
        # Second, independent gate (QA007-C05). Clearing SMS_DRY_RUN alone must not
        # authorise real delivery: the team must also approve the verified-ownership
        # and consent policy and set this flag. Off by default, fail-closed.
        self.sms_real_send_approved = _flag("SMS_REAL_SEND_APPROVED", "0")
        # Fail closed: demo identities only when DEMO_MODE is exactly "1".
        self.demo_mode = _flag("DEMO_MODE", "0")
        # Invitation-based officer provisioning is pending team approval: off by default.
        self.officer_invites_enabled = _flag("OFFICER_INVITES_ENABLED", "0")
        self.sms_cooldown_min = _int_env("SMS_COOLDOWN_MIN", 30, 0, 24 * 60)
        self.sms_max_segments = _int_env("SMS_MAX_SEGMENTS", 2, 1, 10)
        self.risk_sms_threshold = _int_env("RISK_SMS_THRESHOLD", 80, 0, 100)
        ai_mode = os.getenv("AI_MODE", "auto").strip().lower()
        self.ai_mode = ai_mode if ai_mode in ("auto", "live", "cache") else "auto"
        # Empty means "use the model M1 configures in nova_ai.config".
        self.gemini_model = os.getenv("GEMINI_MODEL", "").strip()
        self.ai_timeout_s = _int_env("AI_TIMEOUT_S", 12, 1, 120)
        self.weather_timeout_s = _int_env("WEATHER_TIMEOUT_S", 8, 1, 60)
        self.max_upload_bytes = _int_env("MAX_UPLOAD_BYTES", 5 * 1024 * 1024, 1024, 20 * 1024 * 1024)
        self.twilio_account_sid = os.getenv("TWILIO_ACCOUNT_SID", "")
        self.twilio_auth_token = os.getenv("TWILIO_AUTH_TOKEN", "")
        self.twilio_from_number = os.getenv("TWILIO_FROM_NUMBER", "")
        # Which provider carries real SMS. A typo must not silently pick another one.
        self.sms_provider = os.getenv("SMS_PROVIDER", "").strip().lower() or "twilio"
        if self.sms_provider not in ("twilio", "notify_lk"):
            raise RuntimeError("SMS_PROVIDER must be 'twilio' or 'notify_lk'")
        self.notify_user_id = os.getenv("NOTIFY_USER_ID", "").strip()
        self.notify_api_key = os.getenv("NOTIFY_API_KEY", "").strip()
        # Case sensitive at the provider; "NotifyDEMO" is its testing sender.
        self.notify_sender_id = os.getenv("NOTIFY_SENDER_ID", "").strip() or "NotifyDEMO"
        # Exact public URL of POST /api/sms/inbound, as configured at the SMS
        # provider. The signature is computed over it, so it cannot be derived from
        # a proxied request. Empty disables the webhook.
        self.sms_inbound_url = os.getenv("SMS_INBOUND_URL", "").strip()
        # Only behind one trusted reverse proxy (Cloud Run) that appends the
        # client address to X-Forwarded-For.
        self.trust_proxy_headers = _flag("TRUST_PROXY_HEADERS", "0")
        # Automatic alert loop: off unless explicitly enabled. Real delivery still
        # needs every SMS gate.
        self.auto_alerts_enabled = _flag("AUTO_ALERTS_ENABLED", "0")
        self.auto_alerts_interval_min = _int_env("AUTO_ALERTS_INTERVAL_MIN", 30, 5, 24 * 60)
        alert_lang = os.getenv("AUTO_ALERT_LANG", "si").strip().lower()
        self.auto_alert_lang = alert_lang if alert_lang in ("si", "ta", "en") else "si"


settings = Settings()
