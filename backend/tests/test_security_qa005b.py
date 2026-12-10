"""QA-005B regressions: JWT validation, provisioning, demo isolation, throttling."""

import sqlite3
from datetime import datetime, timedelta, timezone

import jwt as pyjwt
import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import TEST_SECRET, bearer, mint_token, reload_backend, seed_user

CLAIM = {"phone": "+94770000101", "password": "OfficerPass#2026", "claim_code": "AGRI-KAL-BUL-2026"}


@pytest.fixture
def make_client(tmp_path, monkeypatch):
    def _make(**env):
        reload_backend(monkeypatch, tmp_path, **env)
        import backend.main as main_mod

        return TestClient(main_mod.app)

    return _make


def _dashboard(client, headers):
    return client.get("/api/officer/dashboard", headers=headers)


# ---------------------------------------------------------------------------
# JWT validation
# ---------------------------------------------------------------------------

def test_token_without_exp_rejected(make_client):
    with make_client() as c:
        uid = seed_user("+94770000201", "officer", "KAL-BUL")
        token = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"}, omit=("exp",))
        r = _dashboard(c, {"Authorization": f"Bearer {token}"})
        assert r.status_code == 401
        assert r.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.parametrize("omit", ["iat", "iss", "sub", "role", "ds_id"])
def test_token_missing_required_claim_rejected(make_client, omit):
    with make_client() as c:
        uid = seed_user("+94770000202", "officer", "KAL-BUL")
        token = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"}, omit=(omit,))
        assert _dashboard(c, {"Authorization": f"Bearer {token}"}).status_code == 401


@pytest.mark.parametrize(
    "claims",
    [
        {"role": ["officer"]},           # unhashable list (QA-005B TypeError)
        {"role": {"r": "officer"}},      # unhashable dict
        {"ds_id": ["KAL-BUL"]},
        {"ds_id": {"x": 1}},
        {"sub": 5},                      # wrong type
        {"sub": "0"},                    # not a positive id
        {"sub": "1 OR 1=1"},
        {"role": None},
    ],
)
def test_malformed_claim_types_return_401_not_500(make_client, claims):
    with make_client() as c:
        uid = seed_user("+94770000203", "officer", "KAL-BUL")
        base = {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"}
        base.update(claims)
        token = mint_token(TEST_SECRET, base)
        r = _dashboard(c, {"Authorization": f"Bearer {token}"})
        assert r.status_code == 401, r.text
        assert r.json() == {"status": "error", "data": None,
                            "error": {"code": "UNAUTHORIZED", "message": "Authentication required"}}


def test_wrong_issuer_and_overlong_lifetime_rejected(make_client):
    with make_client() as c:
        uid = seed_user("+94770000204", "officer", "KAL-BUL")
        bad_iss = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL", "iss": "evil"})
        assert _dashboard(c, {"Authorization": f"Bearer {bad_iss}"}).status_code == 401
        long_lived = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"},
                                exp_offset_s=30 * 24 * 3600)
        assert _dashboard(c, {"Authorization": f"Bearer {long_lived}"}).status_code == 401


def test_hs512_and_none_algorithms_rejected(make_client):
    with make_client() as c:
        uid = seed_user("+94770000205", "officer", "KAL-BUL")
        now = datetime.now(tz=timezone.utc)
        payload = {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL", "iss": "team-nova-api",
                   "iat": now, "exp": now + timedelta(hours=1)}
        hs512 = pyjwt.encode(payload, TEST_SECRET, algorithm="HS512")
        none_tok = pyjwt.encode(payload, None, algorithm="none")
        for tok in (hs512, none_tok, "x" * 5000, "Bearer", ""):
            assert _dashboard(c, {"Authorization": f"Bearer {tok}"}).status_code == 401


def test_auth_failures_are_uniform(make_client):
    with make_client() as c:
        uid = seed_user("+94770000206", "officer", "KAL-BUL")
        expired = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"}, exp_offset_s=-3600)
        forged = mint_token("another_secret_value_aaaaaaaaaaaaa1", {"sub": str(uid), "role": "officer", "ds_id": "KAL-BUL"})
        ghost = mint_token(TEST_SECRET, {"sub": "999", "role": "officer", "ds_id": "KAL-BUL"})
        mismatch = mint_token(TEST_SECRET, {"sub": str(uid), "role": "officer", "ds_id": "KAL-AGA"})
        bodies = [
            _dashboard(c, {"Authorization": f"Bearer {t}"}).json()
            for t in (expired, forged, ghost, mismatch)
        ]
        bodies.append(_dashboard(c, {}).json())
        assert all(b == bodies[0] for b in bodies)


@pytest.mark.parametrize("secret", ["short", "change_me_to_random_secret_xxxxxxxxxx", "a" * 40])
def test_weak_jwt_secret_rejected_at_startup(monkeypatch, tmp_path, secret):
    import importlib
    import backend.config as cfg

    monkeypatch.setenv("JWT_SECRET", secret)
    with pytest.raises(RuntimeError):
        importlib.reload(cfg)
    monkeypatch.setenv("JWT_SECRET", TEST_SECRET)
    importlib.reload(cfg)


# ---------------------------------------------------------------------------
# Officer provisioning and demo isolation
# ---------------------------------------------------------------------------

def test_public_code_creates_demo_officer_only(make_client):
    with make_client(DEMO_MODE="1") as c:
        r = c.post("/api/auth/officer-claim", json=CLAIM)
        assert r.status_code == 201
        assert r.json()["data"]["account_type"] == "demo"
        from backend.db import get_connection

        conn = get_connection()
        row = conn.execute("SELECT is_demo, provenance FROM users WHERE phone = ?", (CLAIM["phone"],)).fetchone()
        conn.close()
        assert row["is_demo"] == 1 and row["provenance"] == "demo_claim"


def test_public_code_locked_outside_demo_mode(make_client):
    with make_client(DEMO_MODE="0") as c:
        r = c.post("/api/auth/officer-claim", json=CLAIM)
        assert r.status_code == 503
        assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_demo_mode_defaults_to_off(make_client, monkeypatch):
    monkeypatch.delenv("DEMO_MODE", raising=False)
    import importlib
    import backend.config as cfg

    importlib.reload(cfg)
    assert cfg.settings.demo_mode is False


def test_demo_officer_loses_access_after_switch_to_production(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="1")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        token = c.post("/api/auth/officer-claim", json=CLAIM).json()["data"]["token"]
        assert _dashboard(c, {"Authorization": f"Bearer {token}"}).status_code == 200

    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0")  # same DB, production mode
    import backend.main as main_mod2

    with TestClient(main_mod2.app) as c:
        assert _dashboard(c, {"Authorization": f"Bearer {token}"}).status_code == 401
        r = c.post("/api/auth/login", json={"phone": CLAIM["phone"], "password": CLAIM["password"]})
        assert r.status_code == 401
        assert r.json()["error"]["message"] == "Invalid credentials"


def test_legacy_accounts_are_demo_after_migration(tmp_path, monkeypatch):
    """Accounts created before migration 003 must not become production identities."""
    db = tmp_path / "test.db"
    conn = sqlite3.connect(db)
    conn.executescript(
        """CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL UNIQUE,
           role TEXT NOT NULL CHECK(role IN ('farmer','officer')), ds_id TEXT NOT NULL, pw_hash TEXT NOT NULL,
           created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
           INSERT INTO users (phone, role, ds_id, pw_hash) VALUES ('+94771234567','officer','KAL-BUL','x');"""
    )
    conn.commit()
    conn.close()
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        from backend.db import get_connection

        conn = get_connection()
        row = conn.execute("SELECT id, is_demo, provenance FROM users").fetchone()
        conn.close()
        assert row["is_demo"] == 1 and row["provenance"] == "legacy_unverified"
        assert _dashboard(c, bearer(row["id"], "officer", "KAL-BUL")).status_code == 401


def test_invites_disabled_by_default(make_client):
    with make_client(DEMO_MODE="0") as c:
        from backend.db import get_connection
        from backend.invites import issue_invite

        conn = get_connection()
        code = issue_invite(conn, "KAL-BUL")["code"]
        conn.close()
        r = c.post("/api/auth/officer-claim", json={**CLAIM, "claim_code": code})
        assert r.status_code == 503


def test_invite_single_use_ds_bound_production_officer(make_client):
    with make_client(DEMO_MODE="0", OFFICER_INVITES_ENABLED="1") as c:
        from backend.db import get_connection
        from backend.invites import issue_invite

        conn = get_connection()
        invite = issue_invite(conn, "NUE-KOT")
        stored = conn.execute("SELECT code_hash FROM officer_invites").fetchone()[0]
        conn.close()
        assert invite["code"] not in stored  # only the hash is stored

        r = c.post("/api/auth/officer-claim", json={**CLAIM, "claim_code": invite["code"]})
        assert r.status_code == 201, r.text
        data = r.json()["data"]
        assert data["ds_id"] == "NUE-KOT" and data["account_type"] == "production"
        assert _dashboard(c, {"Authorization": f"Bearer {data['token']}"}).status_code == 200

        reuse = c.post("/api/auth/officer-claim",
                       json={"phone": "+94770000102", "password": "OfficerPass#2026", "claim_code": invite["code"]})
        assert reuse.status_code == 400
        assert reuse.json()["error"]["message"] == "Invalid or expired officer claim code"


def test_expired_and_unknown_invites_rejected_uniformly(make_client):
    with make_client(DEMO_MODE="0", OFFICER_INVITES_ENABLED="1") as c:
        from backend.db import get_connection
        from backend.invites import issue_invite

        conn = get_connection()
        code = issue_invite(conn, "KAL-AGA")["code"]
        with conn:
            conn.execute("UPDATE officer_invites SET expires_at = '2000-01-01T00:00:00Z'")
        conn.close()
        expired = c.post("/api/auth/officer-claim", json={**CLAIM, "claim_code": code})
        unknown = c.post("/api/auth/officer-claim",
                         json={**CLAIM, "claim_code": "NOVA-INV-" + "A" * 43})
        assert expired.status_code == unknown.status_code == 400
        assert expired.json() == unknown.json()


def test_demo_claim_does_not_block_production_claim_for_same_ds(make_client):
    with make_client(DEMO_MODE="1", OFFICER_INVITES_ENABLED="1") as c:
        assert c.post("/api/auth/officer-claim", json=CLAIM).status_code == 201
        from backend.db import get_connection
        from backend.invites import issue_invite

        conn = get_connection()
        code = issue_invite(conn, "KAL-BUL")["code"]
        conn.close()
        r = c.post("/api/auth/officer-claim",
                   json={"phone": "+94770000109", "password": "OfficerPass#2026", "claim_code": code})
        assert r.status_code == 201
        assert r.json()["data"]["account_type"] == "production"


def test_ds_already_claimed_stays_403(make_client):
    with make_client(DEMO_MODE="1") as c:
        assert c.post("/api/auth/officer-claim", json=CLAIM).status_code == 201
        r = c.post("/api/auth/officer-claim", json={**CLAIM, "phone": "+94770000110"})
        assert r.status_code == 403
        assert r.json()["error"]["code"] == "DS_ALREADY_CLAIMED"


def test_concurrent_invite_consumption_only_one_wins(make_client):
    from concurrent.futures import ThreadPoolExecutor

    with make_client(DEMO_MODE="0", OFFICER_INVITES_ENABLED="1") as c:
        from backend.db import get_connection
        from backend.invites import issue_invite

        conn = get_connection()
        code = issue_invite(conn, "ANU-MED")["code"]
        conn.close()

        def claim(i):
            return c.post("/api/auth/officer-claim",
                          json={"phone": f"+9477000020{i}", "password": "OfficerPass#2026", "claim_code": code}).status_code

        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(claim, range(4)))
        assert codes.count(201) == 1
        assert all(s in (400, 403) for s in codes if s != 201)


# ---------------------------------------------------------------------------
# Throttling
# ---------------------------------------------------------------------------

def test_login_failures_throttled_per_phone(make_client):
    with make_client() as c:
        seed_user("+94770000301", "farmer", "KAL-BUL", password="FarmerPass#2026")
        statuses = [
            c.post("/api/auth/login", json={"phone": "+94770000301", "password": f"wrong{i}xx"}).status_code
            for i in range(10)
        ]
        assert statuses[:8] == [401] * 8
        assert statuses[8:] == [429, 429]
        # Correct password is also blocked while throttled (no oracle).
        r = c.post("/api/auth/login", json={"phone": "+94770000301", "password": "FarmerPass#2026"})
        assert r.status_code == 429
        assert r.json()["error"]["code"] == "RATE_LIMITED"


def test_claim_throttled_per_ip(make_client):
    with make_client() as c:
        statuses = [
            c.post("/api/auth/officer-claim", json={**CLAIM, "claim_code": "AGRI-XXX-YYY-2026"}).status_code
            for _ in range(12)
        ]
        assert statuses[:10] == [400] * 10
        assert statuses[10:] == [429, 429]


def test_successful_login_and_token_roundtrip(make_client):
    with make_client() as c:
        seed_user("+94770000302", "farmer", "KAL-AGA", password="FarmerPass#2026")
        r = c.post("/api/auth/login", json={"phone": "+94770000302", "password": "FarmerPass#2026"})
        assert r.status_code == 200
        claims = pyjwt.decode(r.json()["data"]["token"], TEST_SECRET, algorithms=["HS256"], issuer="team-nova-api")
        assert {"exp", "iat", "iss", "sub", "role", "ds_id"} <= set(claims)
