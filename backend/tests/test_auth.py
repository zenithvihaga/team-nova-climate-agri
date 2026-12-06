import importlib
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# A 32-byte key to avoid PyJWT InsecureKeyLengthWarning in tests
_TEST_JWT_SECRET = "test_auth_secret_key_32bytes_long"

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
    db_file = str(tmp_path / "auth_test.db")
    monkeypatch.setenv("DB_PATH", db_file)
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
# Helper
# ---------------------------------------------------------------------------

_VALID_CLAIM = {
    "phone": "+94771000001",
    "password": "SecurePass2026!",
    "claim_code": "AGRI-KAL-BUL-2026",
}


def _claim_officer(client: TestClient, overrides: dict | None = None) -> dict:
    body = dict(_VALID_CLAIM)
    if overrides:
        body.update(overrides)
    resp = client.post("/api/auth/officer-claim", json=body)
    return resp


# ---------------------------------------------------------------------------
# POST /api/auth/officer-claim
# ---------------------------------------------------------------------------

def test_officer_claim_success(client):
    resp = _claim_officer(client)
    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "ok"
    assert body["error"] is None
    data = body["data"]
    assert data["role"] == "officer"
    assert data["ds_id"] == "KAL-BUL"
    assert isinstance(data["token"], str) and len(data["token"]) > 10

    # Token must decode with correct claims
    from backend.security import decode_access_token
    claims = decode_access_token(data["token"])
    assert claims["role"] == "officer"
    assert claims["ds_id"] == "KAL-BUL"
    assert "sub" in claims


def test_officer_claim_invalid_code_format(client):
    resp = _claim_officer(client, {"claim_code": "WRONG-FORMAT"})
    assert resp.status_code == 400
    body = resp.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "BAD_REQUEST"


def test_officer_claim_ds_id_not_in_allowlist(client):
    # AGRI-COL-COL-2026 is a valid format but COL-COL is not a pilot division
    resp = _claim_officer(client, {"claim_code": "AGRI-COL-COL-2026"})
    assert resp.status_code == 400
    body = resp.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "BAD_REQUEST"


def test_officer_claim_already_claimed(client):
    # First claim succeeds
    r1 = _claim_officer(client)
    assert r1.status_code == 201

    # Second claim on same ds_id (different phone) must be rejected
    r2 = _claim_officer(client, {"phone": "+94779999999"})
    assert r2.status_code == 403
    body = r2.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "DS_ALREADY_CLAIMED"


def test_officer_claim_long_password_rejected(client):
    # 73 ASCII bytes → exceeds 72-byte bcrypt limit
    long_pw = "a" * 73
    resp = _claim_officer(client, {"password": long_pw})
    assert resp.status_code == 400
    body = resp.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "BAD_REQUEST"


# ---------------------------------------------------------------------------
# D1 regression — codes file verification
# ---------------------------------------------------------------------------

def test_officer_claim_verified_against_codes_file(tmp_path, monkeypatch):
    """When officer_codes.json exists, only the codes listed in it are accepted."""
    codes = {"KAL-BUL": "AGRI-KAL-BUL-2026", "KAL-AGA": "AGRI-KAL-AGA-2026"}
    (tmp_path / "officer_codes.json").write_text(json.dumps(codes), encoding="utf-8")

    monkeypatch.setenv("DB_PATH", str(tmp_path / "d1_test.db"))
    monkeypatch.setenv("JWT_SECRET", _TEST_JWT_SECRET)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("SMS_DRY_RUN", "1")
    monkeypatch.setenv("DEMO_MODE", "0")  # codes file present, demo mode off
    monkeypatch.setenv("NOVA_DATA_DIR", str(tmp_path))

    for mod_name in _MODULES_TO_RELOAD:
        if mod_name in sys.modules:
            importlib.reload(sys.modules[mod_name])

    import backend.main as main_mod
    with TestClient(main_mod.app) as c:
        # Correct code from the file → should succeed
        resp = c.post("/api/auth/officer-claim", json={
            "phone": "+94771000001",
            "password": "Pass2026!",
            "claim_code": "AGRI-KAL-BUL-2026",
        })
        assert resp.status_code == 201, resp.json()

        # Wrong code for the same ds_id → should fail even though format is valid
        resp2 = c.post("/api/auth/officer-claim", json={
            "phone": "+94771000002",
            "password": "Pass2026!",
            "claim_code": "AGRI-KAL-AGA-2026",  # valid ds_id but KAL-BUL already claimed
        })
        # KAL-AGA was not yet claimed, but this is a valid code — should succeed
        assert resp2.status_code == 201, resp2.json()

        # A ds_id not in the codes file → 400
        resp3 = c.post("/api/auth/officer-claim", json={
            "phone": "+94771000003",
            "password": "Pass2026!",
            "claim_code": "AGRI-KAL-PAL-2026",  # not in codes file
        })
        assert resp3.status_code == 400
        assert resp3.json()["error"]["code"] == "BAD_REQUEST"


# ---------------------------------------------------------------------------
# POST /api/auth/login
# ---------------------------------------------------------------------------

def test_login_success(client):
    # Register an officer first
    _claim_officer(client)

    resp = client.post("/api/auth/login", json={
        "phone": _VALID_CLAIM["phone"],
        "password": _VALID_CLAIM["password"],
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["error"] is None
    data = body["data"]
    assert data["role"] == "officer"
    assert data["ds_id"] == "KAL-BUL"

    # Verify token carries correct identity
    from backend.security import decode_access_token
    claims = decode_access_token(data["token"])
    assert claims["role"] == "officer"
    assert claims["ds_id"] == "KAL-BUL"


def test_login_wrong_password(client):
    _claim_officer(client)

    resp = client.post("/api/auth/login", json={
        "phone": _VALID_CLAIM["phone"],
        "password": "WrongPassword!",
    })
    assert resp.status_code == 401
    body = resp.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "UNAUTHORIZED"


def test_login_unknown_phone(client):
    resp = client.post("/api/auth/login", json={
        "phone": "+94770000000",
        "password": "AnyPassword!",
    })
    assert resp.status_code == 401
    body = resp.json()
    assert body["status"] == "error"
    assert body["error"]["code"] == "UNAUTHORIZED"


def test_login_wrong_password_same_response_as_unknown_phone(client):
    _claim_officer(client)

    wrong_pw = client.post("/api/auth/login", json={
        "phone": _VALID_CLAIM["phone"],
        "password": "WrongPassword!",
    }).json()

    unknown = client.post("/api/auth/login", json={
        "phone": "+94770000000",
        "password": "WrongPassword!",
    }).json()

    assert wrong_pw["error"]["code"] == unknown["error"]["code"]
    assert wrong_pw["error"]["message"] == unknown["error"]["message"]


# ---------------------------------------------------------------------------
# D3 regression — dummy_verify is called for unknown phone (code-path check)
# ---------------------------------------------------------------------------

def test_login_dummy_verify_called_for_unknown_user(monkeypatch, isolated_env):
    """Assert the dummy_verify code path is taken when no user row is found."""
    import backend.routes.auth as auth_mod

    calls: list[str] = []

    original_dummy = auth_mod.dummy_verify

    def spy_dummy_verify(plain: str) -> None:
        calls.append(plain)
        return original_dummy(plain)

    monkeypatch.setattr(auth_mod, "dummy_verify", spy_dummy_verify)

    import backend.main as main_mod
    with TestClient(main_mod.app) as c:
        resp = c.post("/api/auth/login", json={
            "phone": "+94770000000",  # never registered
            "password": "AnyPassword!",
        })
    assert resp.status_code == 401
    assert len(calls) == 1, "dummy_verify must be called exactly once for unknown phone"
    assert calls[0] == "AnyPassword!"


# ---------------------------------------------------------------------------
# security unit tests — decode_access_token
# ---------------------------------------------------------------------------

def test_decode_expired_token_raises(isolated_env):
    import jwt as pyjwt
    from datetime import datetime, timezone, timedelta
    from backend.security import decode_access_token, ExpiredTokenError

    expired_token = pyjwt.encode(
        {
            "sub": "1",
            "role": "officer",
            "ds_id": "KAL-BUL",
            "exp": datetime.now(tz=timezone.utc) - timedelta(seconds=10),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )

    with pytest.raises(ExpiredTokenError):
        decode_access_token(expired_token)


def test_decode_tampered_token_raises(isolated_env):
    from backend.security import decode_access_token, InvalidTokenError

    with pytest.raises(InvalidTokenError):
        decode_access_token("eyJhbGciOiJIUzI1NiJ9.tampered_payload.invalid_sig")


# ---------------------------------------------------------------------------
# D4 regression — required JWT claims validation
# ---------------------------------------------------------------------------

def test_decode_token_missing_ds_id_raises(isolated_env):
    """A token without ds_id must be rejected by decode_access_token."""
    import jwt as pyjwt
    from datetime import datetime, timezone, timedelta
    from backend.security import decode_access_token, InvalidTokenError

    token = pyjwt.encode(
        {
            "sub": "1",
            "role": "officer",
            # ds_id intentionally omitted
            "exp": datetime.now(tz=timezone.utc) + timedelta(hours=1),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_decode_token_invalid_role_raises(isolated_env):
    """A token with an unrecognised role must be rejected."""
    import jwt as pyjwt
    from datetime import datetime, timezone, timedelta
    from backend.security import decode_access_token, InvalidTokenError

    token = pyjwt.encode(
        {
            "sub": "1",
            "role": "admin",  # not in SUPPORTED_ROLES
            "ds_id": "KAL-BUL",
            "exp": datetime.now(tz=timezone.utc) + timedelta(hours=1),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_decode_token_invalid_ds_id_raises(isolated_env):
    """A token with a ds_id outside the pilot allowlist must be rejected."""
    import jwt as pyjwt
    from datetime import datetime, timezone, timedelta
    from backend.security import decode_access_token, InvalidTokenError

    token = pyjwt.encode(
        {
            "sub": "1",
            "role": "officer",
            "ds_id": "COL-COL",  # not in VALID_DS_IDS
            "exp": datetime.now(tz=timezone.utc) + timedelta(hours=1),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_decode_token_missing_sub_raises(isolated_env):
    """A token without sub must be rejected."""
    import jwt as pyjwt
    from datetime import datetime, timezone, timedelta
    from backend.security import decode_access_token, InvalidTokenError

    token = pyjwt.encode(
        {
            # sub intentionally omitted
            "role": "officer",
            "ds_id": "KAL-BUL",
            "exp": datetime.now(tz=timezone.utc) + timedelta(hours=1),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


# ---------------------------------------------------------------------------
# D2 regression — negative acres rejected by DB and Pydantic
# ---------------------------------------------------------------------------

def test_negative_acres_rejected(isolated_env):
    """The DB CHECK(acres >= 0.0) must prevent negative acreage insertion."""
    import sqlite3
    import os
    db_path = os.getenv("DB_PATH")

    import backend.config as cfg
    cfg.settings.db_path = db_path
    from backend.db import get_connection, init_schema

    conn = get_connection()
    init_schema(conn)
    # Insert a valid user so foreign key is satisfied
    conn.execute(
        "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'farmer', 'KAL-BUL', 'x')",
        ("+94771000099",),
    )
    conn.commit()
    user_id = conn.execute("SELECT id FROM users WHERE phone = '+94771000099'").fetchone()[0]

    with pytest.raises(sqlite3.IntegrityError):
        with conn:
            conn.execute(
                "INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (?, 'KAL-BUL', 'test', -1.0)",
                (user_id,),
            )
    conn.close()
