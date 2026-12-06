"""Plant doctor: deterministic rain warning, dosage filter, cross-crop check (offline)."""

from __future__ import annotations

from typing import Any

import pytest
from pydantic import BaseModel

from nova_ai import config, diagnose, fallback
from nova_ai.agents import plant_doctor_agent as pda

IMG = b"\xff\xd8\xff\xe0offline-test-image"


@pytest.fixture(autouse=True)
def _isolated(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "AI_MODE", "auto")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "offline-fake-key")
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path / "cache")


def _fake_llm(monkeypatch: pytest.MonkeyPatch, **data: Any) -> None:
    payload = {
        "disease_id": "paddy_blast",
        "confidence": 0.9,
        "rain_warning": "",
        "treatment_steps": [],
        **data,
    }

    def _fake(prompt: str, schema: type[BaseModel], **_: Any) -> BaseModel:
        return schema.model_validate(payload)

    monkeypatch.setattr(pda, "generate_json", _fake)


@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_rain_guard_ignores_model_warning_and_drops_dosage(
    monkeypatch: pytest.MonkeyPatch, lang: str
) -> None:
    _fake_llm(
        monkeypatch,
        rain_warning="Dry weather; spray now.",
        treatment_steps=["Apply chemical X at 5 ml per litre.", "Spray the field today."],
    )
    diag = diagnose(IMG, "paddy", rain_prob_48h=80, rain_mm_48h=30.0, lang=lang)  # type: ignore[arg-type]
    assert diag.spray_now is False
    assert diag.rain_warning == pda._RAIN_WARNINGS[lang]  # type: ignore[index]
    assert not any("5 ml" in s or "Spray" in s for s in diag.treatment_steps)
    assert len(diag.treatment_steps) >= pda.MIN_TREATMENT_STEPS
    assert diag.treatment_steps[:2] == list(pda._SAFE_STEPS[lang][:2])  # type: ignore[index]
    assert len(set(diag.treatment_steps)) == len(diag.treatment_steps)


def test_no_rain_uses_deterministic_dry_warning(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, rain_warning="Storm with 90 mm tomorrow!")
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="si")
    assert diag.rain_warning == pda._NO_HEAVY_RAIN["si"]
    assert diag.spray_now is True


@pytest.mark.parametrize(
    "step",
    [
        "Mix 10g/l of fungicide.",
        "Use 2 kg per acre.",
        "Apply 250 ppm solution.",
        "Use a 5% solution.",
        "ලීටරයට ග්‍රෑම් 10 බැගින් යොදන්න.",
        "லிட்டருக்கு 5 மி.லி கலக்கவும்.",
        "Use 3 tbsp per bucket.",
    ],
)
def test_dosage_steps_are_dropped(monkeypatch: pytest.MonkeyPatch, step: str) -> None:
    _fake_llm(monkeypatch, treatment_steps=[step, "Remove weeds around bunds."])
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="en")
    assert step not in diag.treatment_steps
    assert "Remove weeds around bunds." in diag.treatment_steps


def test_safe_steps_kept_when_spray_allowed(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, treatment_steps=["Spray in a dry window.", "Remove 5 leaves."])
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="en")
    assert diag.spray_now is True
    assert diag.treatment_steps == ["Spray in a dry window.", "Remove 5 leaves."]


def test_cross_crop_disease_becomes_unknown(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, disease_id="potato_late_blight", confidence=0.95)
    diag = diagnose(IMG, "paddy", rain_prob_48h=10, rain_mm_48h=0.0, lang="si")
    assert diag.disease_id == "unknown"
    assert diag.confidence <= 0.49
    assert diag.spray_now is False
    assert pda._CONSULT_MESSAGES["si"] in diag.treatment_steps


def test_same_crop_disease_is_kept(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_llm(monkeypatch, disease_id="potato_late_blight", confidence=0.95)
    diag = diagnose(IMG, " Potato ", rain_prob_48h=10, rain_mm_48h=0.0, lang="en")
    assert diag.disease_id == "potato_late_blight"
    assert diag.name == "Potato Late Blight"
