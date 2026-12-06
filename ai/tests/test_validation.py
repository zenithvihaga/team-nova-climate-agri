"""Runtime input validation inside agent functions (offline)."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from nova_ai import config, diagnose, explain_risk, fallback, plan_from_soil
from nova_ai.validation import (
    CORE_CROP_IDS,
    PILOT_DS_IDS,
    require_core_crop,
    require_finite_positive,
    require_range,
)

IMG = b"\xff\xd8\xff\xe0offline-test-image"


@pytest.fixture(autouse=True)
def _offline(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "AI_MODE", "cache")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path / "cache")


def test_constants_match_document_00() -> None:
    assert len(PILOT_DS_IDS) == 12 and len(set(PILOT_DS_IDS)) == 12
    assert CORE_CROP_IDS == ("paddy", "chilli", "tomato", "carrot", "potato")


@pytest.mark.parametrize(
    "call",
    [
        lambda: explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "fr"),  # type: ignore[arg-type]
        lambda: explain_risk("INVALID", 88, 6, "flood", ["paddy"], "si"),
        lambda: diagnose(IMG, "paddy", 10, 0.0, lang="fr"),  # type: ignore[arg-type]
        lambda: diagnose(IMG, "tea", 10, 0.0, lang="si"),
        lambda: diagnose(IMG, "paddy", 150, 0.0, lang="si"),
        lambda: diagnose(IMG, "paddy", 10, -1, lang="si"),
        lambda: diagnose(IMG, "paddy", float("nan"), 0.0, lang="si"),
        lambda: plan_from_soil(IMG, float("nan"), "KAL-BUL", 1.0, "si"),
        lambda: plan_from_soil(IMG, 150000, "KAL-BUL", float("inf"), "si"),
        lambda: plan_from_soil(IMG, 150000, "INVALID", 1.0, "si"),
        lambda: plan_from_soil(IMG, 150000, "KAL-BUL", 1.0, "fr"),  # type: ignore[arg-type]
    ],
    ids=[
        "risk_lang_fr",
        "risk_ds_invalid",
        "leaf_lang_fr",
        "leaf_crop_tea",
        "leaf_rain_prob_150",
        "leaf_rain_mm_negative",
        "leaf_rain_prob_nan",
        "soil_budget_nan",
        "soil_acres_inf",
        "soil_ds_invalid",
        "soil_lang_fr",
    ],
)
def test_invalid_input_raises_value_error(call: Callable[[], Any]) -> None:
    with pytest.raises(ValueError):
        call()


def test_valid_inputs_still_work() -> None:
    assert diagnose(IMG, " Paddy ", 10, 0.0, lang="si").is_fallback is True
    assert plan_from_soil(IMG, 150000, "NUE-KOT", 0.5, "ta").is_fallback is True
    assert explain_risk("ANU-MED", 0, 0, "drought", ["chilli"], "en").is_fallback is True


def test_helpers() -> None:
    assert require_core_crop(" Tomato ") == "tomato"
    assert require_finite_positive("x", 2) == 2.0
    assert require_range("x", 0, 0, 100) == 0.0
    for bad in (True, "5", None):
        with pytest.raises(ValueError):
            require_finite_positive("x", bad)
