"""DEV-007 Stage B/C: farmer registration, multi-plot, Smart To-Do and Impact.

Covers ownership enforcement, cross-farmer isolation, acreage validation, crop
validation, duplicate protection, impact aggregation and the deterministic task
rule set. All weather and AI access uses local stubs; no live calls are made.
"""

import threading

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user
from backend.tests.test_weather import forecast_payload

DRY = {"rain": 0.0, "prob": 5}
WET = {"rain": 40.0, "prob": 95}


@pytest.fixture
def app(tmp_path, monkeypatch):
    """App with a seeded farmer, a second farmer, and controllable weather."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    weather = {"value": forecast_payload(**DRY)}

    def fake_get(url, params):
        if isinstance(weather["value"], Exception):
            raise weather["value"]
        return weather["value"]

    monkeypatch.setattr(ws, "_http_get", fake_get)
    monkeypatch.setattr(adapter, "rain_guard_thresholds",
                        lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0})

    with TestClient(main_mod.app) as c:
        f1 = seed_user("+94700004001", "farmer", "KAL-BUL")
        f2 = seed_user("+94700004002", "farmer", "KAL-AGA")
        officer = seed_user("+94770004001", "officer", "KAL-BUL")
        yield {
            "c": c,
            "f1": bearer(f1, "farmer", "KAL-BUL"),
            "f2": bearer(f2, "farmer", "KAL-AGA"),
            "officer": bearer(officer, "officer", "KAL-BUL"),
            "weather": weather,
        }


def _make_plot(c, auth, name="North field", crop="paddy", acres=2.0):
    return c.post("/api/plots", headers=auth,
                  json={"name": name, "crop_id": crop, "acres": acres})


def _issued_task_ids(app, auth, plot_id):
    """Drive the real issuing path: wet weather trips the Rain Guard, which
    issues the two approved tasks and returns their server-assigned ids."""
    app["weather"]["value"] = forecast_payload(**WET)
    r = app["c"].get(f"/api/todos/{plot_id}", headers=auth)
    assert r.status_code == 200, r.text
    return [t["task_id"] for t in r.json()["data"]["tasks"]]


# ---------------------------------------------------------------------------
# Stage B: farmer registration
# ---------------------------------------------------------------------------

def test_farmer_register_creates_demo_identity_and_token(app):
    c = app["c"]
    r = c.post("/api/auth/farmer-register", json={
        "phone": "+94700009001", "password": "NovaFarmer#2026",
        "ds_id": "KAL-BUL", "name": "Test Farmer",
    })
    assert r.status_code == 201, r.text
    d = r.json()["data"]
    assert d["role"] == "farmer"
    assert d["ds_id"] == "KAL-BUL"
    # Unverified self-registration must never produce a production identity.
    assert d["account_type"] == "demo"
    assert d["verification_status"] == "unverified"
    assert d["token"]
    # The issued token must actually work.
    me = c.get("/api/plots", headers={"Authorization": "Bearer " + d["token"]})
    assert me.status_code == 200


def test_farmer_register_rejects_duplicate_phone(app):
    c = app["c"]
    body = {"phone": "+94700009002", "password": "NovaFarmer#2026", "ds_id": "KAL-BUL"}
    assert c.post("/api/auth/farmer-register", json=body).status_code == 201
    r = c.post("/api/auth/farmer-register", json=body)
    assert r.status_code == 409
    assert "already registered" in r.json()["error"]["message"]


@pytest.mark.parametrize("ds_id", ["ZZZ-ZZZ", "KAL-XXX", "", "kal-bul; DROP TABLE users"])
def test_farmer_register_rejects_out_of_scope_ds(app, ds_id):
    r = app["c"].post("/api/auth/farmer-register", json={
        "phone": "+94700009003", "password": "NovaFarmer#2026", "ds_id": ds_id})
    assert r.status_code == 422


def test_farmer_register_normalises_ds_case(app):
    r = app["c"].post("/api/auth/farmer-register", json={
        "phone": "+94700009004", "password": "NovaFarmer#2026", "ds_id": "kal-bul"})
    assert r.status_code == 201
    assert r.json()["data"]["ds_id"] == "KAL-BUL"


def test_farmer_register_locked_when_demo_mode_off(tmp_path, monkeypatch):
    """With DEMO_MODE=0 there is no verified path yet, so registration is refused."""
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        r = c.post("/api/auth/farmer-register", json={
            "phone": "+94700009005", "password": "NovaFarmer#2026", "ds_id": "KAL-BUL"})
        assert r.status_code == 503
        assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_registered_farmer_can_login(app):
    c = app["c"]
    c.post("/api/auth/farmer-register", json={
        "phone": "+94700009006", "password": "NovaFarmer#2026", "ds_id": "NUE-NUE"})
    r = c.post("/api/auth/login", json={
        "phone": "+94700009006", "password": "NovaFarmer#2026"})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["ds_id"] == "NUE-NUE"


# ---------------------------------------------------------------------------
# Stage B: multi-plot
# ---------------------------------------------------------------------------

def test_create_and_list_multiple_plots(app):
    c, f1 = app["c"], app["f1"]
    assert _make_plot(c, f1, "North field", "paddy", 2.0).status_code == 201
    assert _make_plot(c, f1, "South field", "chilli", 1.25).status_code == 201

    r = c.get("/api/plots", headers=f1)
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["plot_count"] == 2
    assert d["total_acres"] == 3.25
    assert [p["name"] for p in d["plots"]] == ["North field", "South field"]
    assert all(p["ds_id"] == "KAL-BUL" for p in d["plots"])


def test_plot_ds_id_comes_from_token_not_body(app):
    """A client-supplied ds_id must be ignored (CLAUDE.md Rule 3)."""
    c, f1 = app["c"], app["f1"]
    r = c.post("/api/plots", headers=f1, json={
        "name": "Spoofed", "crop_id": "paddy", "acres": 1.0, "ds_id": "NUE-NUE"})
    assert r.status_code == 201
    assert r.json()["data"]["ds_id"] == "KAL-BUL"


def test_plots_are_isolated_between_farmers(app):
    c = app["c"]
    _make_plot(c, app["f1"], "F1 plot")
    _make_plot(c, app["f2"], "F2 plot")

    d1 = c.get("/api/plots", headers=app["f1"]).json()["data"]
    d2 = c.get("/api/plots", headers=app["f2"]).json()["data"]
    assert [p["name"] for p in d1["plots"]] == ["F1 plot"]
    assert [p["name"] for p in d2["plots"]] == ["F2 plot"]


def test_duplicate_plot_name_rejected(app):
    c, f1 = app["c"], app["f1"]
    assert _make_plot(c, f1, "Same name").status_code == 201
    r = _make_plot(c, f1, "Same name")
    assert r.status_code == 409
    assert "already exists" in r.json()["error"]["message"]


def test_same_plot_name_allowed_for_different_farmers(app):
    c = app["c"]
    assert _make_plot(c, app["f1"], "Home plot").status_code == 201
    assert _make_plot(c, app["f2"], "Home plot").status_code == 201


@pytest.mark.parametrize("acres", [0, -1, -0.001, 1001, 1e9])
def test_plot_rejects_non_positive_or_oversize_acres(app, acres):
    assert _make_plot(app["c"], app["f1"], "Bad acres", acres=acres).status_code == 422


@pytest.mark.parametrize("acres", ["nan", "inf", "-inf"])
def test_plot_rejects_non_finite_acres(app, acres):
    """NaN and infinity must be rejected, not stored as an impossible plot size."""
    r = app["c"].post("/api/plots", headers=app["f1"],
                      json={"name": "Weird", "crop_id": "paddy", "acres": acres})
    assert r.status_code == 422


@pytest.mark.parametrize("crop", ["mango", "MANGO", "not_a_crop", "paddy; DROP TABLE plots", ""])
def test_plot_rejects_unsupported_crop(app, crop):
    assert _make_plot(app["c"], app["f1"], "Bad crop", crop=crop).status_code == 422


@pytest.mark.parametrize("name", [
    "පහළ කුඹුර",
    "ගෙදර වත්ත (අංක 2)",
    "ශ්\u200dරී ක්\u200dෂේත්\u200dරය",  # conjuncts that need a zero-width joiner
    "வயல் ஒன்று",
    "மேல் தோட்டம் - 2/A, வடக்கு.",
    "ක" + "ා" * 59,  # exactly 60 characters
])
def test_plot_accepts_sinhala_and_tamil_names(app, name):
    r = _make_plot(app["c"], app["f1"], name)
    assert r.status_code == 201, r.text
    assert r.json()["data"]["name"] == name


@pytest.mark.parametrize("name", [
    "Field <script>",
    "Field; DROP",
    "Field\nTwo",
    "Field\tTwo",
    "Field\u200bTwo",  # zero-width space
    "Field\u202eTwo",  # right-to-left override
    "Field\u200dTwo",  # joiner without a virama
    "Field\ufe0f",  # invisible variation selector
    "\u0dcfක",  # vowel sign with no base letter
    "ක \u0dcf",  # vowel sign after a space
    "ක" * 61,
])
def test_plot_rejects_unsafe_names(app, name):
    assert _make_plot(app["c"], app["f1"], name).status_code == 422


def test_plot_name_is_nfc_normalised_before_duplicate_check(app):
    c, f1 = app["c"], app["f1"]
    composed = "ක\u0dda"
    decomposed = "ක\u0dd9\u0dca"
    assert _make_plot(c, f1, composed).status_code == 201
    assert _make_plot(c, f1, decomposed).status_code == 409


def test_plot_requires_farmer_role(app):
    c = app["c"]
    assert _make_plot(c, app["officer"], "Officer plot").status_code == 403
    assert c.get("/api/plots", headers=app["officer"]).status_code == 403
    assert c.get("/api/plots").status_code == 401


def test_plot_db_trigger_blocks_invalid_acres_directly(app):
    """Defence in depth: the DB rejects bad acreage even if the API is bypassed."""
    import sqlite3

    from backend.db import get_connection
    conn = get_connection()
    try:
        with pytest.raises(sqlite3.IntegrityError):
            with conn:
                conn.execute(
                    "INSERT INTO plots (user_id, name, crop_id, acres, ds_id) "
                    "VALUES (1, 'direct', 'paddy', 0, 'KAL-BUL')"
                )
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Stage C: Smart To-Do
# ---------------------------------------------------------------------------

def test_todos_generate_approved_tasks_when_guard_active(app):
    c, f1 = app["c"], app["f1"]
    app["weather"]["value"] = forecast_payload(**WET)
    plot_id = _make_plot(c, f1, "Wet plot", "paddy", 2.0).json()["data"]["plot_id"]

    r = c.get(f"/api/todos/{plot_id}", headers=f1, params={"lang": "en"})
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["rain_guard"]["active"] is True
    assert d["status"] == "tasks_available"
    assert {t["action"] for t in d["tasks"]} == {"skip_irrigation", "defer_fertilizer"}
    # Every task must carry its provenance, never appear as a bare instruction.
    for t in d["tasks"]:
        assert t["trigger"] == "rain_guard_active"
        assert t["basis"] == "model_estimate"
        assert "impact_factors.json" in t["source"]
        assert t["acres"] == 2.0
    assert d["ruleset_version"] == "rain_guard_deferral_v1"
    assert d["potential_impact_if_completed"]["water_saved_l"] == 8000.0


def test_todos_empty_when_guard_inactive(app):
    """Dry weather means no approved preventive action: no filler tasks."""
    c, f1 = app["c"], app["f1"]
    plot_id = _make_plot(c, f1, "Dry plot").json()["data"]["plot_id"]
    d = c.get(f"/api/todos/{plot_id}", headers=f1).json()["data"]
    assert d["rain_guard"]["active"] is False
    assert d["tasks"] == []
    assert d["status"] == "no_preventive_action_indicated"
    assert d["potential_impact_if_completed"] is None


def test_todos_empty_and_honest_when_weather_unavailable(app):
    c, f1 = app["c"], app["f1"]
    plot_id = _make_plot(c, f1, "No weather").json()["data"]["plot_id"]
    app["weather"]["value"] = RuntimeError("provider down")

    d = c.get(f"/api/todos/{plot_id}", headers=f1).json()["data"]
    assert d["tasks"] == []
    assert d["status"] == "weather_unavailable_no_task_generated"
    assert d["rain_guard"]["weather_source"] == "unavailable"
    assert d["rain_guard"]["active"] is False


def test_todos_reject_other_farmers_plot(app):
    """A plot id owned by another farmer must be reported as not found."""
    c = app["c"]
    plot_id = _make_plot(c, app["f1"], "F1 private").json()["data"]["plot_id"]
    r = c.get(f"/api/todos/{plot_id}", headers=app["f2"])
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND"


def test_todos_unknown_plot_is_404(app):
    r = app["c"].get("/api/todos/99999", headers=app["f1"])
    assert r.status_code == 404


def test_todos_localised(app):
    c, f1 = app["c"], app["f1"]
    app["weather"]["value"] = forecast_payload(**WET)
    plot_id = _make_plot(c, f1, "Si plot").json()["data"]["plot_id"]
    d = c.get(f"/api/todos/{plot_id}", headers=f1, params={"lang": "si"}).json()["data"]
    assert d["tasks"][0]["title"].startswith("ජල")
    d_ta = c.get(f"/api/todos/{plot_id}", headers=f1, params={"lang": "ta"}).json()["data"]
    assert d_ta["tasks"][0]["title"] != d["tasks"][0]["title"]


# ---------------------------------------------------------------------------
# Stage C: todo-complete with plots, and impact aggregation
# ---------------------------------------------------------------------------

def test_todo_complete_credits_issued_task_from_plot_record(app):
    c, f1 = app["c"], app["f1"]
    plot_id = _make_plot(c, f1, "Credit plot", "paddy", 1.5).json()["data"]["plot_id"]
    task_id = _issued_task_ids(app, f1, plot_id)[0]
    r = c.post("/api/todo-complete", headers=f1, json={"task_id": task_id})
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["plot_id"] == plot_id
    assert d["acres"] == 1.5
    assert d["acres_source"] == "plot_record"
    assert d["impact"]["water_saved_l"] == 6000.0
    assert d["impact"]["emissions_avoided_kg_co2e"] == 69.3  # 1.5 * 46.2


def test_todo_complete_rejects_other_farmers_task(app):
    c = app["c"]
    plot_id = _make_plot(c, app["f1"], "F1 only").json()["data"]["plot_id"]
    task_id = _issued_task_ids(app, app["f1"], plot_id)[0]
    r = c.post("/api/todo-complete", headers=app["f2"], json={"task_id": task_id})
    # Reported as missing, not forbidden, so task ids cannot be probed.
    assert r.status_code == 404


def test_todo_complete_requires_a_server_issued_task(app):
    """DEV-008 P0-A: the legacy free-text body is refused outright."""
    r = app["c"].post("/api/todo-complete", headers=app["f1"],
                      json={"action": "clear_drainage", "acres": 1.0})
    assert r.status_code == 422, r.text
    assert "task_id" in r.json()["error"]["message"]


def test_todo_complete_rejects_unissued_task_id(app):
    r = app["c"].post("/api/todo-complete", headers=app["f1"], json={"task_id": 987654})
    assert r.status_code == 404


def test_impact_me_aggregates_only_own_completions(app):
    c, f1, f2 = app["c"], app["f1"], app["f2"]
    p1 = _make_plot(c, f1, "A", "paddy", 1.0).json()["data"]["plot_id"]
    p2 = _make_plot(c, f1, "B", "paddy", 2.0).json()["data"]["plot_id"]
    p3 = _make_plot(c, f2, "Other", "paddy", 50.0).json()["data"]["plot_id"]
    for auth, plot_id in ((f1, p1), (f1, p2), (f2, p3)):
        c.post("/api/todo-complete", headers=auth,
               json={"task_id": _issued_task_ids(app, auth, plot_id)[0]})

    d = c.get("/api/impact/me", headers=f1).json()["data"]
    assert d["completed_task_count"] == 2
    assert d["total_acres_protected"] == 3.0
    assert d["server_issued_task_count"] == 2
    assert d["legacy_task_count"] == 0
    assert d["total_impact"]["water_saved_l"] == 12000.0
    assert d["total_impact"]["cost_saved_lkr"] == 13500.0
    # Rule 4 coefficient must be exactly 46.2 per acre.
    assert d["total_impact"]["emissions_avoided_kg_co2e"] == round(3.0 * 46.2, 2)
    assert d["total_impact"]["basis"] == "model_estimate"


def test_impact_me_is_empty_for_new_farmer(app):
    d = app["c"].get("/api/impact/me", headers=app["f2"]).json()["data"]
    assert d["completed_task_count"] == 0
    assert d["total_acres_protected"] == 0.0
    assert d["total_impact"]["water_saved_l"] == 0.0


def test_impact_me_idempotent_completion_counted_once(app):
    """A retried completion must not inflate the impact total."""
    c, f1 = app["c"], app["f1"]
    plot_id = _make_plot(c, f1, "Retry plot", "paddy", 4.0).json()["data"]["plot_id"]
    task_id = _issued_task_ids(app, f1, plot_id)[0]
    headers = {**f1, "Idempotency-Key": "dev007-impact-key-1"}
    for _ in range(3):
        r = c.post("/api/todo-complete", headers=headers, json={"task_id": task_id})
        assert r.status_code == 200

    d = c.get("/api/impact/me", headers=f1).json()["data"]
    assert d["completed_task_count"] == 1
    assert d["total_acres_protected"] == 4.0


def test_impact_me_excludes_negative_legacy_acres(app):
    """Historical negative acreage is preserved but excluded from totals."""
    from backend.db import get_connection

    c, f1 = app["c"], app["f1"]
    plot_id = _make_plot(c, f1, "Legacy plot", "paddy", 2.0).json()["data"]["plot_id"]
    c.post("/api/todo-complete", headers=f1,
           json={"task_id": _issued_task_ids(app, f1, plot_id)[0]})
    log_id = int(
        c.get("/api/impact/me", headers=f1).json()["data"]["recent_completions"][0]["todo_log_id"]
    )
    conn = get_connection()
    try:
        row = conn.execute("SELECT user_id FROM todo_log WHERE id = ?", (log_id,)).fetchone()
        # Bypass the API and the trigger the way a legacy row would already exist.
        conn.execute("DROP TRIGGER IF EXISTS trg_todo_log_acres_insert")
        with conn:
            conn.execute(
                "INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (?,?,?,?)",
                (row["user_id"], "KAL-BUL", "legacy_bad", -5.0),
            )
    finally:
        conn.close()

    d = c.get("/api/impact/me", headers=f1).json()["data"]
    assert d["excluded_invalid_tasks"] == 1
    assert d["total_acres_protected"] == 2.0


def test_impact_requires_farmer_role(app):
    assert app["c"].get("/api/impact/me", headers=app["officer"]).status_code == 403
    assert app["c"].get("/api/impact/me").status_code == 401


def test_concurrent_plot_creation_is_safe(app):
    """Concurrent identical creates must yield exactly one plot, not a duplicate."""
    c, f1 = app["c"], app["f1"]
    results: list[int] = []
    lock = threading.Lock()

    def create():
        r = _make_plot(c, f1, "Race plot", "paddy", 1.0)
        with lock:
            results.append(r.status_code)

    threads = [threading.Thread(target=create) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=20)

    assert sorted(results).count(201) == 1, f"expected one success, got {results}"
    names = [p["name"] for p in c.get("/api/plots", headers=f1).json()["data"]["plots"]]
    assert names.count("Race plot") == 1
