"""get_client(): Vertex AI mode vs API-key mode (offline, genai.Client is faked)."""

from __future__ import annotations

from typing import Any

import pytest

from nova_ai import client, config, explain_risk, fallback
from nova_ai.schemas import RiskAlertOut


class _FakeClient:
    def __init__(self, **kwargs: Any) -> None:
        self.kwargs = kwargs


@pytest.fixture()
def fake_genai(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []

    def _factory(**kwargs: Any) -> _FakeClient:
        calls.append(kwargs)
        return _FakeClient(**kwargs)

    monkeypatch.setattr(client.genai, "Client", _factory)
    return calls


def test_vertex_mode_builds_vertex_client(
    monkeypatch: pytest.MonkeyPatch, fake_genai: list[dict[str, Any]]
) -> None:
    monkeypatch.setattr(config, "GOOGLE_GENAI_USE_VERTEXAI", True)
    monkeypatch.setattr(config, "GOOGLE_CLOUD_PROJECT", "demo-project")
    monkeypatch.setattr(config, "GOOGLE_CLOUD_LOCATION", "global")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    client.get_client()
    kwargs = fake_genai[0]
    assert kwargs["vertexai"] is True
    assert kwargs["project"] == "demo-project"
    assert kwargs["location"] == "global"
    assert "api_key" not in kwargs
    assert kwargs["http_options"].timeout == int(config.AI_TIMEOUT_S * 1000)


def test_vertex_mode_without_project_raises(
    monkeypatch: pytest.MonkeyPatch, fake_genai: list[dict[str, Any]]
) -> None:
    monkeypatch.setattr(config, "GOOGLE_GENAI_USE_VERTEXAI", True)
    monkeypatch.setattr(config, "GOOGLE_CLOUD_PROJECT", "  ")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "fake-key")
    with pytest.raises(RuntimeError, match="GOOGLE_CLOUD_PROJECT"):
        client.get_client()
    assert fake_genai == []


def test_api_key_mode_unchanged(
    monkeypatch: pytest.MonkeyPatch, fake_genai: list[dict[str, Any]]
) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "fake-key")
    monkeypatch.setattr(config, "GOOGLE_CLOUD_PROJECT", "demo-project")
    client.get_client()
    assert fake_genai[0] == {"vertexai": False, "api_key": "fake-key"}


def test_api_key_mode_empty_key_raises(
    monkeypatch: pytest.MonkeyPatch, fake_genai: list[dict[str, Any]]
) -> None:
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        client.get_client()
    assert fake_genai == []


def test_vertex_without_project_falls_back(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "AI_MODE", "auto")
    monkeypatch.setattr(config, "GOOGLE_GENAI_USE_VERTEXAI", True)
    monkeypatch.setattr(config, "GOOGLE_CLOUD_PROJECT", "")
    monkeypatch.setattr(fallback, "_CACHE_DIR", tmp_path / "cache")
    out = explain_risk("KAL-BUL", 88, 6, "flood", ["paddy"], "si")
    assert isinstance(out, RiskAlertOut)
    assert out.is_fallback is True


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(None, False), ("", False), ("true", True), ("TRUE", True), ("1", True), ("false", False), ("no", False)],
)
def test_parse_bool(raw: str | None, expected: bool) -> None:
    assert config._parse_bool(raw) is expected
