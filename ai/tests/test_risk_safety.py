"""Risk agent: deterministic numbers, safe rebuild and Document 00 bands (offline)."""

from __future__ import annotations

import logging
from typing import Any

import pytest
from pydantic import BaseModel

from nova_ai import config, explain_risk, fallback
from nova_ai.agents import risk_agent
from nova_ai.schemas import RiskAlertOut, sms_is_gsm7

STEPS = ["Clear drains now.", "Move stored grain up.", "Listen to DS radio updates."]


@pytest.fixture(autouse=True)
def _isolated(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "AI_MODE", "auto")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "offline-fake-key")
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path / "cache")


def _fake_llm(monkeypatch: pytest.MonkeyPatch, data: dict[str, Any]) -> list[str]:
    prompts: list[str] = []

    def _fake(prompt: str, schema: type[BaseModel], **_: Any) -> BaseModel:
        prompts.append(prompt)
        return schema.model_validate(data)

    monkeypatch.setattr(risk_agent, "generate_json", _fake)
    return prompts


def test_model_numbers_never_reach_farmer(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        {
            "headline": "Risk 1% in 99 hours",
            "action_steps": ["Move 5 bags of grain.", *STEPS],
            "sms_text": "Risk 1% in 99 hours",
        },
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en")
    for text in (out.headline, out.sms_text):
        assert "88" in text and "6" in text
        assert "1%" not in text and "99" not in text
    assert out.action_steps == STEPS
    assert out.is_fallback is False


@pytest.mark.parametrize("lang", ["si", "ta"])
def test_local_digits_trigger_template(monkeypatch: pytest.MonkeyPatch, lang: str) -> None:
    _fake_llm(
        monkeypatch,
        {"headline": "අවදානම ෧෨%", "action_steps": STEPS, "sms_text": "அபாயம் ௧௨% {risk_pct}"},
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], lang)  # type: ignore[arg-type]
    assert out.headline == risk_agent._template_headline(lang, 88, 6)  # type: ignore[arg-type]
    assert out.sms_text == risk_agent._template_sms(lang, 88, 6)  # type: ignore[arg-type]


def test_sms_without_placeholder_uses_template(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(
        monkeypatch,
        {"headline": "Flood risk {risk_pct}%", "action_steps": STEPS, "sms_text": "Flood soon."},
    )
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en")
    assert out.sms_text == risk_agent._template_sms("en", 88, 6)
    assert out.headline == "Flood risk 88%"


def test_english_templates_are_gsm7() -> None:
    assert sms_is_gsm7(risk_agent._template_sms("en", 100, 168))
    assert risk_agent._template_headline("en", 1, 2).isascii()


def test_unusable_model_text_never_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, {"headline": "40 mm", "action_steps": [], "sms_text": "25mm"})
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "si")
    assert isinstance(out, RiskAlertOut)
    assert "88" in out.sms_text and len(out.action_steps) == 3


def test_text_empty_after_cleaning_uses_template(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, {"headline": "mm", "action_steps": ["mm"], "sms_text": "mm"})
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en")
    assert out.headline == risk_agent._template_headline("en", 88, 6)
    assert out.sms_text == risk_agent._template_sms("en", 88, 6)
    assert out.action_steps == [risk_agent._PADDING_STEP["en"]] * 3


def test_validation_error_rebuilds_from_templates(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, {"headline": "x", "action_steps": STEPS, "sms_text": "{risk_pct}%"})
    monkeypatch.setattr(risk_agent, "_safe_sms", lambda *_: "")  # force a ValidationError
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "ta")
    assert out.sms_text == risk_agent._template_sms("ta", 88, 6)
    assert out.action_steps == [risk_agent._PADDING_STEP["ta"]] * 3
    assert out.is_fallback is False


@pytest.mark.parametrize(
    ("pct", "band"), [(0, "GREEN"), (39, "GREEN"), (40, "YELLOW"), (79, "YELLOW"), (80, "RED"), (100, "RED")]
)
def test_band_from_pct(pct: int, band: str) -> None:
    assert risk_agent.band_from_pct(pct) == band


def test_band_aliases_and_unknown() -> None:
    assert risk_agent._normalize_risk_level("amber") == "YELLOW"
    assert risk_agent._normalize_risk_level("Yellow") == "YELLOW"
    assert risk_agent._normalize_risk_level("red") == "RED"
    with pytest.raises(ValueError):
        explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en", risk_level="PURPLE")


def test_band_mismatch_logs_and_uses_derived(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    prompts = _fake_llm(
        monkeypatch, {"headline": "x {risk_pct}%", "action_steps": STEPS, "sms_text": "{risk_pct}%"}
    )
    with caplog.at_level(logging.WARNING, logger="nova_ai.risk_agent"):
        out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "en", risk_level="GREEN")
    assert isinstance(out, RiskAlertOut)
    assert "derived RED" in caplog.text
    assert '"risk_level": "RED"' in prompts[0]


def test_band_sent_even_without_caller_level(monkeypatch: pytest.MonkeyPatch) -> None:
    prompts = _fake_llm(
        monkeypatch, {"headline": "x {risk_pct}%", "action_steps": STEPS, "sms_text": "{risk_pct}%"}
    )
    explain_risk("KAL-BUL", 45, 6, "flood", ["paddy"], "en")
    assert '"risk_level": "YELLOW"' in prompts[0]
