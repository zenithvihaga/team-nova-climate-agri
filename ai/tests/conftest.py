"""Shared pytest fixtures for the offline nova_ai test suite."""

from __future__ import annotations

import pytest

from nova_ai import config


@pytest.fixture(autouse=True)
def _force_api_key_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep tests offline even when the local .env enables Vertex AI."""
    monkeypatch.setattr(config, "GOOGLE_GENAI_USE_VERTEXAI", False)
