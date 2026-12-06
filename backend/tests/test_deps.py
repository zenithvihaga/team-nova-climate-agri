"""Tests for auth dependencies: get_current_user, require_officer, require_farmer."""
import importlib
import sys
from datetime import datetime, timedelta, timezone

import jwt as pyjwt
import pytest
from fastapi.testclient import TestClient

_TEST_JWT_SECRET = "test_deps_secret_key_32bytes_long"
_OTHER_SECRET = "other_secret_key_that_is_different_32b"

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
    monkeypatch.setenv("DB_PATH", str(tmp_path / "deps_test.db"))
    monkeypatch.setenv("JWT_SECRET", _TEST_JWT_SECRET)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("SMS_DRY_RUN", "1")
    monkeypatch.setenv("DEMO_MODE", "1")
    monkeypatch.setenv("NOVA_DATA_DIR", str(tmp_path))
    for mod_name in _MODULES_TO_RELOAD:
        if mod_name in sys.modules:
            importlib.reload(sys.modules[mod_name])


@pytest.fixture
def client(isolated_env):
    import backend.main as main_mod
    with TestClient(main_mod.app) as c:
        yield c


# ---------------------------------------------------------------------------
# Helpers — seed users and generate tokens directly
# ---------------------------------------------------------------------------

def _seed_user(tmp_path, phone: str, role: str, ds_id: str) -> int:
    """Insert a synthetic user and return their id."""
    import os
    import backend.config as cfg
    from backend.db import get_connection, init_schema
    cfg.settings.db_path = str(tmp_path / "deps_test.db")
    conn = get_connection()
    init_schema(conn)
    conn.execute(
        "INSERT OR IGNORE INTO users (phone, role, ds_id, pw_hash) VALUES (?, ?, ?, 'x')",
        (phone, role, ds_id),
    )
    conn.commit()
    row = conn.execute("SELECT id FROM users WHERE phone = ?", (phone,)).fetchone()
    conn.close()
    return row[0]


def _make_token(user_id: int, role: str, ds_id: str, secret: str = _TEST_JWT_SECRET,
                exp_offset_h: int = 1, omit_claims: list[str] | None = None) -> str:
    payload: dict = {
        "sub": str(user_id),
        "role": role,
        "ds_id": ds_id,
        "exp": datetime.now(tz=timezone.utc) + timedelta(hours=exp_offset_h),
    }
    for claim in (omit_claims or []):
        payload.pop(claim, None)
    return pyjwt.encode(payload, secret, algorithm="HS256")


# ---------------------------------------------------------------------------
# get_current_user — authentication cases
# ---------------------------------------------------------------------------

def test_missing_auth_header_returns_401(client):
    resp = client.get("/api/officer/dashboard")
    assert resp.status_code == 401
    body = resp.json()
    assert body["error"]["code"] == "UNAUTHORIZED"


def test_malformed_auth_header_returns_401(client):
    resp = client.get("/api/officer/dashboard", headers={"Authorization": "Token abc"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "UNAUTHORIZED"


def test_expired_token_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200001", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL", exp_offset_h=-1)
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "UNAUTHORIZED"


def test_wrong_secret_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200002", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL", secret=_OTHER_SECRET)
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401


def test_alg_none_token_returns_401(client):
    # Craft a "none" algorithm JWT manually
    import base64
    header = base64.urlsafe_b64encode(b'{"alg":"none","typ":"JWT"}').rstrip(b"=").decode()
    payload_bytes = base64.urlsafe_b64encode(
        b'{"sub":"1","role":"officer","ds_id":"KAL-BUL","exp":9999999999}'
    ).rstrip(b"=").decode()
    token = f"{header}.{payload_bytes}."
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401


def test_deleted_user_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200003", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL")

    # Delete user from DB
    import backend.config as cfg
    from backend.db import get_connection
    cfg.settings.db_path = str(tmp_path / "deps_test.db")
    conn = get_connection()
    conn.execute("DELETE FROM users WHERE id = ?", (uid,))
    conn.commit()
    conn.close()

    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "UNAUTHORIZED"


def test_token_missing_ds_id_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200004", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL", omit_claims=["ds_id"])
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401


def test_token_missing_role_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200005", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL", omit_claims=["role"])
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401


def test_token_missing_sub_returns_401(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200006", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL", omit_claims=["sub"])
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Role guards
# ---------------------------------------------------------------------------

def test_wrong_role_farmer_accessing_officer_endpoint_returns_403(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200010", "farmer", "KAL-BUL")
    token = _make_token(uid, "farmer", "KAL-BUL")
    resp = client.get(
        "/api/officer/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "FORBIDDEN_ROLE"


def test_wrong_role_officer_accessing_farmer_endpoint_returns_403(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771200011", "officer", "KAL-BUL")
    token = _make_token(uid, "officer", "KAL-BUL")
    resp = client.post(
        "/api/damage-report",
        json={"description": "test"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "FORBIDDEN_ROLE"


# ---------------------------------------------------------------------------
# DS jurisdiction enforcement — cross-division access is impossible
# ---------------------------------------------------------------------------

def test_officer_cannot_see_another_divisions_data(tmp_path, client):
    """Seed data in KAL-BUL and KAL-AGA; each officer sees only their own."""
    uid_bul = _seed_user(tmp_path, "+94771300001", "officer", "KAL-BUL")
    uid_aga = _seed_user(tmp_path, "+94771300002", "officer", "KAL-AGA")
    uid_farmer_bul = _seed_user(tmp_path, "+94771300010", "farmer", "KAL-BUL")

    # Seed a damage report in KAL-BUL
    import backend.config as cfg
    from backend.db import get_connection
    cfg.settings.db_path = str(tmp_path / "deps_test.db")
    conn = get_connection()
    conn.execute(
        "INSERT INTO damage_reports (user_id, ds_id, description) VALUES (?, 'KAL-BUL', 'flood')",
        (uid_farmer_bul,),
    )
    conn.commit()
    conn.close()

    token_bul = _make_token(uid_bul, "officer", "KAL-BUL")
    token_aga = _make_token(uid_aga, "officer", "KAL-AGA")

    # KAL-BUL officer can see the report
    resp_bul = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token_bul}"})
    assert resp_bul.status_code == 200
    assert len(resp_bul.json()["data"]["damage_reports"]) == 1

    # KAL-AGA officer cannot see KAL-BUL data
    resp_aga = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token_aga}"})
    assert resp_aga.status_code == 200
    assert len(resp_aga.json()["data"]["damage_reports"]) == 0
