"""DEV-008: independent reproduction of every QA-007 P0/P1 exploit, and proof it is closed.

Each test here was written from the QA-007 review's own description of the attack,
not from the fix, so it fails against the DEV-007 code and passes against DEV-008.
Nothing contacts a live provider: weather, AI and Twilio are all local stubs, every
database is a per-test temporary file, and SMS stays in dry run unless a test
explicitly opens both real-send gates.
"""

import os
import pathlib
import threading
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import (
    bearer,
    make_sms_eligible,
    reload_backend,
    seed_user,
)
from backend.tests.test_weather import COLOMBO, forecast_payload

PNG = bytes.fromhex("89504e470d0a1a0a") + b"\x00" * 64
JPEG = b"\xff\xd8\xff" + b"\x00" * 64

DRY = {"rain": 0.0, "prob": 5}
WET = {"rain": 40.0, "prob": 95}
GUARD_THRESHOLDS = {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0}


@pytest.fixture
def app(tmp_path, monkeypatch):
    """Farmer app with controllable weather and a stubbed Rain Guard."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    weather = {"value": forecast_payload(**DRY)}
    monkeypatch.setattr(ws, "_http_get", lambda *_a, **_k: weather["value"])
    monkeypatch.setattr(adapter, "rain_guard_thresholds", lambda: GUARD_THRESHOLDS)

    with TestClient(main_mod.app) as client:
        farmer = seed_user("+94770008001", "farmer", "KAL-BUL")
        other = seed_user("+94770008002", "farmer", "KAL-AGA")
        yield {
            "c": client,
            "f1": bearer(farmer, "farmer", "KAL-BUL"),
            "f2": bearer(other, "farmer", "KAL-AGA"),
            "weather": weather,
            "adapter": adapter,
            "monkeypatch": monkeypatch,
        }


def _plot(app, auth, name, acres):
    r = app["c"].post("/api/plots", headers=auth,
                      json={"name": name, "crop_id": "paddy", "acres": acres})
    assert r.status_code == 201, r.text
    return r.json()["data"]["plot_id"]


def _tasks(app, auth, plot_id):
    app["weather"]["value"] = forecast_payload(**WET)
    r = app["c"].get(f"/api/todos/{plot_id}", headers=auth)
    assert r.status_code == 200, r.text
    return r.json()["data"]["tasks"]


# ===========================================================================
# A. P0 -- Environmental impact integrity
# ===========================================================================

def test_qa007_impact_exploit_is_closed(app):
    """The original exploit, verbatim.

    QA-007: "Two arbitrary invented actions at 999 acres each on a 1-acre plot
    returned 200; Impact credited 1,998 acres and 92,307.6 kg CO2e."
    """
    c, f1 = app["c"], app["f1"]
    _plot(app, f1, "One acre", 1.0)

    for action in ("sacrificed_a_goat", "renamed_the_field"):
        r = c.post("/api/todo-complete", headers=f1,
                   json={"action": action, "acres": 999.0})
        assert r.status_code == 422, r.text

    impact = c.get("/api/impact/me", headers=f1).json()["data"]
    assert impact["completed_task_count"] == 0
    assert impact["total_acres_protected"] == 0.0
    assert impact["total_impact"]["emissions_avoided_kg_co2e"] == 0.0


def test_credited_acreage_ignores_a_matching_but_inflated_body(app):
    """Even with a legitimate task id, a client acreage is refused, not used."""
    c, f1 = app["c"], app["f1"]
    plot_id = _plot(app, f1, "Small", 1.0)
    task_id = _tasks(app, f1, plot_id)[0]["task_id"]

    r = c.post("/api/todo-complete", headers=f1,
               json={"task_id": task_id, "acres": 999.0})
    assert r.status_code == 422

    ok_r = c.post("/api/todo-complete", headers=f1, json={"task_id": task_id})
    assert ok_r.json()["data"]["acres"] == 1.0


def test_total_credit_per_plot_is_bounded_by_the_approved_rule_set(app):
    """A one-acre plot can never be worth more than its approved actions."""
    c, f1 = app["c"], app["f1"]
    plot_id = _plot(app, f1, "Bounded", 1.0)
    tasks = _tasks(app, f1, plot_id)
    assert len(tasks) == 2  # the two approved Rain Guard deferrals

    # Complete each task five times, and re-issue between rounds.
    for _ in range(5):
        for task in _tasks(app, f1, plot_id):
            c.post("/api/todo-complete", headers=f1, json={"task_id": task["task_id"]})

    impact = c.get("/api/impact/me", headers=f1).json()["data"]
    assert impact["completed_task_count"] == 2
    assert impact["total_acres_protected"] == 2.0
    assert impact["total_impact"]["emissions_avoided_kg_co2e"] == round(2 * 46.2, 2)


def test_reissuing_does_not_mint_new_creditable_tasks(app):
    """Polling the To-Do list cannot manufacture extra credit."""
    from backend.db import get_connection

    f1 = app["f1"]
    plot_id = _plot(app, f1, "Polled", 2.0)
    first = {t["task_id"] for t in _tasks(app, f1, plot_id)}
    for _ in range(4):
        assert {t["task_id"] for t in _tasks(app, f1, plot_id)} == first

    conn = get_connection()
    try:
        count = conn.execute("SELECT COUNT(*) FROM issued_tasks").fetchone()[0]
    finally:
        conn.close()
    assert count == 2


def test_forged_and_cross_farmer_task_ids_are_not_found(app):
    c, f1, f2 = app["c"], app["f1"], app["f2"]
    plot_id = _plot(app, f1, "Private", 1.0)
    task_id = _tasks(app, f1, plot_id)[0]["task_id"]

    assert c.post("/api/todo-complete", headers=f1,
                  json={"task_id": task_id + 10_000}).status_code == 404
    # Another farmer's real task is reported identically: ids cannot be probed.
    assert c.post("/api/todo-complete", headers=f2,
                  json={"task_id": task_id}).status_code == 404


def test_concurrent_completion_credits_exactly_once(app):
    """Eight simultaneous submissions of one task must produce one credited row."""
    from backend.db import get_connection

    c, f1 = app["c"], app["f1"]
    plot_id = _plot(app, f1, "Race", 3.0)
    task_id = _tasks(app, f1, plot_id)[0]["task_id"]

    codes: list[int] = []
    lock = threading.Lock()

    def submit():
        r = c.post("/api/todo-complete", headers=f1, json={"task_id": task_id})
        with lock:
            codes.append(r.status_code)

    threads = [threading.Thread(target=submit) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert codes == [200] * 8
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT COUNT(*) FROM todo_log WHERE issued_task_id = ?", (task_id,)
        ).fetchone()[0]
    finally:
        conn.close()
    assert rows == 1
    assert c.get("/api/impact/me", headers=f1).json()["data"]["total_acres_protected"] == 3.0


def test_idempotency_key_cannot_be_rebound_to_another_task(app):
    """QA-007: "a reused key with different payload silently returns the first row"."""
    c, f1 = app["c"], app["f1"]
    plot_id = _plot(app, f1, "Keyed", 1.0)
    tasks = _tasks(app, f1, plot_id)
    headers = {**f1, "Idempotency-Key": "dev008-rebind-key"}

    first = c.post("/api/todo-complete", headers=headers,
                   json={"task_id": tasks[0]["task_id"]})
    assert first.status_code == 200

    second = c.post("/api/todo-complete", headers=headers,
                    json={"task_id": tasks[1]["task_id"]})
    assert second.status_code == 409
    # The second task must remain uncredited, not silently aliased to the first.
    assert c.get("/api/impact/me", headers=f1).json()["data"]["completed_task_count"] == 1


def test_completed_task_is_reported_as_completed_in_the_todo_list(app):
    c, f1 = app["c"], app["f1"]
    plot_id = _plot(app, f1, "Statused", 1.0)
    task_id = _tasks(app, f1, plot_id)[0]["task_id"]
    c.post("/api/todo-complete", headers=f1, json={"task_id": task_id})

    data = app["c"].get(f"/api/todos/{plot_id}", headers=f1).json()["data"]
    done = [t for t in data["tasks"] if t["task_id"] == task_id][0]
    assert done["completed"] is True and done["status"] == "completed"
    assert data["open_task_count"] == 1


# ===========================================================================
# B. P0 -- AI output and Rain Guard safety
# ===========================================================================

def _diagnosis(**over):
    base = {
        "disease_id": "leaf_blight", "name": "Leaf blight", "confidence": 0.8,
        "spray_now": True, "rain_warning": "", "treatment_steps": ["Apply X"],
        "is_fallback": False,
    }
    base.update(over)
    return base


def _post_leaf(app, lang="en"):
    return app["c"].post("/api/plant-doctor", headers=app["f1"],
                         data={"crop": "paddy", "lang": lang},
                         files={"image": ("leaf.png", PNG, "image/png")})


def test_string_false_is_not_coerced_into_a_spray_clearance(app):
    """QA-007: 'malformed AI spray_now string "false" produced spray_now true'."""
    app["weather"]["value"] = forecast_payload(**DRY)  # guard inactive
    app["monkeypatch"].setattr(app["adapter"], "diagnose",
                               lambda *a: _diagnosis(spray_now="false"))
    r = _post_leaf(app)
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), -0.5, 1.5, "0.8", None, True])
def test_invalid_confidence_is_rejected_not_zeroed(app, bad):
    app["weather"]["value"] = forecast_payload(**DRY)
    app["monkeypatch"].setattr(app["adapter"], "diagnose",
                               lambda *a: _diagnosis(confidence=bad))
    assert _post_leaf(app).status_code == 503


@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_unsafe_weather_suppresses_contradictory_spray_text(app, lang):
    """QA-007: 'Unsafe rain forced spray_now false but retained "Spray now
    despite the rain" as a treatment step.'

    The AI step list is replaced wholesale, so the same advice in Sinhala or
    Tamil, or naming a chemical instead of the word "spray", cannot survive.
    """
    app["weather"]["value"] = forecast_payload(**WET)  # guard active
    unsafe_steps = [
        "Spray now despite the rain",
        "වැසි තිබියදීත් දැන්ම ඉසින්න",
        "மழை இருந்தாலும் இப்போதே தெளிக்கவும்",
    ]
    app["monkeypatch"].setattr(
        app["adapter"], "diagnose",
        lambda *a: _diagnosis(spray_now=True, treatment_steps=unsafe_steps),
    )
    r = _post_leaf(app, lang)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["spray_now"] is False
    assert d["ai_spray_now"] is True
    assert d["rain_guard"]["active"] is True
    assert d["ai_treatment_steps_suppressed"] is True
    assert d["treatment_steps_source"] == "deterministic_rain_guard_hold"
    assert d["treatment_hold_reason"] == "rain_guard_active_ai_steps_suppressed"
    assert d["treatment_steps"]
    for unsafe in unsafe_steps:
        assert unsafe not in d["treatment_steps"]


def test_unknown_weather_also_suppresses_ai_steps(app):
    """No forecast means no evidence, so AI instructions are not forwarded."""
    import backend.weather_service as ws

    app["monkeypatch"].setattr(
        ws, "_http_get", lambda *_a, **_k: (_ for _ in ()).throw(ws.WeatherProviderError("down"))
    )
    app["monkeypatch"].setattr(app["adapter"], "diagnose",
                               lambda *a: _diagnosis(treatment_steps=["Spray immediately"]))
    r = _post_leaf(app)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["spray_now"] is False
    assert d["treatment_hold_reason"] == "weather_unavailable_ai_steps_suppressed"
    assert "Spray immediately" not in d["treatment_steps"]


def test_cleared_spraying_forwards_the_ai_steps(app):
    """The suppression must not be unconditional: safe weather keeps AI advice."""
    app["weather"]["value"] = forecast_payload(**DRY)
    app["monkeypatch"].setattr(app["adapter"], "diagnose",
                               lambda *a: _diagnosis(treatment_steps=["Apply approved fungicide"]))
    d = _post_leaf(app).json()["data"]
    assert d["spray_now"] is True
    assert d["treatment_steps"] == ["Apply approved fungicide"]
    assert d["ai_treatment_steps_suppressed"] is False


def test_safe_weather_keeps_non_spray_advice_when_the_ai_declines(app):
    """Suppression follows the Rain Guard, not the spray decision.

    With the guard inactive, an AI that declines to spray is not contradicting
    anything, so useful non-spray advice must still reach the farmer.
    """
    app["weather"]["value"] = forecast_payload(**DRY)
    app["monkeypatch"].setattr(app["adapter"], "diagnose", lambda *a: _diagnosis(
        spray_now=False, treatment_steps=["Remove infected leaves", "Improve drainage"],
    ))
    d = _post_leaf(app).json()["data"]
    assert d["spray_now"] is False
    assert d["rain_guard"]["active"] is False
    assert d["treatment_steps"] == ["Remove infected leaves", "Improve drainage"]
    assert d["ai_treatment_steps_suppressed"] is False
    assert d["treatment_hold_reason"] is None


@pytest.mark.parametrize("missing", ["spray_now", "confidence", "disease_id", "is_fallback"])
def test_missing_required_ai_field_fails_closed(app, missing):
    app["weather"]["value"] = forecast_payload(**DRY)
    payload = _diagnosis()
    payload.pop(missing)
    app["monkeypatch"].setattr(app["adapter"], "diagnose", lambda *a: payload)
    assert _post_leaf(app).status_code == 503


def test_non_finite_cost_is_dropped_from_the_crop_plan(app):
    app["monkeypatch"].setattr(app["adapter"], "plan_from_soil", lambda *a: {
        "soil_type": "loam",
        "top_crops": [
            {"crop_id": "paddy", "suitability_pct": 80, "est_cost_rs": 1000.0, "reason": "ok"},
            {"crop_id": "chilli", "suitability_pct": float("inf"), "est_cost_rs": 5.0,
             "reason": "bad"},
        ],
        "cost_plan": {"seed_rs": 500.0, "fertilizer_rs": float("nan")},
        "is_fallback": False,
    })
    r = app["c"].post("/api/crop-plan", headers=app["f1"],
                      data={"budget_rs": "100000", "acres": "1"},
                      files={"image": ("s.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert [o["crop_id"] for o in d["top_crops"]] == ["paddy"]
    assert d["cost_plan"] == {"seed_rs": 500.0}
    assert d["cost_plan_complete"] is False


def test_string_is_fallback_does_not_report_a_live_result(app):
    app["monkeypatch"].setattr(app["adapter"], "plan_from_soil", lambda *a: {
        "soil_type": "loam", "top_crops": [], "cost_plan": {}, "is_fallback": "false",
    })
    r = app["c"].post("/api/crop-plan", headers=app["f1"],
                      data={"budget_rs": "100000", "acres": "1"},
                      files={"image": ("s.jpg", JPEG, "image/jpeg")})
    assert r.json()["data"]["is_fallback"] is False


# ===========================================================================
# C. P1 -- Cached weather serving safety
# ===========================================================================

def _stale_series(hours_old: int, safe_hours: int = 4):
    """A forecast whose first hours are safe but already in the past.

    Reproduces the QA-007 fixture: cached at 13:00 with safe hours 13-15, served
    at 16:00 when the real current hour has an 80% rain probability.
    """
    anchor = datetime.now(tz=COLOMBO).replace(minute=0, second=0, microsecond=0)
    start = anchor - timedelta(hours=hours_old)
    payload = forecast_payload(hours=96, start=start.replace(tzinfo=None))
    total = len(payload["hourly"]["time"])
    payload["hourly"]["precipitation"] = (
        [0.0] * safe_hours + [3.0] * (total - safe_hours)
    )
    payload["hourly"]["precipitation_probability"] = (
        [5] * safe_hours + [80] * (total - safe_hours)
    )
    return payload


def test_stale_cache_cannot_clear_spraying_from_past_hours(tmp_path, monkeypatch):
    """QA-007 P1-C, reproduced end to end over HTTP."""
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    monkeypatch.setattr(ws, "_http_get", lambda *_a, **_k: _stale_series(hours_old=3))

    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008100", "officer", "KAL-BUL")
        r = c.get("/api/weather/KAL-BUL", headers=bearer(officer, "officer", "KAL-BUL"),
                  params={"history": "false"})
        assert r.status_code == 200, r.text
        d = r.json()["data"]
        # The safe run is three hours behind us: it must not clear spraying now.
        assert d["spray_window_48h"]["is_safe_now"] is False
        # And the series actually served starts at the present hour.
        anchor = datetime.now(tz=COLOMBO).replace(minute=0, second=0, microsecond=0)
        assert datetime.fromisoformat(d["hourly_72h"][0]["time"]) == anchor


def test_reanchor_drops_expired_hours_and_days_without_mutating_the_cache():
    """Trimming must not corrupt the shared cached payload."""
    import backend.weather_service as ws

    raw = _stale_series(hours_old=5)
    parsed = ws.parse_forecast(raw, now=datetime.now(tz=COLOMBO) - timedelta(hours=5))
    before_hours = len(parsed["hourly_72h"])
    before_days = [d["date"] for d in parsed["daily"]]

    served = ws.reanchor_forecast(parsed)
    anchor = ws.current_local_hour()
    assert len(parsed["hourly_72h"]) == before_hours  # original untouched
    assert [d["date"] for d in parsed["daily"]] == before_days
    assert all(datetime.fromisoformat(h["time"]) >= anchor for h in served["hourly_72h"])
    assert all(d["date"] >= anchor.date().isoformat() for d in served["daily"])


def test_short_remaining_coverage_is_discarded_not_evaluated():
    """Fewer than 48 future hours cannot establish a 48-hour window."""
    import backend.weather_service as ws

    anchor = ws.current_local_hour()
    forecast = {
        "current": {},
        "hourly_72h": [
            {"time": (anchor + timedelta(hours=i)).isoformat(), "rain_mm": 0.0,
             "rain_prob_pct": 5, "wind_kmh": 4.0}
            for i in range(20)
        ],
        "daily": [],
    }
    served = ws.reanchor_forecast(forecast)
    assert served["hourly_72h"] == []
    assert served["coverage_hours"] == 0
    assert ws.spray_window_48h(served["hourly_72h"], anchor)["is_safe_now"] is False


def test_reanchor_preserves_the_colombo_half_hour_offset():
    """The +05:30 offset must survive trimming (the DEV-006 truncation bug)."""
    import backend.weather_service as ws

    anchor = ws.current_local_hour()
    assert anchor.utcoffset() == timedelta(hours=5, minutes=30)
    forecast = {
        "current": {},
        "hourly_72h": [
            {"time": (anchor + timedelta(hours=i)).isoformat(), "rain_mm": 0.0,
             "rain_prob_pct": 5, "wind_kmh": 4.0}
            for i in range(60)
        ],
        "daily": [],
    }
    served = ws.reanchor_forecast(forecast)
    assert served["coverage_hours"] == 60
    assert served["hourly_72h"][0]["time"] == anchor.isoformat()
    window = ws.spray_window_48h(served["hourly_72h"], anchor)
    # Alignment holds regardless of the time of day this test runs.
    assert window["series_aligned_to_current_hour"] is True
    # The series is dry and calm throughout, so safe-now follows the daylight
    # rule alone (06:00-18:00 with at least three hours remaining in the day).
    daylight_run_available = (
        ws.SPRAY_DAY_START_H <= anchor.hour < ws.SPRAY_DAY_END_H - ws.SPRAY_MIN_RUN + 1
    )
    assert window["is_safe_now"] is daylight_run_available


def test_misaligned_series_reports_itself_as_unaligned():
    import backend.weather_service as ws

    anchor = ws.current_local_hour()
    future = [
        {"time": (anchor + timedelta(hours=i + 2)).isoformat(), "rain_mm": 0.0,
         "rain_prob_pct": 5, "wind_kmh": 4.0}
        for i in range(48)
    ]
    window = ws.spray_window_48h(future, anchor)
    assert window["series_aligned_to_current_hour"] is False
    assert window["is_safe_now"] is False


# ===========================================================================
# D. P1 -- Farmer identity
# ===========================================================================

@pytest.mark.parametrize("variant", [
    "0771234567", "+94771234567", "94771234567", "0094771234567",
    "077 123 4567", "077-123-4567", "771234567",
])
def test_every_rendering_of_one_mobile_is_the_same_identity(tmp_path, monkeypatch, variant):
    """QA-007: 'Local, international and bare country-code variants created
    separate accounts.'"""
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        first = c.post("/api/auth/farmer-register", json={
            "phone": "+94771234567", "password": "NovaFarmer#2026", "ds_id": "KAL-BUL",
        })
        assert first.status_code == 201, first.text
        again = c.post("/api/auth/farmer-register", json={
            "phone": variant, "password": "NovaFarmer#2026", "ds_id": "KAL-BUL",
        })
        assert again.status_code == 409, f"{variant} created a second account"
        # And the same number in any rendering logs into the one account.
        login = c.post("/api/auth/login", json={
            "phone": variant, "password": "NovaFarmer#2026",
        })
        assert login.status_code == 200, login.text


@pytest.mark.parametrize("bad", [
    "0112345678",     # Colombo fixed line
    "+12025550123",   # foreign
    "077123456",      # too short
    "07712345678",    # too long
    "0871234567",     # not the 07 cellular block
    "abcdefghij",
    "",
])
def test_invalid_mobile_numbers_are_rejected(tmp_path, monkeypatch, bad):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        r = c.post("/api/auth/farmer-register", json={
            "phone": bad, "password": "NovaFarmer#2026", "ds_id": "KAL-BUL",
        })
        assert r.status_code == 422, f"{bad!r} was accepted"


def test_login_with_an_invalid_number_is_indistinguishable_from_unknown(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        r = c.post("/api/auth/login", json={"phone": "0112345678", "password": "x" * 12})
        assert r.status_code == 401
        assert r.json()["error"]["code"] == "UNAUTHORIZED"


def test_migration_canonicalises_existing_numbers_conflict_aware(tmp_path, monkeypatch):
    """Legacy rows are rewritten only when safe; nothing is merged or deleted."""
    reload_backend(monkeypatch, tmp_path)
    import backend.config as cfg
    from backend.db import get_connection, init_schema

    cfg.settings.db_path = str(tmp_path / "legacy.db")
    conn = get_connection()
    try:
        init_schema(conn)
        # Simulate pre-DEV-008 rows, then replay migration 014 over them.
        with conn:
            conn.execute("DELETE FROM schema_migrations WHERE name = '014_canonical_phones'")
            conn.executemany(
                "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'farmer', 'KAL-BUL', 'x')",
                [("0771111111",), ("+94772222222",), ("0112345678",), ("94773333333",)],
            )
        init_schema(conn)
        stored = {r[0] for r in conn.execute("SELECT phone FROM users")}
    finally:
        conn.close()

    assert "+94771111111" in stored      # local rewritten
    assert "+94772222222" in stored      # already canonical
    assert "+94773333333" in stored      # bare country code rewritten
    assert "0112345678" in stored        # not a mobile: preserved for review
    assert len(stored) == 4              # nothing merged away


def test_canonicalisation_never_merges_two_accounts(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.config as cfg
    from backend.db import get_connection, init_schema

    cfg.settings.db_path = str(tmp_path / "conflict.db")
    conn = get_connection()
    try:
        init_schema(conn)
        with conn:
            conn.execute("DELETE FROM schema_migrations WHERE name = '014_canonical_phones'")
            conn.executemany(
                "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'farmer', 'KAL-BUL', 'x')",
                [("+94774444444",), ("0774444444",)],
            )
        init_schema(conn)
        rows = sorted(r[0] for r in conn.execute("SELECT phone FROM users"))
    finally:
        conn.close()
    # Both rows survive; the colliding one keeps its original rendering.
    assert rows == ["+94774444444", "0774444444"]


# ===========================================================================
# E. P1 -- Real SMS recipient safety
# ===========================================================================

MSG = {"message": "Heavy rain expected. Protect your crop.", "lang": "en"}


class _RecordingClient:
    """Fake Twilio client: records every attempted recipient, sends nothing."""

    def __init__(self) -> None:
        self.attempts: list[str] = []
        self.messages = self

    def create(self, to, from_, body):  # noqa: D401 - provider signature
        self.attempts.append(to)


def _officer_app(tmp_path, monkeypatch, **env):
    reload_backend(monkeypatch, tmp_path, **env)
    import backend.main as main_mod
    import backend.sms as sms

    recorder = _RecordingClient()
    monkeypatch.setattr(sms, "_twilio_client_factory", lambda: recorder)
    return main_mod, recorder


def test_clearing_dry_run_alone_does_not_authorise_real_sms(tmp_path, monkeypatch):
    """QA007-C05: SMS_DRY_RUN=0 is not sufficient on its own."""
    main_mod, recorder = _officer_app(
        tmp_path, monkeypatch, SMS_DRY_RUN="0", DEMO_MODE="0",
        TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
        TWILIO_FROM_NUMBER="+10000000000",
    )
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008200", "officer", "KAL-BUL", is_demo=0)
        seed_user("+94771112221", "farmer", "KAL-BUL", is_demo=0)
        make_sms_eligible("+94771112221")
        r = c.post("/api/alerts/send", json=MSG,
                   headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 200, r.text
        assert r.json()["data"]["dry_run"] is True
        assert recorder.attempts == []


def test_unverified_production_farmer_is_never_sent_a_real_message(tmp_path, monkeypatch):
    """QA-007: 'a fake production user with a placeholder number was selected'."""
    main_mod, recorder = _officer_app(
        tmp_path, monkeypatch, SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", DEMO_MODE="0",
        TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
        TWILIO_FROM_NUMBER="+10000000000",
    )
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008201", "officer", "KAL-BUL", is_demo=0)
        seed_user("+94771112222", "farmer", "KAL-BUL", is_demo=0)  # no consent/verification
        r = c.post("/api/alerts/send", json=MSG,
                   headers=bearer(officer, "officer", "KAL-BUL"))
        d = r.json()["data"]
        assert r.status_code == 200, r.text
        assert recorder.attempts == []
        assert d["recipient_count"] == 0
        assert d["real_eligible_count"] == 0
        assert d["real_ineligible_reasons"]["phone_ownership_unverified"] == 1


def test_synthetic_placeholder_is_blocked_even_when_verified(tmp_path, monkeypatch):
    """A placeholder number is never proven unassigned, whatever the flags say."""
    main_mod, recorder = _officer_app(
        tmp_path, monkeypatch, SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", DEMO_MODE="0",
        TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
        TWILIO_FROM_NUMBER="+10000000000",
    )
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008202", "officer", "KAL-BUL", is_demo=0)
        seed_user("+94700000001", "farmer", "KAL-BUL", is_demo=0)  # M4 placeholder
        make_sms_eligible("+94700000001")
        r = c.post("/api/alerts/send", json=MSG,
                   headers=bearer(officer, "officer", "KAL-BUL"))
        d = r.json()["data"]
        assert recorder.attempts == []
        assert d["real_ineligible_reasons"]["synthetic_placeholder_number"] == 1


def test_eligible_recipient_is_sent_and_others_are_excluded(tmp_path, monkeypatch):
    """The gate must not be a blanket block: a fully eligible recipient is sent."""
    main_mod, recorder = _officer_app(
        tmp_path, monkeypatch, SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", DEMO_MODE="0",
        TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
        TWILIO_FROM_NUMBER="+10000000000",
    )
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008203", "officer", "KAL-BUL", is_demo=0)
        seed_user("+94771112223", "farmer", "KAL-BUL", is_demo=0)
        seed_user("+94771112224", "farmer", "KAL-AGA", is_demo=0)   # other DS
        seed_user("+94771112225", "farmer", "KAL-BUL", is_demo=1)   # demo identity
        make_sms_eligible("+94771112223", "+94771112224", "+94771112225")
        r = c.post("/api/alerts/send", json=MSG,
                   headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 200, r.text
        assert recorder.attempts == ["+94771112223"]
        assert r.json()["data"]["dry_run"] is False


def test_dry_run_still_reports_the_whole_ds_audience(tmp_path, monkeypatch):
    """Demo and manual testing keep their existing visibility."""
    main_mod, recorder = _officer_app(tmp_path, monkeypatch)
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770008204", "officer", "KAL-BUL")
        seed_user("+94700000001", "farmer", "KAL-BUL")
        seed_user("+94700000016", "farmer", "KAL-BUL")
        r = c.post("/api/alerts/send", json=MSG,
                   headers=bearer(officer, "officer", "KAL-BUL"))
        d = r.json()["data"]
        assert d["dry_run"] is True
        assert d["recipient_count"] == 2
        assert d["real_eligible_count"] == 0  # honest: none could receive a real SMS
        assert recorder.attempts == []


# ===========================================================================
# F. P1 -- Demo seeding integrity
# ===========================================================================

def _write_roster(data_dir, farmers):
    import json

    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "sample_farmers.json").write_text(
        json.dumps({"demo_data": True, "farmers": farmers}), encoding="utf-8"
    )


def test_seeding_never_attaches_a_plot_to_a_production_account(tmp_path, monkeypatch):
    """QA-007: 'Demo seed attached a plot to a pre-existing production account'."""
    reload_backend(monkeypatch, tmp_path)
    import backend.manage as manage
    from backend.db import get_connection

    _write_roster(tmp_path / "data", [{
        "farmer_id": 2, "phone": "+94700000002", "ds_id": "KAL-AGA",
        "plots": [{"plot_id": "f002_p1", "crop": "paddy", "acres": 1.0}],
    }])
    production = seed_user("+94700000002", "farmer", "KAL-BUL", is_demo=0)

    assert manage.main(["seed-demo"]) == 0

    conn = get_connection()
    try:
        row = conn.execute("SELECT ds_id, is_demo FROM users WHERE id = ?", (production,)).fetchone()
        plots = conn.execute("SELECT COUNT(*) FROM plots WHERE user_id = ?", (production,)).fetchone()[0]
    finally:
        conn.close()
    assert plots == 0, "a demo plot was attached to a production account"
    assert row["ds_id"] == "KAL-BUL" and row["is_demo"] == 0  # untouched


def test_seeding_does_not_reassign_a_conflicting_ds(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.manage as manage
    from backend.db import get_connection

    _write_roster(tmp_path / "data", [{
        "farmer_id": 2, "phone": "+94700000002", "ds_id": "KAL-AGA", "plots": [],
    }])
    existing = seed_user("+94700000002", "farmer", "KAL-BUL", is_demo=1)

    assert manage.main(["seed-demo"]) == 0
    conn = get_connection()
    try:
        ds_id = conn.execute("SELECT ds_id FROM users WHERE id = ?", (existing,)).fetchone()[0]
    finally:
        conn.close()
    assert ds_id == "KAL-BUL", "the seed reassigned an existing account's DS division"


def test_seeding_from_the_dataset_is_idempotent(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.manage as manage
    from backend.db import get_connection

    _write_roster(tmp_path / "data", [
        {"farmer_id": 1, "phone": "0770000011", "ds_id": "KAL-BUL",
         "plots": [{"plot_id": "f001_p1", "crop": "paddy", "acres": 2.5},
                   {"plot_id": "f001_p2", "crop": "chilli", "acres": 0.5}]},
        {"farmer_id": 2, "phone": "+94770000012", "ds_id": "ANU-THA",
         "plots": [{"plot_id": "f002_p1", "crop": "unobtanium", "acres": 1.0},
                   {"plot_id": "f002_p2", "crop": "carrot", "acres": -3.0}]},
    ])
    assert manage.main(["seed-demo"]) == 0
    assert manage.main(["seed-demo"]) == 0  # repeat run

    conn = get_connection()
    try:
        users = conn.execute("SELECT phone, is_demo FROM users ORDER BY phone").fetchall()
        plots = conn.execute("SELECT COUNT(*) FROM plots").fetchone()[0]
    finally:
        conn.close()
    # Phones are stored canonically whatever rendering the dataset used.
    assert [u["phone"] for u in users] == ["+94770000011", "+94770000012"]
    assert all(u["is_demo"] == 1 for u in users)
    # The unsupported crop and the negative acreage are skipped, not repaired.
    assert plots == 2


def test_seeding_refuses_outside_demo_mode(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0")
    import backend.manage as manage

    assert manage.main(["seed-demo"]) == 2


# ===========================================================================
# G. Hygiene-audit coverage: shared helpers and retained code
# ===========================================================================

@pytest.mark.parametrize("raw,expected", [
    ("0771234567", "+94771234567"),
    ("771234567", "+94771234567"),
    ("+94771234567", "+94771234567"),
    ("94771234567", "+94771234567"),
    ("0094771234567", "+94771234567"),
    ("(077) 123-4567", "+94771234567"),
    ("070 000 0000", "+94700000000"),
    ("0781234567", "+94781234567"),   # carrier-agnostic: any 07x block
])
def test_phone_normalisation_is_canonical(raw, expected):
    from backend import phone

    assert phone.normalize(raw) == expected
    assert phone.is_canonical(expected)
    assert phone.national(expected).startswith("0")


def test_placeholder_detection_covers_the_published_demo_range():
    from backend import phone

    for n in range(1, 25):
        assert phone.is_synthetic_placeholder(f"+947000000{n:02d}")
    # An ordinary subscriber number is not a placeholder.
    assert not phone.is_synthetic_placeholder("+94771234567")
    assert not phone.is_synthetic_placeholder("+94700123456")
    # The whole reserved block is blocked, including ids M4 has not issued yet.
    assert phone.is_synthetic_placeholder("+94700000099")


def test_rain_guard_fails_closed_for_spraying_but_not_for_task_generation():
    """The two verdicts must stay asymmetric, and for the stated reasons."""
    from backend.rain_guard import RainGuard

    unknown = RainGuard(None, None, "unavailable", GUARD_THRESHOLDS, "backend_constant")
    assert unknown.weather_known is False
    assert unknown.active_or_unknown is True        # no spray clearance
    assert unknown.active_with_evidence is False    # and no invented task

    wet = RainGuard(95, 40.0, "live", GUARD_THRESHOLDS, "nova_ai")
    assert wet.active_with_evidence is True and wet.active_or_unknown is True

    dry = RainGuard(5, 0.0, "live", GUARD_THRESHOLDS, "nova_ai")
    assert dry.active_with_evidence is False and dry.active_or_unknown is False


# ===========================================================================
# H. DEV-008 checkpoint gate: invariants not covered by the sections above
# ===========================================================================

@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_no_user_visible_field_can_authorise_spraying_against_the_guard(app, lang):
    """Checkpoint invariant: EVERY user-visible advisory field is covered.

    The earlier tests covered spray_now and treatment_steps. rain_warning is also
    read by the farmer for exactly this decision, and was being forwarded verbatim
    from the AI while the guard was active.
    """
    app["weather"]["value"] = forecast_payload(**WET)  # guard active
    app["monkeypatch"].setattr(app["adapter"], "diagnose", lambda *a: _diagnosis(
        spray_now=True,
        rain_warning="No rain expected. Safe to spray now.",
        treatment_steps=["Spray immediately"],
    ))
    r = _post_leaf(app, lang)
    assert r.status_code == 200, r.text
    d = r.json()["data"]

    assert d["spray_now"] is False
    assert d["rain_guard"]["active"] is True
    assert d["rain_warning_source"] == "deterministic_rain_guard_hold"
    assert d["treatment_steps_source"] == "deterministic_rain_guard_hold"

    # No free-text AI string survives in ANY user-visible advisory field.
    advisory_text = " ".join(
        [d["rain_warning"], d["advisory"], *d["treatment_steps"]]
    ).lower()
    for leaked in ("safe to spray", "no rain expected", "spray immediately"):
        assert leaked not in advisory_text, f"{leaked!r} reached the farmer"


def test_ai_rain_warning_is_forwarded_when_the_guard_is_inactive(app):
    """The replacement must not be unconditional: safe weather keeps AI wording."""
    app["weather"]["value"] = forecast_payload(**DRY)
    app["monkeypatch"].setattr(app["adapter"], "diagnose", lambda *a: _diagnosis(
        rain_warning="Light breeze; spray in the morning."))
    d = _post_leaf(app).json()["data"]
    assert d["rain_guard"]["active"] is False
    assert d["rain_warning"] == "Light breeze; spray in the morning."
    assert d["rain_warning_source"] == "nova_ai"


@pytest.mark.parametrize("bad_warning", [123, {"text": "x"}, ["x"], True])
def test_non_string_rain_warning_fails_closed(app, bad_warning):
    app["weather"]["value"] = forecast_payload(**DRY)
    app["monkeypatch"].setattr(app["adapter"], "diagnose",
                               lambda *a: _diagnosis(rain_warning=bad_warning))
    assert _post_leaf(app).status_code == 503


def test_legacy_phone_collision_cannot_authenticate_ambiguously(tmp_path, monkeypatch):
    """Checkpoint invariant: a collision must not grant cross-account access.

    Migration 014 deliberately leaves a colliding legacy row unrewritten. Login
    normalises before lookup, so it can only ever reach the canonical row: the
    legacy row's password must never authenticate, in either rendering.
    """
    reload_backend(monkeypatch, tmp_path)
    import backend.config as cfg
    import backend.main as main_mod
    from backend.db import get_connection, init_schema
    from backend.security import hash_password

    cfg.settings.db_path = str(tmp_path / "test.db")
    conn = get_connection()
    try:
        init_schema(conn)
        with conn:
            conn.execute("DELETE FROM schema_migrations WHERE name = '014_canonical_phones'")
            conn.execute(
                "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'farmer', 'KAL-BUL', ?)",
                ("+94775550001", hash_password("CanonicalPass#2026")),
            )
            conn.execute(
                "INSERT INTO users (phone, role, ds_id, pw_hash) VALUES (?, 'farmer', 'ANU-THA', ?)",
                ("0775550001", hash_password("LegacyPass#2026")),
            )
        init_schema(conn)  # replay 014: the collision must be left alone
        rows = {r["phone"]: r["id"] for r in conn.execute("SELECT id, phone FROM users")}
    finally:
        conn.close()
    assert set(rows) == {"+94775550001", "0775550001"}, "an account was merged away"

    with TestClient(main_mod.app) as c:
        for rendering in ("+94775550001", "0775550001", "775550001"):
            # The legacy row's password must not open any account.
            bad = c.post("/api/auth/login",
                         json={"phone": rendering, "password": "LegacyPass#2026"})
            assert bad.status_code == 401, f"{rendering} accepted the legacy password"
            # The canonical row's password reaches exactly its own account.
            good = c.post("/api/auth/login",
                          json={"phone": rendering, "password": "CanonicalPass#2026"})
            assert good.status_code == 200, good.text
            assert good.json()["data"]["ds_id"] == "KAL-BUL"


def test_entire_m4_roster_is_excluded_from_real_delivery(tmp_path, monkeypatch):
    """Checkpoint invariant: all 24 synthetic identities, end to end, every DS.

    The regex is unit-tested elsewhere; this seeds the complete real M4 roster and
    drives POST /api/alerts/send for every pilot DS with both real-send gates open
    and a recording fake provider.
    """
    source = os.getenv("NOVA_AI_TEST_DATA")
    if not source or not (pathlib.Path(source) / "sample_farmers.json").is_file():
        pytest.skip("set NOVA_AI_TEST_DATA to the pinned M4 data directory")

    # Seed under DEMO_MODE=1 (the only mode that allows seeding), then reopen the
    # app with both real-send gates open.
    reload_backend(monkeypatch, tmp_path, NOVA_DATA_DIR=source)
    import backend.manage as manage
    from backend.constants import VALID_DS_IDS
    from backend.db import get_connection

    assert manage.main(["seed-demo"]) == 0
    conn = get_connection()
    try:
        seeded = conn.execute("SELECT COUNT(*) FROM users WHERE role='farmer'").fetchone()[0]
        # Promote every seeded identity to the most dangerous possible state:
        # production class, verified and consenting.
        with conn:
            conn.execute(
                "UPDATE users SET is_demo = 0, phone_verified_at = '2026-12-07T00:00:00Z', "
                "sms_consent_at = '2026-12-07T00:00:00Z' WHERE role = 'farmer'"
            )
    finally:
        conn.close()
    assert seeded == 24, f"expected the full M4 roster, got {seeded}"

    main_mod, recorder = _officer_app(
        tmp_path, monkeypatch, DB_PATH=str(tmp_path / "test.db"), NOVA_DATA_DIR=source,
        SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", DEMO_MODE="0",
        TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
        TWILIO_FROM_NUMBER="+10000000000",
    )
    with TestClient(main_mod.app) as c:
        for index, ds_id in enumerate(sorted(VALID_DS_IDS)):
            officer = seed_user(f"+9477666{index:04d}", "officer", ds_id, is_demo=0)
            r = c.post("/api/alerts/send", json=MSG,
                       headers=bearer(officer, "officer", ds_id))
            assert r.status_code == 200, r.text
            d = r.json()["data"]
            assert d["real_eligible_count"] == 0, f"{ds_id} had an eligible placeholder"
            assert d["recipient_count"] == 0
            assert d["real_ineligible_reasons"].get("synthetic_placeholder_number", 0) == 2

    # Not one provider call across all 12 DS divisions and all 24 identities.
    assert recorder.attempts == []


@pytest.mark.parametrize("pct,band", [
    (None, None), (0, "green"), (39, "green"), (40, "yellow"),
    (79, "yellow"), (80, "red"), (100, "red"),
])
def test_approved_risk_bands(pct, band):
    """risk_level_for has no consumer while B-1 is open, so its approved bands
    are pinned here rather than left as untested code."""
    from backend.constants import risk_level_for

    assert risk_level_for(pct) == band
