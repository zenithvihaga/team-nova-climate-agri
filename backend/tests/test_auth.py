import importlib
import sys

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
    "backend.main",
]


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    db_file = str(tmp_path / "auth_test.db")
    monkeypatch.setenv("DB_PATH", db_file)
    monkeypatch.setenv("JWT_SECRET", _TEST_JWT_SECRET)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("SMS_DRY_RUN", "1")

    # Reload all backend modules in dependency order so each picks up the new env vars.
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
