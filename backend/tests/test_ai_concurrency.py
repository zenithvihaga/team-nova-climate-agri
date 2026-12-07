"""G-2 and G-9 runtime verification: event-loop non-blocking and AI timeout/recovery.

These tests use deterministic slow stubs and loopback-style concurrent requests.
No live Gemini or Twilio calls are made.  The tests verify that:
  - run_in_threadpool prevents a slow AI stub from delaying concurrent /health requests.
  - A timed-out AI future does not prevent subsequent successful requests.
  - The bounded semaphore rejects tasks beyond the configured limit.
"""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user
from backend.tests.test_weather import forecast_payload

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

# ---------------------------------------------------------------------------
# G-2: run_in_threadpool prevents blocking AI stub from delaying /health
# ---------------------------------------------------------------------------

def test_slow_ai_does_not_block_health_endpoint(tmp_path, monkeypatch):
    """A 1-second AI stub must not delay a concurrent /health response by >= 500 ms."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "_http_get", lambda *_: forecast_payload())

    started = threading.Event()

    def slow_diagnose(*_):
        started.set()
        time.sleep(1.0)
        return {
            "disease_id": "unknown", "name": "Unknown", "confidence": 0.0,
            "spray_now": False, "rain_warning": "", "treatment_steps": [],
            "is_fallback": True,
        }

    monkeypatch.setattr(adapter, "diagnose", slow_diagnose)

    health_latency_ms: list[float] = []

    with TestClient(main_mod.app) as client:
        farmer = seed_user("+94700002001", "farmer", "KAL-BUL")
        auth = bearer(farmer, "farmer", "KAL-BUL")

        def call_health():
            started.wait(timeout=3)
            t0 = time.monotonic()
            r = client.get("/health")
            health_latency_ms.append((time.monotonic() - t0) * 1000)
            assert r.status_code == 200

        def call_plant_doctor():
            return client.post(
                "/api/plant-doctor", headers=auth,
                data={"crop": "paddy", "lang": "en"},
                files={"image": ("leaf.png", PNG, "image/png")},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            pd_future = pool.submit(call_plant_doctor)
            health_future = pool.submit(call_health)
            health_future.result(timeout=5)
            pd_future.result(timeout=10)

    # /health must respond well under 1 s while AI is in a worker thread.
    assert health_latency_ms, "health was never called"
    assert health_latency_ms[0] < 500, (
        f"/health took {health_latency_ms[0]:.0f} ms — event loop may still be blocked"
    )


# ---------------------------------------------------------------------------
# G-9: timeout recovery — subsequent requests succeed after a timed-out call
# ---------------------------------------------------------------------------

def test_post_timeout_request_succeeds(tmp_path, monkeypatch):
    """After an AI timeout the semaphore is released and subsequent _run calls succeed.

    Monkeypatching adapter.diagnose bypasses _run entirely, so the timeout can
    only be verified at the _run level.  We call _run directly with a slow
    function and a very short deadline, then confirm:
      1. The timeout raises AIUnavailableError.
      2. The semaphore is released so the next _run call does not get "overloaded".
    """
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    # Very short deadline so the test finishes quickly.
    monkeypatch.setattr(adapter, "_deadline_s", lambda: 0.15)

    def slow_work():
        time.sleep(10)
        return {}

    def fast_work():
        return {"ok": True}

    # First call: must time out.
    with pytest.raises(adapter.AIUnavailableError) as exc_info:
        adapter._run(slow_work)
    assert "timed out" in str(exc_info.value).lower()

    # Semaphore must be released; second call must succeed without "overloaded".
    result = adapter._run(fast_work)
    assert result == {"ok": True}


# ---------------------------------------------------------------------------
# G-9: bounded semaphore rejects tasks beyond MAX_AI_TASKS
# ---------------------------------------------------------------------------

def test_semaphore_rejects_excess_concurrent_tasks(tmp_path, monkeypatch):
    """When all semaphore slots are occupied new tasks receive AIUnavailableError."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter

    max_tasks = adapter._MAX_AI_TASKS
    # Patch deadline to be long so held threads don't time out during the test.
    monkeypatch.setattr(adapter, "_deadline_s", lambda: 10.0)

    release_barrier = threading.Barrier(max_tasks + 1)
    done_barrier = threading.Barrier(max_tasks + 1)

    def hold(*_):
        release_barrier.wait(timeout=5)
        done_barrier.wait(timeout=5)
        return {}

    errors: list[str] = []
    successes: list[int] = []

    def run_one(idx):
        try:
            adapter._run(hold)
            successes.append(idx)
        except adapter.AIUnavailableError as exc:
            errors.append(str(exc))

    # Fill all slots with blocking tasks.
    threads = [threading.Thread(target=run_one, args=(i,)) for i in range(max_tasks)]
    for t in threads:
        t.start()

    # Wait until all threads are inside _run (semaphore acquired and future submitted).
    # Give workers time to start executing hold().
    time.sleep(0.3)

    # One more task beyond the limit must be rejected immediately.
    overflow_errors: list[str] = []
    def overflow():
        try:
            adapter._run(lambda: {})
        except adapter.AIUnavailableError as exc:
            overflow_errors.append(str(exc))

    overflow_thread = threading.Thread(target=overflow)
    overflow_thread.start()
    overflow_thread.join(timeout=2)

    # Unblock all held tasks.
    try:
        release_barrier.wait(timeout=5)
        done_barrier.wait(timeout=5)
    except threading.BrokenBarrierError:
        pass
    for t in threads:
        t.join(timeout=5)

    assert overflow_errors, "expected an overload rejection but got none"
    assert any("overloaded" in e.lower() for e in overflow_errors)
