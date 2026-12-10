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

from pydantic import ValidationError

from .config import settings

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_module: Any = None
_executor = ThreadPoolExecutor(max_workers=4, thread_name_prefix="nova-ai")

# Bounded admission: at most _MAX_AI_TASKS AI tasks may be running or queued in
# the executor at any time.  A permit is held for the lifetime of the submitted
# task, not the lifetime of the waiting caller: ThreadPoolExecutor cannot
# interrupt a running thread, so a caller timeout leaves the worker running.
# Releasing on timeout would admit new work on top of still-running work and let
# outstanding tasks grow without bound under repeated timeouts.
# BoundedSemaphore, so a release without a matching acquire raises instead of
# silently inflating capacity: an accounting regression fails loudly.
_MAX_AI_TASKS = 8
_semaphore = threading.BoundedSemaphore(_MAX_AI_TASKS)


class AIUnavailableError(Exception):
    pass


class AIInputError(Exception):
    """nova_ai rejected the caller's input (a ValueError raised before any model call)."""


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
        # Push GEMINI_MODEL from backend settings so the backend default is authoritative.
        if hasattr(module.config, "GEMINI_MODEL") and settings.gemini_model:
            module.config.GEMINI_MODEL = settings.gemini_model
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
    if not _semaphore.acquire(blocking=False):
        raise AIUnavailableError("AI service overloaded; please try again later")

    try:
        future = _executor.submit(func, *args, **kwargs)
    except Exception as exc:  # noqa: BLE001 - submission failed; nothing will run
        _semaphore.release()
        logger.warning("AI task submission failed: %s", type(exc).__name__)
        raise AIUnavailableError("AI provider unavailable") from exc

    # Release exactly once, when the task actually finishes or is cancelled before
    # it starts.  add_done_callback fires immediately if the future is already done,
    # and fires on cancellation, so every admitted task returns its permit exactly once.
    future.add_done_callback(lambda _f: _semaphore.release())

    try:
        return future.result(timeout=_deadline_s())
    except FutureTimeout as exc:
        # Cancellation only succeeds while the task is still queued.  A running task
        # keeps its permit until it finishes, so capacity reflects real outstanding work.
        future.cancel()
        raise AIUnavailableError("AI request timed out") from exc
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


def explore_crop(name: str, ds_id: str, lang: str) -> dict:
    mod = _load()
    try:
        result = _run(mod.explore_crop, name, ds_id, lang)
    except AIUnavailableError as exc:
        cause = exc.__cause__
        # nova_ai raises ValueError for bad caller input. pydantic's
        # ValidationError is a ValueError too but means bad AI OUTPUT, and in
        # live mode a ValueError can also come from the model call itself.
        if (
            isinstance(cause, ValueError)
            and not isinstance(cause, ValidationError)
            and settings.ai_mode != "live"
        ):
            raise AIInputError("input rejected by nova_ai") from cause
        raise
    return result.model_dump()


def explain_risk(inputs: dict) -> dict:
    """M1's farmer-facing wording for numbers computed by backend/risk.py."""
    mod = _load()
    return _run(mod.explain_risk, **inputs).model_dump()


def triage(report: dict) -> dict:
    mod = _load()
    return _run(mod.triage, report).model_dump()


def rain_guard_thresholds() -> dict:
    """Return M1's deterministic Rain Guard thresholds (for transparency in responses)."""
    try:
        mod = _load()
        agent = importlib.import_module("nova_ai.agents.plant_doctor_agent")
        _ = mod
        return {"rain_prob_pct_gte": agent.RAIN_GUARD_PROB_PCT, "rain_mm_48h_gte": agent.RAIN_GUARD_MM_48H}
    except Exception:  # noqa: BLE001
        return {}
