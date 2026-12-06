"""Offline Day-1 edge-case tests (no API key, no network).

Every test that exercises a "live" path monkeypatches ``generate_json`` in
the agent module, and the disk cache is redirected to a temp dir.
"""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import BaseModel, ValidationError

from nova_ai import config, diagnose, explain_risk, fallback, plan_from_soil
from nova_ai.agents import plant_doctor_agent, risk_agent, soil_vision_agent
from nova_ai.fallback import with_fallback
from nova_ai.schemas import (
    SMS_MAX_CHARS_GSM,
    SMS_MAX_CHARS_UNICODE,
    PlantDiagnosis,
    RiskAlertOut,
    SoilCropPlan,
    TriageResult,
)

IMG = b"\xff\xd8\xff\xe0offline-test-image"
STEPS_EN = ["Clear drains now.", "Move stored grain up.", "Listen to DS radio updates."]


@pytest.fixture(autouse=True)
def _isolated_live_env(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Auto mode, fake key, temp cache dir: nothing touches disk cache or network."""
    monkeypatch.setattr(config, "AI_MODE", "auto")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "offline-fake-key")
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path / "cache")


def _fake_llm(monkeypatch: pytest.MonkeyPatch, module: Any, data: dict[str, Any]) -> None:
    """Replace generate_json in an agent module with a schema-validating stub."""

    def _fake_generate_json(prompt: str, schema: type[BaseModel], **_: Any) -> BaseModel:
        return schema.model_validate(data)

    monkeypatch.setattr(module, "generate_json", _fake_generate_json)


def _plant_llm(
    monkeypatch: pytest.MonkeyPatch,
    disease_id: str = "paddy_blast",
    confidence: float = 0.9,
    **extra: Any,
) -> None:
    data = {
        "disease_id": disease_id,
        "confidence": confidence,
        "rain_warning": "",
        "treatment_steps": ["Remove infected leaves."],
        **extra,
    }
    _fake_llm(monkeypatch, plant_doctor_agent, data)


# --- Rain Guard -----------------------------------------------------------


@pytest.mark.parametrize(
    ("rain_prob", "rain_mm", "expected"),
    [(10, 20.0, False), (75, 0.0, False), (10, 2.0, True)],
)
def test_rain_guard_spray_now(
    monkeypatch: pytest.MonkeyPatch, rain_prob: int, rain_mm: float, expected: bool
) -> None:
    # The LLM "says spray" (extra key is ignored by the private schema).
    _plant_llm(monkeypatch, spray_now=True)
    diag = diagnose(IMG, "paddy", rain_prob_48h=rain_prob, rain_mm_48h=rain_mm, lang="en")
    assert diag.spray_now is expected
    assert diag.is_fallback is False


# --- Soil agent -----------------------------------------------------------


@pytest.mark.parametrize("budget", [0, -5])
def test_soil_rejects_non_positive_budget(budget: float) -> None:
    with pytest.raises(ValueError):
        plan_from_soil(IMG, budget_rs=budget, ds_id="KAL-BUL", acres=1.0, lang="si")


def test_soil_drops_hallucinated_crop_and_uses_own_cost(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        soil_vision_agent,
        {
            "soil_type": "reddish_brown_earth",
            "top_crops": [
                {"crop_id": "dragon_fruit", "suitability_pct": 95, "reason": "x"},
                {"crop_id": "chilli", "suitability_pct": 80, "reason": "y"},
                {"crop_id": "paddy", "suitability_pct": 70, "reason": "z"},
            ],
        },
    )
    acres = 2.0
    plan = plan_from_soil(IMG, budget_rs=150000, ds_id="KAL-BUL", acres=acres, lang="en")
    catalog = soil_vision_agent._load_crops_catalog()
    ids = [opt.crop_id for opt in plan.top_crops]
    assert ids == ["chilli", "paddy"]
    for opt in plan.top_crops:
        assert opt.crop_id in catalog
        assert opt.est_cost_rs == pytest.approx(float(catalog[opt.crop_id]["total_rs"]) * acres)
    assert plan.cost_plan["total_rs"] == pytest.approx(float(catalog["chilli"]["total_rs"]) * acres)
    assert plan.is_fallback is False


def test_soil_all_hallucinated_falls_back_to_catalog(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        soil_vision_agent,
        {
            "soil_type": "clay_loam",
            "top_crops": [{"crop_id": "durian", "suitability_pct": 99, "reason": "x"}],
        },
    )
    plan = plan_from_soil(IMG, budget_rs=150000, ds_id="KAL-BUL", acres=1.0, lang="si")
    catalog = soil_vision_agent._load_crops_catalog()
    assert len(plan.top_crops) >= 1
    assert all(opt.crop_id in catalog for opt in plan.top_crops)
    assert plan.top_crops[0].reason == soil_vision_agent._DEFAULT_CROP_REASONS["si"]


def test_crops_loader_accepts_cost_per_acre_rs() -> None:
    entry = {
        "crop_id": "paddy",
        "name_en": "Paddy (Rice)",
        "cost_per_acre_rs": {
            "seed": 12000,
            "fertilizer": 28000,
            "labour": 48000,
            "other": 22000,
            "total": 110000,
        },
    }
    norm = soil_vision_agent._normalize_crop_entry("paddy", entry)
    assert norm["total_rs"] == 110000.0
    assert norm["labor_rs"] == 48000.0
    assert soil_vision_agent._normalize_crop_entry("x", {"cost_per_acre_rs": 50000})[
        "total_rs"
    ] == 50000.0


# --- Risk agent: placeholders, raw units, SMS -----------------------------


def test_placeholder_cleanup_leaves_no_braces() -> None:
    out = risk_agent._fill_placeholders("{{risk_pct}}% / {eta_hours}h / { risk_pct }", 88, 6)
    assert "{" not in out and "}" not in out
    assert out == "88% / 6h / 88"


def test_explain_risk_fills_all_brace_styles(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        risk_agent,
        {
            "headline": "Flood risk {{ risk_pct }}% in {eta_hours} hours",
            "action_steps": STEPS_EN,
            "sms_text": "NOVA: {{risk_pct}}% flood risk in { eta_hours }h. Clear drains.",
        },
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en")
    for text in [out.headline, out.sms_text, *out.action_steps]:
        assert "{" not in text and "}" not in text
    assert "88" in out.headline and "6" in out.headline
    assert "88" in out.sms_text


@pytest.mark.parametrize(
    "text",
    ["Rain 25mm expected", "වැසි මි.මී. 40 ක්", "மழை 40 மி.மீ", "40 millimetres of rain"],
)
def test_raw_mm_rejected_by_schema(text: str) -> None:
    with pytest.raises(ValidationError):
        RiskAlertOut(headline="h", action_steps=STEPS_EN, sms_text=text, lang="en")


@pytest.mark.parametrize(
    ("text", "unit"),
    [
        ("Rain 25mm soon {risk_pct}%", "mm"),
        ("වැසි මි.මී. 40 ක් {risk_pct}%", "මි.මී"),
        ("மழை 40 மி.மீ {risk_pct}%", "மி.மீ"),
        ("වැසි මිලිමීටර 40 {risk_pct}%", "මිලිමීටර"),
        ("மழை மில்லிமீட்டர் {risk_pct}%", "மில்லிமீட்டர்"),
    ],
)
def test_raw_mm_stripped_by_sanitizer(text: str, unit: str) -> None:
    out = risk_agent._sanitize_sms(text, 88, 6)
    assert unit not in out
    assert "25" not in out and "40" not in out
    assert "88" in out


def test_sms_length_limits() -> None:
    si_97 = ("වැසි අවදානම ඉහළයි " * 10)[:97]
    assert len(si_97) == 97
    with pytest.raises(ValidationError):
        RiskAlertOut(headline="h", action_steps=STEPS_EN, sms_text=si_97, lang="si")
    truncated = risk_agent._sanitize_sms(si_97, 88, 6)
    assert len(truncated) <= SMS_MAX_CHARS_UNICODE
    assert truncated.endswith("…")
    RiskAlertOut(headline="h", action_steps=STEPS_EN, sms_text=truncated, lang="si")

    en_159 = "a" * SMS_MAX_CHARS_GSM
    RiskAlertOut(headline="h", action_steps=STEPS_EN, sms_text=en_159, lang="en")
    with pytest.raises(ValidationError):
        RiskAlertOut(headline="h", action_steps=STEPS_EN, sms_text=en_159 + "a", lang="en")
    long_en = risk_agent._sanitize_sms("word " * 50, 88, 6)
    assert len(long_en) <= SMS_MAX_CHARS_GSM and long_en.isascii()


def test_long_llm_sms_is_truncated_not_silent_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        risk_agent,
        {
            "headline": "ගංවතුර අවදානම {risk_pct}%",
            "action_steps": STEPS_EN,
            "sms_text": "NOVA: ගංවතුර අවදානම {risk_pct}% " + "කාණු පිරිසිදු කරන්න " * 10,
        },
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "si")
    assert out.is_fallback is False
    assert len(out.sms_text) <= SMS_MAX_CHARS_UNICODE
    assert "88" in out.sms_text


@pytest.mark.parametrize("lang", ["si", "ta"])
def test_padding_step_is_localized(monkeypatch: pytest.MonkeyPatch, lang: str) -> None:
    _fake_llm(
        monkeypatch,
        risk_agent,
        {"headline": "x {risk_pct}%", "action_steps": ["only one"], "sms_text": "NOVA {risk_pct}%"},
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], lang)  # type: ignore[arg-type]
    assert len(out.action_steps) == 3
    assert out.action_steps[1] == risk_agent._PADDING_STEP[lang]  # type: ignore[index]
    assert not out.action_steps[1].isascii()


def test_explain_risk_positional_call_and_risk_level(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        risk_agent,
        {"headline": "x {risk_pct}%", "action_steps": STEPS_EN, "sms_text": "NOVA {risk_pct}%"},
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "si")
    assert isinstance(out, RiskAlertOut) and out.lang == "si"
    out2 = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en", risk_level="yellow")
    assert isinstance(out2, RiskAlertOut)
    assert risk_agent._normalize_risk_level("AMBER") == "YELLOW"
    with pytest.raises(ValueError):
        explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en", risk_level="HIGH")


# --- Plant doctor: confidence and catalog ----------------------------------


def test_low_confidence_si_uses_sinhala_consult(monkeypatch: pytest.MonkeyPatch) -> None:
    _plant_llm(monkeypatch, confidence=0.3)
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="si")
    consult_si = plant_doctor_agent._CONSULT_MESSAGES["si"]
    assert diag.treatment_steps.count(consult_si) == 1
    assert plant_doctor_agent._CONSULT_MESSAGES["en"] not in diag.treatment_steps
    assert diag.spray_now is False


def test_unknown_disease_id_maps_to_unknown(monkeypatch: pytest.MonkeyPatch) -> None:
    _plant_llm(monkeypatch, disease_id="paddy_magic_rot", confidence=0.95)
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="en")
    assert diag.disease_id == "unknown"
    assert diag.confidence <= 0.49
    assert diag.spray_now is False


def test_catalog_name_comes_from_catalog(monkeypatch: pytest.MonkeyPatch) -> None:
    _plant_llm(monkeypatch, disease_id="paddy_blast", name="LLM made-up name")
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="en")
    by_id = plant_doctor_agent._catalog_by_id(plant_doctor_agent._load_diseases_catalog())
    assert diag.name == plant_doctor_agent._localized_name(by_id["paddy_blast"], "paddy_blast", "en")


# --- Client / fallback ----------------------------------------------------


def test_save_cached_oserror_keeps_live_result(monkeypatch: pytest.MonkeyPatch) -> None:
    import nova_ai.client as client

    def _boom(*_: Any, **__: Any) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(client, "save_cached", _boom)
    _fake_llm(
        monkeypatch,
        risk_agent,
        {"headline": "x {risk_pct}%", "action_steps": STEPS_EN, "sms_text": "NOVA {risk_pct}%"},
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en")
    assert out.is_fallback is False


@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_empty_key_all_agents_return_generic_fallback(
    monkeypatch: pytest.MonkeyPatch, lang: str
) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "AI_MODE", "auto")

    risk = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], lang)  # type: ignore[arg-type]
    leaf = diagnose(IMG, "paddy", rain_prob_48h=75, rain_mm_48h=20.0, lang=lang)  # type: ignore[arg-type]
    soil = plan_from_soil(IMG, budget_rs=150000, ds_id="KAL-BUL", acres=1.0, lang=lang)  # type: ignore[arg-type]

    assert isinstance(risk, RiskAlertOut) and risk.is_fallback is True
    assert isinstance(leaf, PlantDiagnosis) and leaf.is_fallback is True
    assert isinstance(soil, SoilCropPlan) and soil.is_fallback is True
    assert leaf.spray_now is False
    assert "88" in risk.sms_text


def test_with_fallback_decorator(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    @with_fallback("triage")
    def _triage(note: str, lang: str = "en") -> TriageResult:
        calls.append(note)
        return TriageResult(urgency="HIGH", reason="flooded", priority_score=90)

    ok = _triage("paddy flooded")
    assert ok.is_fallback is False and calls == ["paddy flooded"]

    @with_fallback("triage")
    def _broken(note: str, lang: str = "ta") -> TriageResult:
        raise RuntimeError("model down")

    res = _broken("x")
    assert isinstance(res, TriageResult) and res.is_fallback is True
    assert res.reason == fallback._TRIAGE_GENERIC["ta"]["reason"]


def test_generate_json_does_not_retry_on_429(monkeypatch: pytest.MonkeyPatch) -> None:
    import nova_ai.client as client
    from google.genai import errors

    calls: list[int] = []

    class _Models:
        def generate_content(self, **_: Any) -> None:
            calls.append(1)
            raise errors.ClientError(
                429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota"}}
            )

    class _Client:
        models = _Models()

    monkeypatch.setattr(client, "get_client", lambda: _Client())
    with pytest.raises(errors.ClientError):
        client.generate_json("p", TriageResult)
    assert len(calls) == 1

    # In auto mode the 429 goes straight to the generic fallback.
    res = client.run_with_fallback(
        "triage", {"lang": "en"}, TriageResult, lambda: client.generate_json("p", TriageResult)
    )
    assert res.is_fallback is True
    assert len(calls) == 2


def test_generate_json_still_retries_on_503(monkeypatch: pytest.MonkeyPatch) -> None:
    import nova_ai.client as client
    from google.genai import errors

    calls: list[int] = []

    class _Models:
        def generate_content(self, **_: Any) -> None:
            calls.append(1)
            raise errors.ServerError(
                503, {"error": {"code": 503, "status": "UNAVAILABLE", "message": "busy"}}
            )

    class _Client:
        models = _Models()

    monkeypatch.setattr(client, "get_client", lambda: _Client())
    with pytest.raises(errors.ServerError):
        client.generate_json("p", TriageResult)
    assert len(calls) == 2
