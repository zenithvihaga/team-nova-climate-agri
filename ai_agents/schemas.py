"""Pydantic v2 schemas shared by all Team Nova AI agents and the backend.

Design rules (see FINAL_00 Master Spec, section 2 "Locked API Contract"):

* Every API response uses the envelope
  ``{"status": "ok", "data": {...}, "error": null}``.
* All keys are ``snake_case``.
* Weather numbers (``risk_pct``, ``eta_hours``, rainfall) are computed by the
  backend's deterministic risk engine and arrive in ``WeatherData``. Models
  that Gemini fills (the ``*AI`` classes) contain **text only**: no rainfall,
  no risk percentage, no money. Code copies the trusted numbers into the
  final ``*Out`` models, so Gemini can never invent them.
* ``*AI`` models use ``extra="forbid"`` so any hallucinated field is rejected
  and the caller falls back to a cached response.
"""

from __future__ import annotations

import re
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    field_validator,
    model_validator,
)

# ---------------------------------------------------------------------------
# Shared constants and literal types
# ---------------------------------------------------------------------------

Lang = Literal["si", "ta", "en"]
RiskLevel = Literal["RED", "AMBER", "GREEN"]
Hazard = Literal["flood", "heavy_rain", "landslide", "drought", "strong_wind", "none"]
Urgency = Literal["HIGH", "MEDIUM", "LOW"]
VerifiedBadge = Literal["OFFICIAL_DOA", "GEMINI_SEARCH_GROUNDED"]
CropMode = Literal["BEGINNER", "ACTIVE", "EXPLORE"]
SoilType = Literal["sandy", "loamy", "clay", "red_laterite", "alluvial", "unknown"]
# Where a response came from: live Gemini, recorded cache, or generic fallback.
ResponseSource = Literal["gemini", "cache", "fallback"]
WeatherSource = Literal["open_meteo", "fallback_cache", "simulated"]

CORE_CROPS: tuple[str, ...] = ("paddy", "chilli", "tomato", "carrot", "potato")
CoreCrop = Literal["paddy", "chilli", "tomato", "carrot", "potato"]

# Canonical DS ids (FINAL_00 spec uses e.g. ``kalutara_bulathsinhala``).
# Short codes from the older plan (``KAL-BUL``) are accepted and normalised.
DS_ID_BY_SHORT_CODE: dict[str, str] = {
    "KAL-BUL": "kalutara_bulathsinhala",
    "KAL-AGA": "kalutara_agalawatta",
    "KAL-PAL": "kalutara_palindanuwara",
    "KAL-BER": "kalutara_beruwala",
    "ANU-NUW": "anuradhapura_nuwaragam_palatha",
    "ANU-KEK": "anuradhapura_kekirawa",
    "ANU-THA": "anuradhapura_thambuttegama",
    "ANU-MED": "anuradhapura_medawachchiya",
    "NUE-NUE": "nuwara_eliya_nuwara_eliya",
    "NUE-WAL": "nuwara_eliya_walapane",
    "NUE-HAN": "nuwara_eliya_hanguranketha",
    "NUE-KOT": "nuwara_eliya_kotmale",
}
VALID_DS_IDS: frozenset[str] = frozenset(DS_ID_BY_SHORT_CODE.values())

# Deterministic thresholds (project rules). Gemini never decides these.
RED_MIN_PCT = 80
AMBER_MIN_PCT = 50
SPRAY_MAX_RAIN_PROB_PCT = 60  # rain chance >= 60% in next 48h -> do not spray
SMS_MAX_CHARS = 160
ALERT_MAX_CHARS = 200

# "45mm", "45 mm", "120 MM", "mm" as a standalone word -> forbidden jargon.
_MM_JARGON = re.compile(r"(\d\s*mm\b)|(\bmm\b)", re.IGNORECASE)
# ASCII control chars except tab/newline: stripped from user-typed text.
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
SmsText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=SMS_MAX_CHARS)
]
AlertText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=ALERT_MAX_CHARS)
]
Percent = Annotated[int, Field(ge=0, le=100)]


def normalize_ds_id(value: str) -> str:
    """Return the canonical snake_case DS id or raise ``ValueError``."""
    raw = value.strip()
    if raw.upper() in DS_ID_BY_SHORT_CODE:
        return DS_ID_BY_SHORT_CODE[raw.upper()]
    lowered = raw.lower()
    if lowered in VALID_DS_IDS:
        return lowered
    raise ValueError(f"unknown ds_id '{value}'; expected one of the 12 prototype DS divisions")


# Any field typed DsId accepts "KAL-BUL" or "kalutara_bulathsinhala" and
# always stores the canonical snake_case id.
DsId = Annotated[str, AfterValidator(normalize_ds_id)]


def risk_level_from_pct(risk_pct: int) -> RiskLevel:
    """Deterministic colour band for a risk percentage (>=80 RED, 50-79 AMBER)."""
    if risk_pct >= RED_MIN_PCT:
        return "RED"
    if risk_pct >= AMBER_MIN_PCT:
        return "AMBER"
    return "GREEN"


def is_spray_safe(rain_prob_48h_pct: int) -> bool:
    """True when the 48h rain chance is low enough to spray or fertilise."""
    return rain_prob_48h_pct < SPRAY_MAX_RAIN_PROB_PCT


def _reject_mm_jargon(text: str) -> str:
    if _MM_JARGON.search(text):
        raise ValueError("farmer-facing text must not contain raw 'mm' rainfall jargon")
    return text


def _clean_user_text(text: str) -> str:
    return _CONTROL_CHARS.sub("", text).strip()


# ---------------------------------------------------------------------------
# Base classes
# ---------------------------------------------------------------------------


class BackendInput(BaseModel):
    """Data the backend passes in. Unknown keys are ignored so a new backend
    field never crashes the demo; known keys are strictly validated."""

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True, frozen=True)


class AIOutput(BaseModel):
    """Structured JSON that Gemini must return (used as ``response_schema``).
    Extra keys are forbidden so hallucinated fields are caught."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ApiData(BaseModel):
    """Final ``data`` payload returned to the backend / frontend."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ---------------------------------------------------------------------------
# Response envelope
# ---------------------------------------------------------------------------

T = TypeVar("T", bound=BaseModel)


class ApiError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Literal[
        "VALIDATION_ERROR",
        "UNAUTHORIZED",
        "FORBIDDEN_ROLE",
        "DS_ALREADY_CLAIMED",
        "INVALID_CODE",
        "NOT_FOUND",
        "SMS_COOLDOWN",
        "AI_UNAVAILABLE",
    ]
    message: ShortText


class Envelope(BaseModel, Generic[T]):
    """``{"status": "ok", "data": {...}, "error": null}``."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["ok", "error"]
    data: T | None = None
    error: ApiError | None = None

    @model_validator(mode="after")
    def _status_matches_payload(self) -> Envelope[T]:
        if self.status == "ok" and (self.data is None or self.error is not None):
            raise ValueError("status 'ok' requires data and error=null")
        if self.status == "error" and (self.error is None or self.data is not None):
            raise ValueError("status 'error' requires error and data=null")
        return self

    @classmethod
    def ok(cls, data: T) -> Envelope[T]:
        return cls(status="ok", data=data, error=None)

    @classmethod
    def fail(cls, code: str, message: str) -> Envelope[T]:
        return cls(status="error", data=None, error=ApiError(code=code, message=message))


# ---------------------------------------------------------------------------
# Weather data (from backend risk engine, never from Gemini)
# ---------------------------------------------------------------------------


class WeatherData(BackendInput):
    """Deterministic weather + risk numbers computed by Member 2's backend."""

    ds_id: DsId
    risk_pct: Percent
    risk_level: RiskLevel
    eta_hours: Annotated[int, Field(ge=0, le=240)]
    hazard: Hazard = "none"
    rain_prob_48h_pct: Percent = 0
    rain_mm_24h: Annotated[float, Field(ge=0, le=1000)] = 0.0
    rain_mm_48h: Annotated[float, Field(ge=0, le=2000)] = 0.0
    humidity_pct: Percent | None = None
    wind_kmh: Annotated[float, Field(ge=0, le=300)] | None = None
    source: WeatherSource = "open_meteo"


# ---------------------------------------------------------------------------
# risk_agent.py: Human-Impact alerts + SMS
# ---------------------------------------------------------------------------


class RiskAlertIn(BackendInput):
    weather: WeatherData
    crops: Annotated[list[str], Field(max_length=5)] = Field(default_factory=list)


class RiskAlertAI(AIOutput):
    """Text-only alert written by Gemini in all three languages."""

    human_alert_si: AlertText
    human_alert_ta: AlertText
    human_alert_en: AlertText
    sms_si: SmsText
    sms_ta: SmsText
    sms_en: SmsText
    action_steps_en: Annotated[list[ShortText], Field(min_length=1, max_length=3)]

    @field_validator(
        "human_alert_si",
        "human_alert_ta",
        "human_alert_en",
        "sms_si",
        "sms_ta",
        "sms_en",
    )
    @classmethod
    def _no_mm(cls, v: str) -> str:
        return _reject_mm_jargon(v)


class RiskAlertOut(ApiData):
    """``data`` of GET /api/weather/{ds_id} (AI part). Numbers come from
    ``WeatherData``; text comes from ``RiskAlertAI``."""

    ds_id: DsId
    risk_pct: Percent
    risk_level: RiskLevel
    eta_hours: int
    hazard: Hazard
    human_alert_si: str
    human_alert_ta: str
    human_alert_en: str
    sms_si: str
    sms_ta: str
    sms_en: str
    action_steps_en: list[str]
    source: ResponseSource

    @classmethod
    def build(cls, weather: WeatherData, ai: RiskAlertAI, source: ResponseSource) -> RiskAlertOut:
        """Merge trusted backend numbers with Gemini text."""
        return cls(
            ds_id=weather.ds_id,
            risk_pct=weather.risk_pct,
            risk_level=weather.risk_level,
            eta_hours=weather.eta_hours,
            hazard=weather.hazard,
            source=source,
            **ai.model_dump(),
        )


# ---------------------------------------------------------------------------
# vision_doctor.py: Rain-Safe Plant Doctor + Beginner Soil Vision
# ---------------------------------------------------------------------------


class PlantDoctorIn(BackendInput):
    """Image bytes are passed separately; this is the JSON context."""

    ds_id: DsId
    crop: CoreCrop
    lang: Lang = "si"
    rain_prob_48h_pct: Percent
    rain_mm_48h: Annotated[float, Field(ge=0, le=2000)] = 0.0


class PlantDiagnosisAI(AIOutput):
    """Gemini Vision result. ``disease_id`` must be one of data/diseases.json
    ids or ``unknown``; the agent checks membership at runtime."""

    disease_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{2,40}$")]
    disease_name: ShortText
    confidence_pct: Percent
    treatment_steps: Annotated[list[ShortText], Field(min_length=1, max_length=5)]


class PlantDoctorOut(ApiData):
    """``data`` of POST /api/plant-doctor."""

    disease_id: str
    disease_name: str
    confidence_pct: Percent
    spray_now: bool
    rain_warning: bool
    rain_safe_timing: ShortText
    treatment_steps: list[str]
    source: ResponseSource

    @model_validator(mode="after")
    def _spray_rule(self) -> PlantDoctorOut:
        if self.spray_now and self.rain_warning:
            raise ValueError("spray_now cannot be true while rain_warning is true")
        return self


class SoilVisionAI(AIOutput):
    soil_type: SoilType
    confidence_pct: Percent
    observations: Annotated[list[ShortText], Field(min_length=1, max_length=4)]


# ---------------------------------------------------------------------------
# crop_agent.py: Beginner Mode, Universal Crop Explorer, 72h Rescue Plan
# ---------------------------------------------------------------------------


class CropPlanIn(BackendInput):
    ds_id: DsId
    mode: CropMode
    crop: str | None = None
    acres: Annotated[float, Field(gt=0, le=100)] = 1.0
    budget_lkr: Annotated[int, Field(ge=0, le=100_000_000)] | None = None
    soil_type: SoilType | None = None
    lang: Lang = "si"

    @field_validator("crop")
    @classmethod
    def _clean_crop(cls, v: str | None) -> str | None:
        return None if v is None else _clean_user_text(v)[:60].lower() or None


class CropSuggestion(ApiData):
    crop_id: str
    crop_name: ShortText
    suitability_pct: Percent
    est_cost_lkr: Annotated[int, Field(ge=0)]  # computed from data/crops.json, not by AI


class TodoCard(ApiData):
    title: ShortText
    detail: ShortText


class CropSuitabilityAI(AIOutput):
    crop_id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{2,40}$")]
    suitability_pct: Percent
    reason: ShortText


class TodoCardAI(AIOutput):
    title: ShortText
    detail: ShortText


class CropPlanAI(AIOutput):
    """Gemini only scores suitability and writes advice; money is code-computed."""

    suitability: Annotated[list[CropSuitabilityAI], Field(min_length=1, max_length=5)]
    todo_cards: Annotated[list[TodoCardAI], Field(max_length=5)] = Field(default_factory=list)


class CropPlanOut(ApiData):
    """``data`` of POST /api/crop-plan."""

    success_pct: Percent
    alt_crops: list[CropSuggestion]
    rough_budget_lkr: Annotated[int, Field(ge=0)]
    todo_cards: list[TodoCard]
    verified_badge: VerifiedBadge
    source: ResponseSource


class CropExplorerOut(ApiData):
    """Universal Crop Explorer. Core crops -> OFFICIAL_DOA; any other crop ->
    GEMINI_SEARCH_GROUNDED and must cite at least one source URL."""

    crop_name: ShortText
    is_core_crop: bool
    verified_badge: VerifiedBadge
    guide: Annotated[list[ShortText], Field(min_length=1, max_length=8)]
    sources: list[HttpUrl] = Field(default_factory=list)
    source: ResponseSource

    @model_validator(mode="after")
    def _badge_rule(self) -> CropExplorerOut:
        if self.is_core_crop and self.verified_badge != "OFFICIAL_DOA":
            raise ValueError("core crops must use verified_badge OFFICIAL_DOA")
        if not self.is_core_crop:
            if self.verified_badge != "GEMINI_SEARCH_GROUNDED":
                raise ValueError("non-core crops must use GEMINI_SEARCH_GROUNDED")
            if not self.sources:
                raise ValueError("search-grounded crops need at least one source URL")
        return self


class RescuePhase(AIOutput):
    window: Literal["0-24h", "24-48h", "48-72h"]
    steps: Annotated[list[ShortText], Field(min_length=1, max_length=4)]


class RescuePlanAI(AIOutput):
    phases: Annotated[list[RescuePhase], Field(min_length=3, max_length=3)]

    @model_validator(mode="after")
    def _ordered_windows(self) -> RescuePlanAI:
        if [p.window for p in self.phases] != ["0-24h", "24-48h", "48-72h"]:
            raise ValueError("phases must be 0-24h, 24-48h, 48-72h in order")
        return self


# ---------------------------------------------------------------------------
# triage_agent.py: Relief Triage, Crop Balance, Zero-Waste Salvage
# ---------------------------------------------------------------------------


class DamageReportIn(BackendInput):
    """SOS report from a farmer plus trusted rainfall from the backend.
    ``description`` is untrusted user text: cleaned and length-capped."""

    report_id: Annotated[int, Field(ge=1)]
    ds_id: DsId
    crop: str
    acres_affected: Annotated[float, Field(ge=0, le=1000)]
    description: Annotated[str, StringConstraints(max_length=1000)] = ""
    rain_mm_24h: Annotated[float, Field(ge=0, le=1000)] = 0.0
    has_photo: bool = False

    @field_validator("description", "crop")
    @classmethod
    def _clean(cls, v: str) -> str:
        return _clean_user_text(v)


class TriageAI(AIOutput):
    urgency: Urgency
    priority_score: Percent
    reason: AlertText

    @model_validator(mode="after")
    def _score_matches_urgency(self) -> TriageAI:
        bands = {"HIGH": (70, 100), "MEDIUM": (40, 69), "LOW": (0, 39)}
        low, high = bands[self.urgency]
        if not low <= self.priority_score <= high:
            raise ValueError(f"priority_score {self.priority_score} outside {self.urgency} band")
        return self


class TriageResult(ApiData):
    report_id: int
    urgency: Urgency
    priority_score: Percent
    reason: str
    source: ResponseSource


class CropBalanceIn(BackendInput):
    """Supply/demand tonnes per crop and district, computed by the backend."""

    crop: str
    district: Literal["kalutara", "anuradhapura", "nuwara_eliya"]
    supply_tonnes: Annotated[float, Field(ge=0)]
    demand_tonnes: Annotated[float, Field(ge=0)]


class SalvageRecommendationAI(AIOutput):
    crop: ShortText
    action: Literal["redirect_to_market", "store", "process", "donate", "early_harvest"]
    target_district: Literal["kalutara", "anuradhapura", "nuwara_eliya"] | None = None
    reason: AlertText


class CropBalanceAI(AIOutput):
    recommendations: Annotated[list[SalvageRecommendationAI], Field(max_length=10)]
