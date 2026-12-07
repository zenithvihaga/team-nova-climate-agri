"""Google ADK root agent (``nova_root``) and deterministic feature dispatch.

``nova_root`` holds the three data tools plus ``AgentTool(crop_search_agent)``.
The built-in ``google_search`` is never put on ``nova_root`` directly: a built-in
tool cannot share an agent with function tools, so it lives on its own agent
wrapped as an AgentTool. Grounding sources do not propagate through AgentTool,
so ``explore_crop`` keeps using its own search seam; ``nova_root`` is the ADK
root for the architecture and free-form use.

``run_feature`` dispatches by name in code (no LLM routing).
"""

from __future__ import annotations

import inspect
from functools import lru_cache
from typing import Any

from pydantic import BaseModel

from .. import config
from ..prompts import NOVA_ROOT_INSTRUCTION
from ..tools.data_tools import get_crop_info, get_ds_info, list_diseases
from .crop_explorer_agent import explore_crop, get_crop_search_agent
from .plant_doctor_agent import diagnose
from .risk_agent import explain_risk
from .soil_vision_agent import plan_from_soil
from .triage_agent import triage

ROOT_AGENT_NAME = "nova_root"

# feature key -> name of the module-level function (looked up at call time).
FEATURE_FUNCTIONS: dict[str, str] = {
    "risk": "explain_risk",
    "plant_doctor": "diagnose",
    "soil_vision": "plan_from_soil",
    "crop_explorer": "explore_crop",
    "triage": "triage",
}


def build_nova_root() -> Any:
    """Build ``nova_root`` offline (no network, no credentials needed)."""
    from google.adk.agents import LlmAgent
    from google.adk.tools import AgentTool

    return LlmAgent(
        name=ROOT_AGENT_NAME,
        model=config.GEMINI_MODEL,
        description="Team Nova root agent for Sri Lankan climate and crop protection.",
        instruction=NOVA_ROOT_INSTRUCTION,
        tools=[
            get_crop_info,
            list_diseases,
            get_ds_info,
            AgentTool(agent=get_crop_search_agent()),
        ],
    )


@lru_cache(maxsize=1)
def get_nova_root() -> Any:
    """Cached ``nova_root`` (call ``get_nova_root.cache_clear()`` in tests)."""
    return build_nova_root()


def run_feature(feature: str, payload: dict) -> BaseModel:
    """Call one feature with ``payload`` keys = that function's parameter names.

    Features: risk, plant_doctor, soil_vision, crop_explorer, triage (triage
    takes ``{"report": {...}}``). Returns the feature's Pydantic object.
    Raises ValueError for an unknown feature or a payload that does not fit.
    """
    key = feature.strip().lower() if isinstance(feature, str) else ""
    if key not in FEATURE_FUNCTIONS:
        raise ValueError(f"unknown feature; expected one of {', '.join(FEATURE_FUNCTIONS)}")
    if not isinstance(payload, dict):
        raise ValueError("payload must be a dict")
    func = globals()[FEATURE_FUNCTIONS[key]]
    try:
        bound = inspect.signature(func).bind(**payload)
    except TypeError as exc:
        raise ValueError(f"invalid payload for feature '{key}': {exc}") from None
    return func(*bound.args, **bound.kwargs)


__all__ = [
    "FEATURE_FUNCTIONS",
    "ROOT_AGENT_NAME",
    "build_nova_root",
    "get_nova_root",
    "run_feature",
]
