"""Offline unit tests for nova_ai config and Pydantic v2 schemas."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from nova_ai import __version__, config
from nova_ai.schemas import (
    CropExplorerOut,
    CropOption,
    PlantDiagnosis,
    RiskAlertIn,
    RiskAlertOut,
    SoilCropPlan,
    TriageResult,
)


def test_package_metadata_and_config() -> None:
    """Verify package exports and non-secret config defaults."""
    assert __version__ == "0.1.0"
    assert config.AI_MODE in {"live", "cache", "auto"}
    assert isinstance(config.GEMINI_MODEL, str) and len(config.GEMINI_MODEL) > 0
    assert isinstance(config.AI_TIMEOUT_S, int) and config.AI_TIMEOUT_S > 0
    assert isinstance(config.NOVA_DATA_DIR, Path)


def test_all_schemas_valid() -> None:
    """Verify all seven locked schemas validate clean snake_case payloads."""
    alert_in = RiskAlertIn(
        ds_id="KAL-BUL",
        risk_pct=85,
        eta_hours=6,
        hazard="flash_flood",
        crops=["paddy", "chilli"],
    )
    assert alert_in.lang == "si"

    alert_out = RiskAlertOut(
        headline="High Flood Risk in Bulathsinhala",
        action_steps=[
            "Clear field drainage channels immediately.",
            "Move harvested paddy to high dry storage.",
            "Monitor official DS advisories closely.",
        ],
        sms_text="BULATHSINHALA FLOOD RISK 85% (6h). Clear drains & move grain now.",
        lang="en",
    )
    assert alert_out.is_fallback is False
    assert len(alert_out.sms_text) < 160

    diagnosis = PlantDiagnosis(
        disease_id="paddy_blast",
        name="Paddy Blast (Leaf & Neck Blast)",
        confidence=0.92,
        spray_now=False,
        rain_warning="Heavy rain expected within 4 hours; delay spraying.",
        treatment_steps=["Drain excess standing water", "Remove heavily infected leaves"],
    )
    assert diagnosis.spray_now is False

    option = CropOption(
        crop_id="paddy",
        suitability_pct=90,
        est_cost_rs=42000.0,
        reason="Short-duration variety suited to alluvial lowlands.",
    )
    soil_plan = SoilCropPlan(
        soil_type="alluvial",
        top_crops=[option],
        cost_plan={"seed": 12000.0, "fertilizer": 30000.0},
    )
    assert soil_plan.top_crops[0].crop_id == "paddy"

    explorer = CropExplorerOut(
        crop="paddy",
        verified=True,
        guide="Maintain bund heights and keep drainage outlets unobstructed.",
        sources=["Department of Agriculture Sri Lanka"],
    )
    assert explorer.verified is True

    triage = TriageResult(
        urgency="HIGH",
        reason="Submerged paddy field requiring immediate field inspection.",
        priority_score=95,
    )
    assert triage.urgency == "HIGH"


def test_risk_alert_out_enforces_sms_and_steps_constraints() -> None:
    """Verify SMS length (<160), no raw 'mm' units, and 3-step validation."""
    valid_steps = ["Step 1", "Step 2", "Step 3"]

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=valid_steps,
            sms_text="x" * 160,
            lang="en",
        )

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=valid_steps,
            sms_text="Heavy rain 150 mm expected in 6 hours.",
            lang="en",
        )

    with pytest.raises(ValidationError):
        RiskAlertOut(
            headline="Alert",
            action_steps=["Only one step"],
            sms_text="Immediate action needed for paddy fields.",
            lang="en",
        )
