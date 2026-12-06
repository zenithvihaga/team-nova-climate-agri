"""SMS length is counted in real GSM-7 / UTF-16 units (offline)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from nova_ai.agents import risk_agent
from nova_ai.schemas import (
    SMS_MAX_CHARS_GSM,
    SMS_MAX_CHARS_UNICODE,
    RiskAlertOut,
    sms_length,
    sms_max_chars,
)

STEPS = ["Clear drains now.", "Move stored grain up.", "Listen to DS radio updates."]


def _alert(sms_text: str, lang: str = "en") -> RiskAlertOut:
    return RiskAlertOut(headline="h", action_steps=STEPS, sms_text=sms_text, lang=lang)  # type: ignore[arg-type]


def test_sinhala_96_ok_97_rejected() -> None:
    _alert("අ" * 96, "si")
    with pytest.raises(ValidationError):
        _alert("අ" * 97, "si")


def test_english_159_ok_160_rejected() -> None:
    _alert("a" * SMS_MAX_CHARS_GSM)
    with pytest.raises(ValidationError):
        _alert("a" * (SMS_MAX_CHARS_GSM + 1))


def test_gsm_extension_chars_count_double() -> None:
    text = "[" * 80
    assert sms_length(text) == 160
    assert sms_max_chars(text) == SMS_MAX_CHARS_GSM
    with pytest.raises(ValidationError):
        _alert(text)


def test_utf16_counts_astral_chars_as_two_units() -> None:
    assert sms_length("\U0001F327") == 2
    assert sms_max_chars("\U0001F327") == SMS_MAX_CHARS_UNICODE


def test_truncate_uses_sms_units() -> None:
    text = "word [x] " * 30
    out = risk_agent._truncate_words(text, sms_max_chars(text))
    assert sms_length(out) <= SMS_MAX_CHARS_GSM
    assert out.endswith("...")
    si = risk_agent._truncate_words("වැසි අවදානම " * 20, SMS_MAX_CHARS_UNICODE)
    assert sms_length(si) <= SMS_MAX_CHARS_UNICODE and si.endswith("…")
