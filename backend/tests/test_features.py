"""Tests for damage-report, officer dashboard, and todo-complete (Impact Counter)."""
import importlib
import sys

import pytest
from fastapi.testclient import TestClient

_TEST_JWT_SECRET = "test_features_secret_key_32bytes_"

from backend.tests._helpers import BACKEND_MODULES as _MODULES_TO_RELOAD


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "features_test.db"))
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
# Helpers
# ---------------------------------------------------------------------------

def _seed_user(tmp_path, phone: str, role: str, ds_id: str) -> int:
    import backend.config as cfg
    from backend.db import get_connection, init_schema
    cfg.settings.db_path = str(tmp_path / "features_test.db")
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


def _issue_task(tmp_path, user_id: int, ds_id: str, action: str, acres: float) -> int:
    """Create a plot and a server-issued task for it, exactly as the API does.

    DEV-008 made impact credit depend on a task the backend issued, so a test can
    no longer invent an action and an acreage in the request body: it must set up
    the same server-side state that GET /api/todos/{plot_id} creates.
    """
    import backend.config as cfg
    from backend.db import get_connection, init_schema
    cfg.settings.db_path = str(tmp_path / "features_test.db")
    conn = get_connection()
    init_schema(conn)
    with conn:
        plot_id = conn.execute(
            "INSERT INTO plots (user_id, name, crop_id, acres, ds_id) VALUES (?, ?, 'paddy', ?, ?)",
            (user_id, f"plot_{action}", acres, ds_id),
        ).lastrowid
        task_id = conn.execute(
            "INSERT INTO issued_tasks (user_id, plot_id, ds_id, action, ruleset_version) "
            "VALUES (?, ?, ?, ?, 'test')",
            (user_id, plot_id, ds_id, action),
        ).lastrowid
    conn.close()
    return task_id


def _token_for(user_id: int, role: str, ds_id: str) -> str:
    from datetime import datetime, timezone, timedelta
    import jwt as pyjwt
    return pyjwt.encode(
        {
            "sub": str(user_id),
            "role": role,
            "ds_id": ds_id,
            "iss": "team-nova-api",
            "iat": datetime.now(tz=timezone.utc) - timedelta(hours=2),
            "exp": datetime.now(tz=timezone.utc) + timedelta(hours=1),
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )


# ---------------------------------------------------------------------------
# POST /api/damage-report
# ---------------------------------------------------------------------------

def test_damage_report_success(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771400001", "farmer", "KAL-BUL")
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/damage-report",
        json={"description": "Rice paddies flooded"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "ok"
    data = body["data"]
    assert data["ds_id"] == "KAL-BUL"
    assert data["description"] == "Rice paddies flooded"
    assert "report_id" in data
    assert "reported_at" in data


def test_damage_report_requires_auth(client):
    resp = client.post("/api/damage-report", json={"description": "test"})
    assert resp.status_code == 401


def test_damage_report_requires_farmer_role(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771400002", "officer", "KAL-BUL")
    token = _token_for(uid, "officer", "KAL-BUL")
    resp = client.post(
        "/api/damage-report",
        json={"description": "test"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "FORBIDDEN_ROLE"


def test_damage_report_blank_description_rejected(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771400003", "farmer", "KAL-BUL")
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/damage-report",
        json={"description": "   "},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422


def test_damage_report_ds_id_from_token_not_body(tmp_path, client):
    """Even if ds_id were in the body, it must come from the token."""
    uid = _seed_user(tmp_path, "+94771400004", "farmer", "KAL-BUL")
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/damage-report",
        # Sending an extra ds_id in body — must be ignored, token ds_id used
        json={"description": "test", "ds_id": "KAL-AGA"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert resp.json()["data"]["ds_id"] == "KAL-BUL"  # from token, not body


# ---------------------------------------------------------------------------
# GET /api/officer/dashboard
# ---------------------------------------------------------------------------

def test_dashboard_success(tmp_path, client):
    uid_officer = _seed_user(tmp_path, "+94771500001", "officer", "KAL-BUL")
    token = _token_for(uid_officer, "officer", "KAL-BUL")
    resp = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    data = body["data"]
    assert data["ds_id"] == "KAL-BUL"
    assert isinstance(data["damage_reports"], list)
    assert isinstance(data["completed_tasks"], list)
    assert "total_impact" in data
    impact = data["total_impact"]
    assert "water_saved_l" in impact
    assert "note" in impact


def test_dashboard_requires_officer_role(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771500002", "farmer", "KAL-BUL")
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 403


def test_dashboard_scoped_to_officer_ds_id(tmp_path, client):
    """Reports from a different division must not appear in this officer's dashboard."""
    uid_bul = _seed_user(tmp_path, "+94771500003", "officer", "KAL-BUL")
    uid_farmer_aga = _seed_user(tmp_path, "+94771500010", "farmer", "KAL-AGA")

    # Insert a report in KAL-AGA
    import backend.config as cfg
    from backend.db import get_connection
    cfg.settings.db_path = str(tmp_path / "features_test.db")
    conn = get_connection()
    conn.execute(
        "INSERT INTO damage_reports (user_id, ds_id, description) VALUES (?, 'KAL-AGA', 'drought')",
        (uid_farmer_aga,),
    )
    conn.commit()
    conn.close()

    token_bul = _token_for(uid_bul, "officer", "KAL-BUL")
    resp = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token_bul}"})
    assert resp.status_code == 200
    # KAL-BUL dashboard must not contain KAL-AGA's report
    assert len(resp.json()["data"]["damage_reports"]) == 0


# ---------------------------------------------------------------------------
# POST /api/todo-complete  (Impact Counter)
# ---------------------------------------------------------------------------

def test_todo_complete_success(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771600001", "farmer", "KAL-BUL")
    task_id = _issue_task(tmp_path, uid, "KAL-BUL", "skip_irrigation", 2.0)
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/todo-complete",
        json={"task_id": task_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    data = body["data"]
    assert data["action"] == "skip_irrigation"
    # Credited acreage comes from the plot record, not from the request.
    assert data["acres"] == 2.0
    assert data["acres_source"] == "plot_record"
    assert data["already_completed"] is False

    impact = data["impact"]
    # 2 acres × 4000 L = 8000 L
    assert impact["water_saved_l"] == 8000.0
    # 2 acres × 15 kg = 30 kg
    assert impact["fertilizer_saved_kg"] == 30.0
    # 2 acres × 4500 = 9000
    assert impact["cost_saved_lkr"] == 9000.0
    # 2 acres × 2.5 kWh = 5.0
    assert impact["energy_saved_kwh"] == 5.0
    # 2 acres × 46.2 = 92.4
    assert impact["emissions_avoided_kg_co2e"] == 92.4
    assert "note" in impact


def test_todo_complete_idempotent(tmp_path, client):
    """A retry with the same Idempotency-Key must not count the impact twice."""
    uid = _seed_user(tmp_path, "+94771600002", "farmer", "KAL-BUL")
    task_id = _issue_task(tmp_path, uid, "KAL-BUL", "skip_irrigation", 1.0)
    token = _token_for(uid, "farmer", "KAL-BUL")
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": "retry-key-0001"}

    r1 = client.post("/api/todo-complete", json={"task_id": task_id}, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["data"]["already_completed"] is False

    r2 = client.post("/api/todo-complete", json={"task_id": task_id}, headers=headers)
    assert r2.status_code == 200
    data2 = r2.json()["data"]
    assert data2["already_completed"] is True
    assert data2["task_id"] == task_id
    assert data2["acres"] == 1.0


def test_todo_complete_repeat_without_key_is_not_credited_twice(tmp_path, client):
    """DEV-008 P0-A: repeating a completion cannot increase any total.

    The old contract treated every call as a new legitimate occurrence, which is
    exactly what let a probe credit 1,998 acres on a one-acre plot. No repeat
    window is approved, so a second completion of the same issued task is
    reported as already completed and writes no second credited row.
    """
    uid = _seed_user(tmp_path, "+94771600012", "farmer", "KAL-BUL")
    task_id = _issue_task(tmp_path, uid, "KAL-BUL", "defer_fertilizer", 1.0)
    token = _token_for(uid, "farmer", "KAL-BUL")
    headers = {"Authorization": f"Bearer {token}"}

    r1 = client.post("/api/todo-complete", json={"task_id": task_id}, headers=headers)
    r2 = client.post("/api/todo-complete", json={"task_id": task_id}, headers=headers)
    assert r1.status_code == r2.status_code == 200
    assert r1.json()["data"]["already_completed"] is False
    assert r2.json()["data"]["already_completed"] is True
    assert r2.json()["data"]["todo_log_id"] == r1.json()["data"]["todo_log_id"]
    assert r2.json()["data"]["repeat_policy"] == "one_credit_per_plot_action_per_utc_day"


def test_todo_complete_rejects_client_supplied_acreage(tmp_path, client):
    """Sending the retired action/acres body is an explicit error, not ignored."""
    uid = _seed_user(tmp_path, "+94771600003", "farmer", "KAL-BUL")
    task_id = _issue_task(tmp_path, uid, "KAL-BUL", "skip_irrigation", 1.0)
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/todo-complete",
        json={"task_id": task_id, "action": "weeding", "acres": 999.0},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422
    assert "acres" in resp.json()["error"]["message"]


def test_todo_complete_requires_farmer_role(tmp_path, client):
    uid = _seed_user(tmp_path, "+94771600004", "officer", "KAL-BUL")
    token = _token_for(uid, "officer", "KAL-BUL")
    resp = client.post(
        "/api/todo-complete",
        json={"task_id": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


def test_impact_counter_fractional_acres(tmp_path, client):
    """Impact scales linearly with the plot's own acreage (CLAUDE.md Rule 4)."""
    uid = _seed_user(tmp_path, "+94771600005", "farmer", "KAL-BUL")
    task_id = _issue_task(tmp_path, uid, "KAL-BUL", "skip_irrigation", 0.5)
    token = _token_for(uid, "farmer", "KAL-BUL")
    resp = client.post(
        "/api/todo-complete",
        json={"task_id": task_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    impact = resp.json()["data"]["impact"]
    assert impact["water_saved_l"] == 2000.0
    assert impact["emissions_avoided_kg_co2e"] == 23.1


def test_dashboard_total_impact_aggregates_across_farmers(tmp_path, client):
    """Dashboard total impact must sum todos from ALL farmers in the DS division."""
    uid_officer = _seed_user(tmp_path, "+94771700001", "officer", "KAL-BUL")
    uid_f1 = _seed_user(tmp_path, "+94771700010", "farmer", "KAL-BUL")
    uid_f2 = _seed_user(tmp_path, "+94771700011", "farmer", "KAL-BUL")

    task1 = _issue_task(tmp_path, uid_f1, "KAL-BUL", "skip_irrigation", 1.0)
    task2 = _issue_task(tmp_path, uid_f2, "KAL-BUL", "defer_fertilizer", 2.0)
    t1 = _token_for(uid_f1, "farmer", "KAL-BUL")
    t2 = _token_for(uid_f2, "farmer", "KAL-BUL")

    client.post("/api/todo-complete", json={"task_id": task1},
                headers={"Authorization": f"Bearer {t1}"})
    client.post("/api/todo-complete", json={"task_id": task2},
                headers={"Authorization": f"Bearer {t2}"})

    token_officer = _token_for(uid_officer, "officer", "KAL-BUL")
    resp = client.get("/api/officer/dashboard", headers={"Authorization": f"Bearer {token_officer}"})
    assert resp.status_code == 200
    impact = resp.json()["data"]["total_impact"]
    # 3 acres total × 4000 L = 12000 L
    assert impact["water_saved_l"] == 12000.0
