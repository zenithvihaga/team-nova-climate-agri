"""Strict Pydantic v2 schemas (snake_case) for Team Nova AI modules."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

LanguageCode = Literal["si", "ta", "en"]
UrgencyLevel = Literal["HIGH", "MEDIUM", "LOW"]

# SMS length limits (spec: sms_text <= 2 SMS segments).
# GSM-7 text: one segment is 160 chars; keep strictly under 160.
SMS_MAX_CHARS_GSM = 159
# UCS-2 (Sinhala/Tamil): 2 concatenated segments x 67 chars, minus the
# 38-char Twilio trial prefix "Sent from your Twilio trial account - ".
SMS_MAX_CHARS_UNICODE = 96

# Raw rainfall units in English, Sinhala and Tamil, with or without a number.
_SI_TA_MM_UNITS = r"(?:මිලිමීටර\S*|මි\.\s*මී\.?|மில்லிமீட்டர்\S*|மி\.\s*மீ\.?)"
RAW_MM_PATTERN = re.compile(
    r"(?i)"
    # Sinhala/Tamil unit written before its number ("මි.මී. 40"); never eats "88%".
    rf"{_SI_TA_MM_UNITS}(?:\s*\d+(?:[.,]\d+)?(?![\d%]))?"
    # Any unit with an optional preceding number ("25mm", "40 මි.මී.").
    r"|(?:\d+(?:[.,]\d+)?\s*)?"
    r"(?:"
    r"(?<![A-Za-z])millimet(?:re|er)s?\b"
    r"|(?<![A-Za-z])mm\b"
    rf"|{_SI_TA_MM_UNITS}"
    r")"
)
_RAW_MM_PATTERN = RAW_MM_PATTERN


# GSM 03.38 default alphabet and its extension table (extension chars cost 2 units).
GSM7_BASIC_CHARS = (
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?"
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
)
GSM7_EXTENSION_CHARS = "^{}\\[~]|€"
_GSM7_BASIC_SET = frozenset(GSM7_BASIC_CHARS)
_GSM7_EXTENSION_SET = frozenset(GSM7_EXTENSION_CHARS)


def sms_is_gsm7(text: str) -> bool:
    """True if every character is encodable in GSM-7 (basic or extension table)."""
    return all(ch in _GSM7_BASIC_SET or ch in _GSM7_EXTENSION_SET for ch in text)


def sms_length(text: str) -> int:
    """SMS length in encoding units: GSM-7 septets (extension = 2) or UTF-16 code units."""
    if sms_is_gsm7(text):
        return sum(2 if ch in _GSM7_EXTENSION_SET else 1 for ch in text)
    return len(text.encode("utf-16-le")) // 2


def sms_max_chars(text: str) -> int:
    """Return the SMS limit: 96 if any non-GSM-7 char (UCS-2), else 159 (GSM-7)."""
    return SMS_MAX_CHARS_GSM if sms_is_gsm7(text) else SMS_MAX_CHARS_UNICODE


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
    sms_text: str = Field(
        description=(
            "Concise SMS within 2 segments: at most 96 UTF-16 units if it contains any "
            "non-GSM-7 character (Sinhala/Tamil), else at most 159 GSM-7 units; no raw 'mm'."
        )
    )
    lang: LanguageCode
    is_fallback: bool = False

    @field_validator("sms_text")
    @classmethod
    def validate_sms_text(cls, value: str) -> str:
        """Disallow empty SMS and raw rainfall units (any language)."""
        text = value.strip()
        if not text:
            raise ValueError("sms_text must not be empty")
        if RAW_MM_PATTERN.search(text):
            raise ValueError("sms_text must not contain raw units like 'mm'")
        return text

    @model_validator(mode="after")
    def validate_sms_length(self) -> "RiskAlertOut":
        """Enforce the 2-segment SMS limit (96 UTF-16 units / 159 GSM-7 units)."""
        limit = sms_max_chars(self.sms_text)
        length = sms_length(self.sms_text)
        if length > limit:
            raise ValueError(f"sms_text must be at most {limit} SMS units (got {length})")
        return self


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
    "SMS_MAX_CHARS_GSM",
    "SMS_MAX_CHARS_UNICODE",
    "RAW_MM_PATTERN",
    "sms_max_chars",
    "sms_length",
    "sms_is_gsm7",
    "RiskAlertIn",
    "RiskAlertOut",
    "PlantDiagnosis",
    "CropOption",
    "SoilCropPlan",
    "CropExplorerOut",
    "TriageResult",
]
