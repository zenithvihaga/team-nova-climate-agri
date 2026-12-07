import importlib
import sys

import pytest
from fastapi.testclient import TestClient

_TEST_JWT_SECRET = "test_main_secret_key_32bytes_long"

from backend.tests._helpers import BACKEND_MODULES as _MODULES_TO_RELOAD


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "main_test.db"))
    monkeypatch.setenv("JWT_SECRET", _TEST_JWT_SECRET)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("SMS_DRY_RUN", "1")
    monkeypatch.setenv("NOVA_DATA_DIR", str(tmp_path))
    for mod_name in _MODULES_TO_RELOAD:
        if mod_name in sys.modules:
            importlib.reload(sys.modules[mod_name])


@pytest.fixture
def client(isolated_env):
    import backend.main as main_mod
    with TestClient(main_mod.app) as c:
        yield c


def test_health_returns_success_envelope(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["error"] is None
    assert isinstance(body["data"], dict)
    assert body["data"]["service"] == "nova-api"


def test_unknown_route_returns_failure_envelope(client):
    resp = client.get("/nonexistent-route-xyz")
    assert resp.status_code == 404
    body = resp.json()
    assert body["status"] == "error"
    assert body["data"] is None
    assert body["error"]["code"] == "NOT_FOUND"
    assert isinstance(body["error"]["message"], str)


def test_default_paths_are_absolute_when_env_vars_unset(monkeypatch):
    """G-10: DB_PATH and NOVA_DATA_DIR defaults must be absolute paths from the repo root."""
    import os
    import importlib
    import sys

    monkeypatch.delenv("DB_PATH", raising=False)
    monkeypatch.delenv("NOVA_DATA_DIR", raising=False)
    monkeypatch.setenv("JWT_SECRET", "qa006_path_test_32bytes_padded_xxxx")
    monkeypatch.setenv("NOVA_SKIP_DOTENV", "1")
    monkeypatch.setenv("SMS_DRY_RUN", "1")
    monkeypatch.setenv("DEMO_MODE", "1")

    # Reload config to pick up unset env vars.
    if "backend.config" in sys.modules:
        importlib.reload(sys.modules["backend.config"])
    from backend.config import Settings
    s = Settings()

    assert os.path.isabs(s.db_path), f"db_path is relative: {s.db_path}"
    assert os.path.isabs(s.nova_data_dir), f"nova_data_dir is relative: {s.nova_data_dir}"
    assert s.db_path.endswith("nova.db")
    assert s.nova_data_dir.endswith("data") or "data" in s.nova_data_dir


def test_schema_creates_expected_tables(isolated_env, tmp_path):
    import os
    db_path = os.getenv("DB_PATH")
    import backend.config as cfg
    cfg.settings.db_path = db_path
    from backend.db import get_connection, init_schema
    conn = get_connection()
    init_schema(conn)
    cursor = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    )
    tables = {row[0] for row in cursor.fetchall()}
    conn.close()
    expected = {"users", "officer_claims", "sms_log", "damage_reports", "todo_log"}
    assert expected.issubset(tables), f"Missing tables: {expected - tables}"
