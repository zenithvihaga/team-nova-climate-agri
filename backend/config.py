import os


def _require(key: str) -> str:
    val = os.getenv(key)
    if not val:
        raise RuntimeError(f"Required environment variable '{key}' is not set")
    return val


class Settings:
    jwt_secret: str = ""
    db_path: str = ""
    nova_data_dir: str = ""
    cors_origins: list[str] = []
    sms_dry_run: bool = True
    demo_mode: bool = True
    sms_cooldown_min: int = 30
    risk_sms_threshold: int = 80
    ai_mode: str = "auto"
    gemini_model: str = ""
    ai_timeout_s: int = 12
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""

    def __init__(self) -> None:
        self.jwt_secret = os.getenv("JWT_SECRET", "")
        self.db_path = os.getenv("DB_PATH", "backend/nova.db")
        self.nova_data_dir = os.getenv("NOVA_DATA_DIR", "data")
        raw_cors = os.getenv("CORS_ORIGINS", "http://localhost:5173")
        self.cors_origins = [o.strip() for o in raw_cors.split(",") if o.strip()]
        self.sms_dry_run = os.getenv("SMS_DRY_RUN", "1") != "0"
        self.demo_mode = os.getenv("DEMO_MODE", "1") != "0"
        self.sms_cooldown_min = int(os.getenv("SMS_COOLDOWN_MIN", "30"))
        self.risk_sms_threshold = int(os.getenv("RISK_SMS_THRESHOLD", "80"))
        self.ai_mode = os.getenv("AI_MODE", "auto")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
        self.ai_timeout_s = int(os.getenv("AI_TIMEOUT_S", "12"))
        self.twilio_account_sid = os.getenv("TWILIO_ACCOUNT_SID", "")
        self.twilio_auth_token = os.getenv("TWILIO_AUTH_TOKEN", "")
        self.twilio_from_number = os.getenv("TWILIO_FROM_NUMBER", "")


settings = Settings()
