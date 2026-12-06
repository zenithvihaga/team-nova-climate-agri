"""Thin adapter over the M1 `nova_ai` package (ai/nova_ai, branch feature/ai-agents).

- Imported lazily so the API still starts when the package is absent.
- AI_MODE and NOVA_DATA_DIR from backend settings are pushed into nova_ai.config.
- Each call has an overall deadline; on timeout or failure the caller gets
  AIUnavailableError and returns 503 SERVICE_UNAVAILABLE.
- AI output never sets risk %, ETA, costs or impact: costs come from nova_ai's
  deterministic crops.json lookup and spray_now from its deterministic Rain Guard.
"""

from __future__ import annotations

import importlib
import logging
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from pathlib import Path
from typing import Any

from .config import settings

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_module: Any = None
_executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="nova-ai")


class AIUnavailableError(Exception):
    pass


def _load() -> Any:
    global _module
    with _lock:
        if _module is not None:
            return _module
        ai_path = Path(settings.nova_ai_path).resolve()
        if ai_path.is_dir() and str(ai_path) not in sys.path:
            sys.path.insert(0, str(ai_path))
        try:
            module = importlib.import_module("nova_ai")
        except Exception as exc:  # noqa: BLE001
            logger.warning("nova_ai package unavailable: %s", type(exc).__name__)
            raise AIUnavailableError("AI module is not installed on this server") from exc
        module.config.AI_MODE = settings.ai_mode
        module.config.AI_TIMEOUT_S = settings.ai_timeout_s
        module.config.NOVA_DATA_DIR = Path(settings.nova_data_dir).resolve()
        _module = module
        return module


def status() -> dict:
    try:
        _load()
        available = True
    except AIUnavailableError:
        available = False
    return {"available": available, "ai_mode": settings.ai_mode}


def _deadline_s() -> float:
    # generate_json makes up to 2 attempts of AI_TIMEOUT_S each.
    return settings.ai_timeout_s * 2 + 5


def _run(func, *args, **kwargs):
    future = _executor.submit(func, *args, **kwargs)
    try:
        return future.result(timeout=_deadline_s())
    except FutureTimeout as exc:
        raise AIUnavailableError("AI request timed out") from exc
    except ValueError:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.warning("AI call failed: %s", type(exc).__name__)
        raise AIUnavailableError("AI provider unavailable") from exc


def diagnose(image_bytes: bytes, crop: str, rain_prob_48h: int, rain_mm_48h: float, lang: str) -> dict:
    mod = _load()
    result = _run(mod.diagnose, image_bytes, crop, rain_prob_48h, rain_mm_48h, lang)
    return result.model_dump()


def plan_from_soil(image_bytes: bytes, budget_rs: float, ds_id: str, acres: float, lang: str) -> dict:
    mod = _load()
    result = _run(mod.plan_from_soil, image_bytes, budget_rs, ds_id, acres, lang)
    return result.model_dump()


def rain_guard_thresholds() -> dict:
    """Return M1's deterministic Rain Guard thresholds (for transparency in responses)."""
    try:
        mod = _load()
        agent = importlib.import_module("nova_ai.agents.plant_doctor_agent")
        _ = mod
        return {"rain_prob_pct_gte": agent.RAIN_GUARD_PROB_PCT, "rain_mm_48h_gte": agent.RAIN_GUARD_MM_48H}
    except Exception:  # noqa: BLE001
        return {}
