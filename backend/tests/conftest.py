"""Session-wide safety for the backend test suite.

- Never read the developer's real .env (NOVA_SKIP_DOTENV=1).
- AI runs in offline cache mode; tests mock the adapter anyway.
- SMS is dry-run, and outbound HTTP through httpx is blocked: weather tests
  inject provider payloads by monkeypatching backend.weather_service._http_get.
"""

import os

os.environ["NOVA_SKIP_DOTENV"] = "1"
os.environ["AI_MODE"] = "cache"
os.environ["SMS_DRY_RUN"] = "1"
os.environ.setdefault("JWT_SECRET", "conftest_default_secret_value_9f3k2LmQ")

import httpx  # noqa: E402
import pytest  # noqa: E402


def _blocked(*_args, **_kwargs):
    raise httpx.ConnectError("Network access is disabled in tests")


@pytest.fixture(autouse=True)
def _no_network(monkeypatch):
    monkeypatch.setattr(httpx, "get", _blocked)
    monkeypatch.setattr(httpx, "post", _blocked)  # SMS provider calls
    monkeypatch.setenv("AI_MODE", "cache")
    monkeypatch.setenv("SMS_DRY_RUN", "1")
    monkeypatch.setenv("NOVA_SKIP_DOTENV", "1")
    monkeypatch.setenv("NOVA_AI_PATH", os.path.join(os.path.dirname(__file__), "_no_ai_here"))
    yield
