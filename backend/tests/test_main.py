import importlib
import sys

import pytest
from fastapi.testclient import TestClient

_TEST_JWT_SECRET = "test_main_secret_key_32bytes_long"

_MODULES_TO_RELOAD = [
    "backend.config",
    "backend.envelope",
    "backend.db",
    "backend.constants",
    "backend.security",
    "backend.routes.auth",
    "backend.routes.features",
    "backend.routes.weather",
    "backend.deps",
    "backend.main",
]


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
