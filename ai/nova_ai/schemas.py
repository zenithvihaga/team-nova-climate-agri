"""Strict Pydantic v2 schemas (snake_case) for Team Nova AI modules."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

LanguageCode = Literal["si", "ta", "en"]
UrgencyLevel = Literal["HIGH", "MEDIUM", "LOW"]

_RAW_MM_PATTERN = re.compile(r"(?i)(?:\d\s*mm\b|\bmm\b)")


class RiskAlertIn(BaseModel):
    """Input payload for localized climate and hazard alert generation."""

    ds_id: str
    risk_pct: int = Field(ge=0, le=100)
    eta_hours: int = Field(ge=0)
    hazard: str
    crops: list[str]
    lang: LanguageCode = "si"


class RiskAlertOut(BaseModel):
    """Structured farmer alert and concise SMS output."""

    headline: str
    action_steps: list[str] = Field(
        min_length=3,
        max_length=3,
        description="Three concise protective action steps.",
    )
    sms_text: str = Field(description="Concise SMS under 160 chars without raw 'mm'.")
    lang: LanguageCode
    is_fallback: bool = False

    @field_validator("sms_text")
    @classmethod
    def validate_sms_text(cls, value: str) -> str:
        """Enforce SMS length under 160 chars and disallow raw 'mm' units."""
        text = value.strip()
        if not text:
            raise ValueError("sms_text must not be empty")
        if len(text) >= 160:
            raise ValueError("sms_text must be under 160 characters")
        if _RAW_MM_PATTERN.search(text):
            raise ValueError("sms_text must not contain raw units like 'mm'")
        return text


class PlantDiagnosis(BaseModel):
    """Structured crop disease and weather-aware treatment guidance."""

    disease_id: str
    name: str
    confidence: float = Field(ge=0.0, le=1.0)
    spray_now: bool
    rain_warning: str
    treatment_steps: list[str]
    is_fallback: bool = False


class CropOption(BaseModel):
    """Single crop recommendation entry paired with deterministic cost data."""

    crop_id: str
    suitability_pct: int = Field(ge=0, le=100)
    est_cost_rs: float = Field(ge=0.0)
    reason: str


class SoilCropPlan(BaseModel):
    """Soil-aware crop selection and cost summary."""

    soil_type: str
    top_crops: list[CropOption]
    cost_plan: dict[str, float]
    is_fallback: bool = False


class CropExplorerOut(BaseModel):
    """Verified crop cultivation guide and reference sources."""

    crop: str
    verified: bool
    guide: str
    sources: list[str]
    is_fallback: bool = False


class TriageResult(BaseModel):
    """Officer triage classification for incoming farmer damage reports."""

    urgency: UrgencyLevel
    reason: str
    priority_score: int = Field(ge=0)
    is_fallback: bool = False


__all__ = [
    "RiskAlertIn",
    "RiskAlertOut",
    "PlantDiagnosis",
    "CropOption",
    "SoilCropPlan",
    "CropExplorerOut",
    "TriageResult",
]
