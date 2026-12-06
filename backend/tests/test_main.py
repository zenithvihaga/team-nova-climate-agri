import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_nova.db"
    monkeypatch.setenv("DB_PATH", str(db_file))
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("JWT_SECRET", "test_secret")
    # Re-import to pick up patched env before app creation
    import importlib
    import backend.config as cfg
    importlib.reload(cfg)
    cfg.settings.__init__()


@pytest.fixture
def client(isolated_db):
    from backend.main import app
    with TestClient(app) as c:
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


def test_schema_creates_expected_tables(isolated_db, tmp_path):
    import sqlite3
    import os
    db_path = os.getenv("DB_PATH")
    from backend.db import get_connection, init_schema
    from backend import config as cfg
    cfg.settings.db_path = db_path
    conn = get_connection()
    init_schema(conn)
    cursor = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    )
    tables = {row[0] for row in cursor.fetchall()}
    conn.close()
    expected = {"users", "officer_claims", "sms_log", "damage_reports", "todo_log"}
    assert expected.issubset(tables), f"Missing tables: {expected - tables}"
