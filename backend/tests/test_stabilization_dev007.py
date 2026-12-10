"""DEV-007 Stage A: regressions for the defects found by independent Codex review.

Covers:
  A-1  Admission capacity is held for the lifetime of the submitted AI task, so a
       caller timeout cannot admit work on top of still-running work (G-9).
  A-2  parse_forecast drops expired daily entries using the provider's local date.
  A-3  The deterministic backend Rain Guard overrides a contradictory AI spray_now.
  A-5  Malformed AI output yields a controlled envelope, never a 500.

No live Gemini or SMS calls are made; all AI and weather access uses local stubs.
"""

import threading
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user
from backend.tests.test_weather import forecast_payload

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
COLOMBO = timezone(timedelta(hours=5, minutes=30))


# ---------------------------------------------------------------------------
# A-1 (G-9): permit lifetime is bound to the submitted task, not the caller
# ---------------------------------------------------------------------------

def test_timed_out_running_task_keeps_its_permit(tmp_path, monkeypatch):
    """A task that is still running after the caller gave up must retain its permit.

    This is the exact defect found by review: the permit used to be released in a
    finally block on timeout, while the worker thread kept running. Capacity then
    no longer reflected real outstanding work.
    """
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    monkeypatch.setattr(adapter, "_deadline_s", lambda: 0.1)
    release = threading.Event()
    workers = adapter._executor._max_workers

    def blocking_work():
        release.wait(timeout=30)
        return {}

    try:
        # Fill every worker thread, so each of these tasks is genuinely running
        # (not queued) when its caller times out.
        for _ in range(workers):
            with pytest.raises(adapter.AIUnavailableError, match="timed out"):
                adapter._run(blocking_work)

        held = adapter._MAX_AI_TASKS - adapter._semaphore._value
        assert held == workers, (
            f"{held} permits held but {workers} tasks are still running; "
            "a timed-out running task released its permit early"
        )
    finally:
        release.set()


def test_all_running_tasks_saturate_admission(tmp_path, monkeypatch):
    """When every admitted task is actually running, further admission is refused."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    from concurrent.futures import ThreadPoolExecutor

    max_tasks = adapter._MAX_AI_TASKS
    # Give the pool a worker per permit so all admitted tasks run concurrently.
    pool = ThreadPoolExecutor(max_workers=max_tasks, thread_name_prefix="test-ai")
    monkeypatch.setattr(adapter, "_executor", pool)
    monkeypatch.setattr(adapter, "_deadline_s", lambda: 0.1)

    release = threading.Event()

    def blocking_work():
        release.wait(timeout=30)
        return {}

    try:
        for _ in range(max_tasks):
            with pytest.raises(adapter.AIUnavailableError, match="timed out"):
                adapter._run(blocking_work)

        assert adapter._semaphore._value == 0, "expected every permit to be held"
        # Outstanding work is at the bound, so new work must be refused, not piled on.
        with pytest.raises(adapter.AIUnavailableError, match="overloaded"):
            adapter._run(lambda: {"never": "runs"})
    finally:
        release.set()
        pool.shutdown(wait=True)

    # Every permit returns exactly once after the tasks finish.
    assert adapter._semaphore._value == max_tasks


def test_cancelled_queued_task_returns_capacity(tmp_path, monkeypatch):
    """A task cancelled before it starts will never run, so its permit is returned."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    monkeypatch.setattr(adapter, "_deadline_s", lambda: 0.1)
    release = threading.Event()
    workers = adapter._executor._max_workers

    def blocking_work():
        release.wait(timeout=30)
        return {}

    try:
        for _ in range(workers):
            with pytest.raises(adapter.AIUnavailableError, match="timed out"):
                adapter._run(blocking_work)
        baseline = adapter._semaphore._value

        # This one has no free worker, so it stays queued and is cancelled on timeout.
        with pytest.raises(adapter.AIUnavailableError, match="timed out"):
            adapter._run(blocking_work)

        assert adapter._semaphore._value == baseline, (
            "a cancelled queued task did not return its permit"
        )
    finally:
        release.set()


def test_capacity_fully_recovers_after_tasks_finish(tmp_path, monkeypatch):
    """Once saturating tasks complete, all permits return and new work is admitted."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    monkeypatch.setattr(adapter, "_deadline_s", lambda: 0.1)
    release = threading.Event()

    def blocking_work():
        release.wait(timeout=30)
        return {}

    for _ in range(adapter._executor._max_workers):
        with pytest.raises(adapter.AIUnavailableError, match="timed out"):
            adapter._run(blocking_work)

    release.set()
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline and adapter._semaphore._value != adapter._MAX_AI_TASKS:
        time.sleep(0.05)

    assert adapter._semaphore._value == adapter._MAX_AI_TASKS, (
        f"permits not fully returned: {adapter._semaphore._value}/{adapter._MAX_AI_TASKS}"
    )
    monkeypatch.setattr(adapter, "_deadline_s", lambda: 5.0)
    assert adapter._run(lambda: {"ok": True}) == {"ok": True}


def test_exception_releases_capacity(tmp_path, monkeypatch):
    """A failing task must return its permit, so failures cannot exhaust capacity."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    def boom():
        raise RuntimeError("provider exploded")

    for _ in range(adapter._MAX_AI_TASKS + 4):
        with pytest.raises(adapter.AIUnavailableError):
            adapter._run(boom)

    assert adapter._semaphore._value == adapter._MAX_AI_TASKS
    assert adapter._run(lambda: {"ok": True}) == {"ok": True}


def test_submission_failure_releases_capacity(tmp_path, monkeypatch):
    """If the executor refuses the task, the permit is returned immediately."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    class DeadExecutor:
        def submit(self, *_a, **_k):
            raise RuntimeError("executor shut down")

    monkeypatch.setattr(adapter, "_executor", DeadExecutor())
    with pytest.raises(adapter.AIUnavailableError):
        adapter._run(lambda: {})
    assert adapter._semaphore._value == adapter._MAX_AI_TASKS


# ---------------------------------------------------------------------------
# A-2: expired daily entries are dropped on the live parse path
# ---------------------------------------------------------------------------

def _payload_with_daily(dates: list[str]) -> dict:
    """A valid forecast payload whose daily block carries the given dates."""
    payload = forecast_payload()
    n = len(dates)
    payload["daily"] = {
        "time": list(dates),
        "precipitation_sum": [1.0] * n,
        "precipitation_probability_max": [20] * n,
        "temperature_2m_max": [30.0] * n,
        "temperature_2m_min": [24.0] * n,
    }
    return payload


def test_live_parse_drops_expired_daily_entries():
    """A past date must not be returned by parse_forecast (Codex HIGH finding)."""
    import backend.weather_service as ws

    now = datetime.now(tz=COLOMBO)
    today = now.date()
    yesterday = today - timedelta(days=1)
    tomorrow = today + timedelta(days=1)

    parsed = ws.parse_forecast(
        _payload_with_daily([yesterday.isoformat(), today.isoformat(), tomorrow.isoformat()])
    )
    dates = [d["date"] for d in parsed["daily"]]
    assert yesterday.isoformat() not in dates, "expired daily entry was returned"
    assert dates == [today.isoformat(), tomorrow.isoformat()]


def test_live_parse_daily_expiry_uses_provider_local_date():
    """Validity is judged against the payload's own timezone, not the fetch time."""
    import backend.weather_service as ws

    # 00:30 Colombo on Dec 8 is still Dec 7 in UTC; the Colombo date must win.
    now_utc = datetime(2026, 12, 7, 19, 0, tzinfo=timezone.utc)  # 00:30 Dec 8 Colombo
    payload = _payload_with_daily(["2026-12-07", "2026-12-08", "2026-12-09"])
    # Rebuild the hourly block around that instant so the series stays valid.
    start = now_utc.astimezone(COLOMBO).replace(minute=0, second=0, microsecond=0)
    times = [(start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(96)]
    payload["hourly"] = {
        "time": times,
        "temperature_2m": [28.0] * 96,
        "relative_humidity_2m": [70] * 96,
        "precipitation": [0.0] * 96,
        "precipitation_probability": [10] * 96,
        "wind_speed_10m": [5.0] * 96,
    }
    payload["current"]["time"] = times[0]

    parsed = ws.parse_forecast(payload, now=now_utc)
    dates = [d["date"] for d in parsed["daily"]]
    assert "2026-12-07" not in dates, "Dec 7 is expired at 00:30 Dec 8 Colombo"
    assert dates == ["2026-12-08", "2026-12-09"]


# ---------------------------------------------------------------------------
# A-3: deterministic Rain Guard overrides a contradictory AI recommendation
# ---------------------------------------------------------------------------

@pytest.fixture
def guard_env(tmp_path, monkeypatch):
    """Plant Doctor wired to stubs, with wet weather that trips the Rain Guard."""
    reload_backend(monkeypatch, tmp_path, MAX_UPLOAD_BYTES="2048")
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    weather = {"value": forecast_payload(rain=40.0, prob=95)}
    monkeypatch.setattr(ws, "_http_get", lambda *_a: weather["value"])
    monkeypatch.setattr(
        adapter, "rain_guard_thresholds",
        lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0},
    )
    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700003001", "farmer", "KAL-BUL")
        yield c, bearer(farmer, "farmer", "KAL-BUL"), adapter, weather


def test_contradictory_ai_spray_now_cannot_clear_active_guard(guard_env, monkeypatch):
    """When the backend guard is active, spray_now is false even if the AI says true."""
    c, auth, adapter, _weather = guard_env

    monkeypatch.setattr(adapter, "diagnose", lambda *a: {
        "disease_id": "paddy_blast", "name": "Paddy Blast", "confidence": 0.9,
        "spray_now": True,  # contradicts the deterministic guard
        "rain_warning": "", "treatment_steps": ["Spray immediately"], "is_fallback": False,
    })
    r = c.post("/api/plant-doctor", headers=auth, data={"crop": "paddy", "lang": "en"},
               files={"image": ("leaf.png", PNG, "image/png")})
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["rain_guard"]["active"] is True
    assert d["spray_now"] is False, "AI spray_now overrode the deterministic Rain Guard"


def test_guard_inactive_still_permits_ai_spray_decision(tmp_path, monkeypatch):
    """With dry weather and an inactive guard, the AI recommendation is honoured."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "_http_get", lambda *_a: forecast_payload(rain=0.0, prob=5))
    monkeypatch.setattr(adapter, "rain_guard_thresholds",
                        lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0})
    monkeypatch.setattr(adapter, "diagnose", lambda *a: {
        "disease_id": "paddy_blast", "name": "Paddy Blast", "confidence": 0.9,
        "spray_now": True, "rain_warning": "", "treatment_steps": [], "is_fallback": False})

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700003002", "farmer", "KAL-BUL")
        r = c.post("/api/plant-doctor", headers=bearer(farmer, "farmer", "KAL-BUL"),
                   data={"crop": "paddy", "lang": "en"},
                   files={"image": ("leaf.png", PNG, "image/png")})
        d = r.json()["data"]
        assert d["rain_guard"]["active"] is False
        assert d["spray_now"] is True


# ---------------------------------------------------------------------------
# A-5: malformed AI output is contained, never a 500
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("bad_result", [
    {"disease_id": "x", "name": "x", "confidence": "not_a_number", "spray_now": False,
     "rain_warning": "", "treatment_steps": [], "is_fallback": False},
    {"disease_id": "x", "name": "x", "confidence": 0.5, "spray_now": False,
     "rain_warning": "", "treatment_steps": "not_a_list", "is_fallback": False},
    {"disease_id": "x", "name": "x", "confidence": None, "spray_now": False,
     "rain_warning": "", "treatment_steps": None, "is_fallback": False},
    {},
])
def test_malformed_diagnose_output_is_rejected_not_coerced(tmp_path, monkeypatch, bad_result):
    """DEV-008 P0-B: malformed AI output fails the request closed.

    DEV-007 coerced these payloads into a 200 response, so an unparseable
    confidence was presented to the farmer as 0.0 and a non-list step field
    became an empty treatment plan. Clamping untrusted data makes it look
    authoritative, so each of these is now a 503 -- and still never a 500.
    """
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "_http_get", lambda *_a: forecast_payload(rain=0.0, prob=10))
    monkeypatch.setattr(adapter, "rain_guard_thresholds",
                        lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0})
    monkeypatch.setattr(adapter, "diagnose", lambda *a: bad_result)

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700003003", "farmer", "KAL-BUL")
        r = c.post("/api/plant-doctor", headers=bearer(farmer, "farmer", "KAL-BUL"),
                   data={"crop": "paddy", "lang": "en"},
                   files={"image": ("leaf.png", PNG, "image/png")})
        assert r.status_code == 503, r.text
        assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_non_dict_diagnose_output_returns_503(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "_http_get", lambda *_a: forecast_payload(rain=0.0, prob=10))
    monkeypatch.setattr(adapter, "diagnose", lambda *a: ["not", "a", "dict"])

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700003004", "farmer", "KAL-BUL")
        r = c.post("/api/plant-doctor", headers=bearer(farmer, "farmer", "KAL-BUL"),
                   data={"crop": "paddy", "lang": "en"},
                   files={"image": ("leaf.png", PNG, "image/png")})
        assert r.status_code == 503
        assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


@pytest.mark.parametrize("bad_plan,expected", [
    # Every option is unusable -> nothing honest to return.
    ({"soil_type": "x", "top_crops": [{"crop_id": "paddy", "suitability_pct": "high",
                                       "est_cost_rs": "lots", "reason": "r"}],
      "cost_plan": {"total_rs": "unknown"}, "is_fallback": True}, 503),
    # No option list at all -> an empty plan is a truthful answer.
    ({"soil_type": "x", "top_crops": "not_a_list", "cost_plan": None, "is_fallback": True}, 200),
    # Options present but none is an object -> nothing survives validation.
    ({"soil_type": "x", "top_crops": [None, "junk"], "cost_plan": "junk",
      "is_fallback": True}, 503),
    ({}, 200),
])
def test_malformed_plan_output_is_dropped_not_zeroed(tmp_path, monkeypatch, bad_plan, expected):
    """DEV-008 P0-B: an unusable crop option is dropped, never clamped to zero.

    A "0% suitable, Rs. 0" row reads to a farmer like a real recommendation, so
    options that fail validation are removed; when none survives, the request
    fails closed rather than returning a plausible-looking empty plan.
    """
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod

    monkeypatch.setattr(adapter, "plan_from_soil", lambda *a: bad_plan)

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700003005", "farmer", "KAL-BUL")
        r = c.post("/api/crop-plan", headers=bearer(farmer, "farmer", "KAL-BUL"),
                   data={"budget_rs": "100000", "acres": "1"},
                   files={"image": ("s.jpg", JPEG, "image/jpeg")})
        assert r.status_code == expected, r.text
        if expected == 200:
            d = r.json()["data"]
            assert d["top_crops"] == []
            assert isinstance(d["cost_plan"], dict)
        else:
            assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
