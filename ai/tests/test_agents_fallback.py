"""Offline tests for Day-1 agents, fallback engine, and cache keys (no API key needed)."""

from __future__ import annotations

import logging
import re

import pytest

from nova_ai import config, diagnose, explain_risk, fallback, plan_from_soil
from nova_ai.client import run_with_fallback
from nova_ai.fallback import cache_key, load_cached, load_generic_fallback, save_cached
from nova_ai.schemas import (
    CropExplorerOut,
    PlantDiagnosis,
    RiskAlertOut,
    SoilCropPlan,
    TriageResult,
)


@pytest.fixture(autouse=True)
def _force_offline_cache_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ensure every test runs offline with AI_MODE=cache and empty GEMINI_API_KEY."""
    monkeypatch.setattr(config, "AI_MODE", "cache")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")


def test_cache_key_hashes_bytes_deterministically() -> None:
    """Bytes in nested payloads must be replaced by SHA-256 hex before hashing."""
    p1 = {"img": b"\xff\xd8\xff\xe0fake-jpeg-1", "nested": [b"abc"], "lang": "si"}
    p2 = {"lang": "si", "nested": [b"abc"], "img": b"\xff\xd8\xff\xe0fake-jpeg-1"}
    p3 = {"img": b"\xff\xd8\xff\xe0fake-jpeg-2", "nested": [b"abc"], "lang": "si"}

    assert cache_key("plant_doctor", p1) == cache_key("plant_doctor", p2)
    assert cache_key("plant_doctor", p1) != cache_key("plant_doctor", p3)


def test_generic_fallbacks_all_five_features() -> None:
    """All 5 features must have valid generic fallbacks with is_fallback=True."""
    from nova_ai.agents import plant_doctor_agent, risk_agent, soil_vision_agent, triage_agent

    # Generic fallbacks are consumed through each agent's private run schema.
    schemas = {
        "risk": risk_agent._RiskRunOut,
        "plant_doctor": plant_doctor_agent._PlantRunOut,
        "soil_vision": soil_vision_agent._SoilRunOut,
        "crop_explorer": CropExplorerOut,
        "triage": triage_agent._TriageRunOut,
    }
    for feature, schema in schemas.items():
        for lang in ("si", "ta", "en"):
            obj = load_generic_fallback(feature, schema, lang=lang)  # type: ignore[arg-type]
            assert obj.is_fallback is True


@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_risk_agent_offline_cache(lang: str) -> None:
    """Risk agent outputs valid RiskAlertOut, <160 SMS, no 'mm', and exact input numbers."""
    out = explain_risk(
        ds_id="KAL-BUL",
        risk_level="RED",
        risk_pct=87,
        eta_hours=5,
        hazard="flash_flood",
        crops=["paddy", "chilli"],
        lang=lang,  # type: ignore[arg-type]
    )
    assert isinstance(out, RiskAlertOut)
    assert out.is_fallback is True
    assert out.lang == lang
    assert len(out.action_steps) == 3
    assert len(out.sms_text) < 160
    assert not re.search(r"(?i)\bmm\b", out.sms_text)
    assert "87" in out.headline and "5" in out.headline
    assert "87" in out.sms_text and "5" in out.sms_text


def test_plant_doctor_rain_guard_and_low_confidence_guard() -> None:
    """High rain probability forces spray_now=False; low confidence advises officer consult."""
    diag = diagnose(
        image_bytes=b"sample-leaf-image-bytes",
        crop="paddy",
        rain_prob_48h=75,
        rain_mm_48h=48.0,
        lang="en",
    )
    assert isinstance(diag, PlantDiagnosis)
    assert diag.spray_now is False
    assert diag.is_fallback is True
    assert any("agriculture advisor" in step.lower() for step in diag.treatment_steps)
    assert "48.0" not in diag.rain_warning and not re.search(r"(?i)\bmm\b", diag.rain_warning)


def test_soil_vision_cost_scales_linearly_with_acres() -> None:
    """cost_plan and est_cost_rs for 2 acres must equal exactly 2x the 1-acre cost."""
    img = b"sample-soil-image-bytes"
    plan_1 = plan_from_soil(
        image_bytes=img,
        budget_rs=120000.0,
        ds_id="ANU-NUW",
        acres=1.0,
        lang="si",
    )
    plan_2 = plan_from_soil(
        image_bytes=img,
        budget_rs=120000.0,
        ds_id="ANU-NUW",
        acres=2.0,
        lang="si",
    )
    assert isinstance(plan_1, SoilCropPlan)
    assert isinstance(plan_2, SoilCropPlan)
    assert plan_1.cost_plan
    assert set(plan_1.cost_plan.keys()) == set(plan_2.cost_plan.keys())
    for key in plan_1.cost_plan:
        assert plan_2.cost_plan[key] == pytest.approx(2.0 * plan_1.cost_plan[key])
    for opt1, opt2 in zip(plan_1.top_crops, plan_2.top_crops, strict=True):
        assert opt2.est_cost_rs == pytest.approx(2.0 * opt1.est_cost_rs)


def test_auto_mode_logs_failure_without_api_key_and_falls_back(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """In auto mode, failed live calls log reason (without API key) and return fallback."""
    secret = "super-secret-test-key-123"
    monkeypatch.setattr(config, "AI_MODE", "auto")
    monkeypatch.setattr(config, "GEMINI_API_KEY", secret)

    def _failing_live() -> TriageResult:
        raise RuntimeError(f"bad model with key {secret}")

    with caplog.at_level(logging.WARNING):
        res = run_with_fallback("triage", {"note": "test", "lang": "en"}, TriageResult, _failing_live)

    assert isinstance(res, TriageResult)
    assert res.is_fallback is True
    assert "RuntimeError" in caplog.text
    assert secret not in caplog.text


def test_save_and_load_cached_roundtrip(
    tmp_path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """save_cached and load_cached roundtrip validated models in cache mode."""
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path)
    payload = {"note": "paddy flooded", "lang": "en"}
    key = cache_key("triage", payload)
    expected = TriageResult(
        urgency="HIGH",
        reason="Cached triage decision.",
        priority_score=90,
        is_fallback=False,
    )
    save_cached("triage", key, expected)
    loaded = load_cached("triage", key, TriageResult)
    assert loaded == expected

    res = run_with_fallback(
        "triage",
        payload,
        TriageResult,
        lambda: (_ for _ in ()).throw(AssertionError("live_call should not run in cache mode")),
    )
    assert res == expected
