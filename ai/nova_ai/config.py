"""Runtime configuration loader for Team Nova AI agents.

Never prints or logs secret credentials such as ``GEMINI_API_KEY``.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv

_REPO_ROOT = Path(__file__).resolve().parents[2]
_ENV_FILE = _REPO_ROOT / ".env"
if _ENV_FILE.exists():
    load_dotenv(dotenv_path=_ENV_FILE, override=False)
else:
    load_dotenv(override=False)

AI_MODES = ("live", "cache", "auto")


def _parse_ai_mode(raw: str | None) -> Literal["live", "cache", "auto"]:
    """Normalize AI_MODE environment value to a supported mode."""
    value = (raw or "auto").strip().lower()
    if value in AI_MODES:
        return value  # type: ignore[return-value]
    return "auto"


def _parse_int(raw: str | None, default: int) -> int:
    """Safely parse an integer environment variable with a default fallback."""
    if not raw:
        return default
    try:
        parsed = int(raw.strip())
        return parsed if parsed > 0 else default
    except ValueError:
        return default


GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL: str = (os.getenv("GEMINI_MODEL") or "gemini-4-hydrogen").strip()
AI_MODE: Literal["live", "cache", "auto"] = _parse_ai_mode(os.getenv("AI_MODE"))
AI_TIMEOUT_S: int = _parse_int(os.getenv("AI_TIMEOUT_S"), 12)
NOVA_DATA_DIR: Path = Path((os.getenv("NOVA_DATA_DIR") or "data").strip())

__all__ = [
    "GEMINI_API_KEY",
    "GEMINI_MODEL",
    "AI_MODE",
    "AI_TIMEOUT_S",
    "NOVA_DATA_DIR",
]
