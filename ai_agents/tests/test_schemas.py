"""Schema tests. Run from repo root: python -m pytest ai_agents/tests -q"""

import pytest
from pydantic import ValidationError

from ai_agents.schemas import (
    CropExplorerOut,
    DamageReportIn,
    Envelope,
    PlantDoctorOut,
    RescuePlanAI,
    RiskAlertAI,
    RiskAlertOut,
    TriageAI,
    WeatherData,
    is_spray_safe,
    risk_level_from_pct,
)

WEATHER = {
    "ds_id": "KAL-BUL",
    "risk_pct": 85,
    "risk_level": "RED",
    "eta_hours": 6,
    "hazard": "flood",
    "rain_prob_48h_pct": 90,
    "rain_mm_24h": 72.5,
}

AI_ALERT = {
    "human_alert_si": "අද රාත්‍රියේ ගංවතුර අවදානම ඉහළයි. කුඹුරු වලින් ඉක්මනින් ඉවත් වන්න.",
    "human_alert_ta": "இன்றிரவு வெள்ள அபாயம் அதிகம். வயலில் இருந்து விரைவில் வெளியேறுங்கள்.",
    "human_alert_en": "High flood risk tonight. Leave low-lying fields early.",
    "sms_si": "ගංවතුර අවදානම 85%. පැය 6කින්. පොහොර දමන්න එපා.",
    "sms_ta": "வெள்ள அபாயம் 85%. 6 மணி நேரத்தில். உரம் இட வேண்டாம்.",
    "sms_en": "Flood risk 85% in 6h. Do not apply fertilizer.",
    "action_steps_en": ["Clear drains", "Move fertilizer bags up", "Keep phone charged"],
}


def test_weather_normalizes_short_ds_id_and_ignores_unknown_keys() -> None:
    w = WeatherData(**WEATHER, some_new_backend_key=1)
    assert w.ds_id == "kalutara_bulathsinhala"


def test_weather_rejects_unknown_ds_and_bad_pct() -> None:
    with pytest.raises(ValidationError):
        WeatherData(**{**WEATHER, "ds_id": "colombo_fort"})
    with pytest.raises(ValidationError):
        WeatherData(**{**WEATHER, "risk_pct": 140})


def test_deterministic_helpers() -> None:
    assert risk_level_from_pct(80) == "RED"
    assert risk_level_from_pct(79) == "AMBER"
    assert risk_level_from_pct(49) == "GREEN"
    assert is_spray_safe(59) and not is_spray_safe(60)


def test_ai_alert_rejects_mm_jargon_long_sms_and_extra_fields() -> None:
    RiskAlertAI(**AI_ALERT)
    with pytest.raises(ValidationError):
        RiskAlertAI(**{**AI_ALERT, "sms_en": "Rain 72 mm expected"})
    with pytest.raises(ValidationError):
        RiskAlertAI(**{**AI_ALERT, "sms_si": "අ" * 161})
    with pytest.raises(ValidationError):
        RiskAlertAI(**AI_ALERT, risk_pct=99)  # Gemini may not send numbers


def test_risk_alert_out_takes_numbers_from_backend_only() -> None:
    out = RiskAlertOut.build(WeatherData(**WEATHER), RiskAlertAI(**AI_ALERT), source="gemini")
    assert (out.risk_pct, out.risk_level, out.eta_hours) == (85, "RED", 6)
    env = Envelope[RiskAlertOut].ok(out).model_dump(mode="json")
    assert env["status"] == "ok" and env["error"] is None
    assert env["data"]["ds_id"] == "kalutara_bulathsinhala"


def test_envelope_error_shape() -> None:
    env = Envelope[RiskAlertOut].fail("AI_UNAVAILABLE", "Gemini timed out")
    assert env.model_dump(mode="json") == {
        "status": "error",
        "data": None,
        "error": {"code": "AI_UNAVAILABLE", "message": "Gemini timed out"},
    }
    with pytest.raises(ValidationError):
        Envelope[RiskAlertOut](status="ok", data=None, error=None)


def test_plant_doctor_cannot_spray_during_rain_warning() -> None:
    base = {
        "disease_id": "rice_blast",
        "disease_name": "Rice blast",
        "confidence_pct": 82,
        "rain_safe_timing": "Wait until rain stops",
        "treatment_steps": ["Remove infected leaves"],
        "source": "cache",
    }
    PlantDoctorOut(**base, spray_now=False, rain_warning=True)
    with pytest.raises(ValidationError):
        PlantDoctorOut(**base, spray_now=True, rain_warning=True)


def test_crop_explorer_badge_rules() -> None:
    common = {"guide": ["Plant in Maha season"], "source": "gemini"}
    CropExplorerOut(crop_name="Paddy", is_core_crop=True, verified_badge="OFFICIAL_DOA", **common)
    with pytest.raises(ValidationError):
        CropExplorerOut(
            crop_name="Dragon fruit",
            is_core_crop=False,
            verified_badge="GEMINI_SEARCH_GROUNDED",
            **common,
        )  # no sources
    CropExplorerOut(
        crop_name="Dragon fruit",
        is_core_crop=False,
        verified_badge="GEMINI_SEARCH_GROUNDED",
        sources=["https://doa.gov.lk/"],
        **common,
    )


def test_rescue_plan_needs_three_ordered_phases() -> None:
    phases = [{"window": w, "steps": ["x"]} for w in ("0-24h", "24-48h", "48-72h")]
    RescuePlanAI(phases=phases)
    with pytest.raises(ValidationError):
        RescuePlanAI(phases=list(reversed(phases)))


def test_triage_score_band_and_input_cleaning() -> None:
    TriageAI(urgency="HIGH", priority_score=90, reason="Field fully submerged")
    with pytest.raises(ValidationError):
        TriageAI(urgency="LOW", priority_score=90, reason="mismatch")
    r = DamageReportIn(
        report_id=1,
        ds_id="ANU-KEK",
        crop="paddy",
        acres_affected=2,
        description="flooded\x00 field\x07",
    )
    assert r.description == "flooded field"
    with pytest.raises(ValidationError):
        DamageReportIn(report_id=1, ds_id="ANU-KEK", crop="paddy", acres_affected=2,
                       description="x" * 1001)
