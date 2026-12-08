"""DEV-013: request bounds, blocking handlers, limits, provider timeout, offline baseline.

Weather, AI and the SMS provider are always injected; nothing here reaches a network.
"""

import inspect
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, make_sms_eligible, reload_backend, seed_user

HUGE = "9" * 30


def _client():
    from backend.main import app

    return TestClient(app)


def _farmer(phone="+94771234501", ds_id="KAL-BUL", is_demo=1):
    return bearer(seed_user(phone, "farmer", ds_id, is_demo=is_demo), "farmer", ds_id)


def _officer(phone="+94771234599", ds_id="KAL-BUL", is_demo=1):
    return bearer(seed_user(phone, "officer", ds_id, is_demo=is_demo), "officer", ds_id)


@pytest.fixture
def env(monkeypatch, tmp_path):
    reload_backend(monkeypatch, tmp_path)
    return monkeypatch


# --- identifiers larger than the database can hold ---------------------------

def test_oversized_identifiers_are_client_errors_not_server_errors(env):
    farmer = _farmer()
    with _client() as c:
        assert c.get(f"/api/damage-report/{HUGE}", headers=farmer).status_code == 404
        assert c.get(f"/api/todos/{HUGE}", headers=farmer).status_code == 404
        for body in ('{"task_id": %s}' % HUGE, '{"todo_id": %s}' % HUGE,
                     '{"task_id": 1, "plot_id": %s}' % HUGE):
            r = c.post("/api/todo-complete", content=body,
                       headers={**farmer, "Content-Type": "application/json"})
            assert r.status_code == 422, body
            assert r.json()["error"]["code"] == "VALIDATION_ERROR"


# --- request body limit ------------------------------------------------------

def _too_large(response):
    assert response.status_code == 413
    assert response.json() == {"status": "error", "data": None,
                               "error": {"code": "PAYLOAD_TOO_LARGE",
                                         "message": "Request body is too large"}}


def test_declared_oversized_body_is_refused_and_readable_cross_origin(env):
    with _client() as c:
        r = c.post("/api/auth/login", json={"phone": "1" * 70_000, "password": "x"},
                   headers={"Origin": "http://localhost:5173"})
    _too_large(r)
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"


@pytest.mark.parametrize("path", ["/api/auth/login", "/api/damage-report", "/api/plots"])
def test_undeclared_oversized_body_is_refused_while_streaming(env, path):
    farmer = _farmer()

    def chunks():
        for _ in range(80):
            yield b"1" * 1024

    with _client() as c:
        _too_large(c.post(path, content=chunks(),
                          headers={**farmer, "Content-Type": "application/json"}))


def test_upload_limit_still_answers_400_and_far_larger_uploads_413(monkeypatch, tmp_path):
    reload_backend(monkeypatch, tmp_path, MAX_UPLOAD_BYTES="2048")
    farmer = _farmer()
    png = b"\x89PNG\r\n\x1a\n"
    with _client() as c:
        for size, expected in ((4096, 400), (400_000, 413)):
            r = c.post("/api/damage-report", headers=farmer, data={"description": "x"},
                       files={"photo": ("p.png", png + b"\x00" * size, "image/png")})
            assert r.status_code == expected, size
        assert c.post("/api/damage-report", headers=farmer,
                      json={"description": "still accepted"}).status_code == 201


# --- blocking work stays off the event loop ----------------------------------

def test_handlers_that_write_the_database_are_not_coroutines(env):
    from backend.routes import plots, todos

    assert not inspect.iscoroutinefunction(todos.plot_todos)
    assert not inspect.iscoroutinefunction(plots.create_plot)


# --- limits ------------------------------------------------------------------

def test_plot_limit_holds_for_parallel_requests(env):
    from backend.db import get_connection

    user_id = seed_user("+94771234502", "farmer", "KAL-BUL")
    conn = get_connection()
    with conn:
        conn.executemany(
            "INSERT INTO plots (user_id, name, crop_id, acres, ds_id) VALUES (?,?,?,?,?)",
            [(user_id, f"p{i}", "paddy", 1.0, "KAL-BUL") for i in range(48)],
        )
    conn.close()
    headers = bearer(user_id, "farmer", "KAL-BUL")
    with _client() as c, ThreadPoolExecutor(12) as pool:
        codes = list(pool.map(
            lambda i: c.post("/api/plots", headers=headers,
                             json={"name": f"n{i}", "crop_id": "paddy", "acres": 1}).status_code,
            range(12)))
    assert sorted(codes) == [201] * 2 + [422] * 10


def test_ai_requests_are_limited_per_farmer_but_damage_reports_never(env):
    from backend import ai_adapter

    env.setattr(ai_adapter, "explore_crop", lambda *a: {
        "crop": "paddy", "verified": True, "guide": "g", "sources": [], "is_fallback": False})
    first, second = _farmer(), _farmer("+94771234503")
    with _client() as c:
        ask = lambda h: c.post("/api/crop-explorer", headers=h, json={"crop_name": "paddy"})  # noqa: E731
        assert [ask(first).status_code for _ in range(30)] == [200] * 30
        blocked = ask(first)
        assert blocked.status_code == 429 and blocked.json()["error"]["code"] == "RATE_LIMITED"
        assert ask(second).status_code == 200
        for _ in range(3):
            assert c.post("/api/damage-report", headers=first,
                          json={"description": "SOS"}).status_code == 201


def test_expired_rate_limit_buckets_are_dropped(env):
    from backend import ratelimit

    env.setattr(ratelimit, "MAX_BUCKETS", 3)
    clock = [1000.0]
    env.setattr(ratelimit.time, "monotonic", lambda: clock[0])
    limiter = ratelimit.SlidingWindowLimiter(5, 10)
    for key in ("a", "b", "c"):
        limiter.hit(key)
    clock[0] += 60
    limiter.hit("d")
    assert set(limiter._events) == {"d"}


# --- configuration and provider ----------------------------------------------

def test_wildcard_cors_origin_is_refused_at_startup(monkeypatch, tmp_path):
    with pytest.raises(RuntimeError, match="CORS_ORIGINS"):
        reload_backend(monkeypatch, tmp_path, CORS_ORIGINS="*")


def test_sms_provider_client_has_a_timeout(monkeypatch, tmp_path):
    reload_backend(monkeypatch, tmp_path, TWILIO_ACCOUNT_SID="AC" + "0" * 32,
                   TWILIO_AUTH_TOKEN="t" * 32)
    from backend import sms

    client = sms._twilio_client_factory()  # constructs only; sends nothing
    assert client.http_client.timeout == sms.PROVIDER_TIMEOUT_S == 15


def test_provider_client_failure_closes_the_dispatch_as_failed(monkeypatch, tmp_path):
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0", SMS_DRY_RUN="0",
                   SMS_REAL_SEND_APPROVED="1", TWILIO_ACCOUNT_SID="AC" + "0" * 32,
                   TWILIO_AUTH_TOKEN="t" * 32, TWILIO_FROM_NUMBER="+15005550006")
    from backend import sms
    from backend.db import get_connection

    officer = _officer(is_demo=0)
    _farmer("+94771234504", is_demo=0)
    make_sms_eligible("+94771234504")

    def broken():
        raise RuntimeError("no client")

    monkeypatch.setattr(sms, "_twilio_client_factory", broken)
    with _client() as c:
        data = c.post("/api/alerts/send", headers=officer,
                      json={"message": "TEST ONLY", "lang": "en"}).json()["data"]
    assert (data["status"], data["sent_count"], data["failed_count"]) == ("failed", 0, 1)
    conn = get_connection()
    assert [r["status"] for r in conn.execute("SELECT status FROM sms_log")] == ["failed"]
    conn.close()


def test_dashboard_labels_replies_as_a_simulation(env):
    from backend import weather_service as ws

    def offline(url, params):
        raise ws.WeatherProviderError("offline")

    env.setattr(ws, "_get_with_retries", offline)
    with _client() as c:
        stats = c.get("/api/officer/dashboard", headers=_officer()).json()["data"]["sms_stats"]
    assert stats["two_way_mode"] == "labelled_simulation"


# --- slow provider -----------------------------------------------------------

def test_a_timing_out_provider_is_not_retried_for_a_while(env):
    from backend import weather_service as ws

    clock, calls = [1000.0], []

    def hang(url, params):
        calls.append(url)
        clock[0] += 8.0  # the configured timeout elapses
        raise OSError("timed out")

    env.setattr(ws.time, "monotonic", lambda: clock[0])
    env.setattr(ws.time, "sleep", lambda s: None)
    env.setattr(ws, "_http_get", hang)

    def ask(url):
        with pytest.raises(ws.WeatherProviderError):
            ws._get_with_retries(url, {})

    ask(ws.FORECAST_URL)
    ask(ws.FORECAST_URL)  # paused: answered without calling the provider
    assert len(calls) == ws.MAX_ATTEMPTS
    ask(ws.ARCHIVE_URL)  # the other service is not paused
    assert len(calls) == 2 * ws.MAX_ATTEMPTS
    clock[0] += ws.PROVIDER_PAUSE_S + 1
    ask(ws.FORECAST_URL)
    assert len(calls) == 3 * ws.MAX_ATTEMPTS


def test_a_quick_failure_is_retried_on_the_next_request(env):
    from backend import weather_service as ws

    calls = []

    def refuse(url, params):
        calls.append(url)
        raise OSError("refused")

    env.setattr(ws.time, "sleep", lambda s: None)
    env.setattr(ws, "_http_get", refuse)
    for _ in range(2):
        with pytest.raises(ws.WeatherProviderError):
            ws._get_with_retries(ws.FORECAST_URL, {})
    assert len(calls) == 2 * ws.MAX_ATTEMPTS


# --- offline ten-year baseline -----------------------------------------------

def _archive(url, params):
    start = date.fromisoformat(params["start_date"])
    end = date.fromisoformat(params["end_date"])
    days = [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
    return {"daily": {"time": days, "precipitation_sum": [4.0] * len(days)}}


def test_warm_weather_stores_baselines_that_survive_an_offline_restart(env, capsys):
    from backend import manage, weather_service as ws
    from backend.constants import VALID_DS_IDS

    env.setattr(ws, "_http_get", _archive)
    assert manage.main(["warm-weather"]) == 0
    assert "12 of 12 baselines" in capsys.readouterr().out

    def offline(url, params):
        raise AssertionError("stored baselines must not be downloaded again")

    ws.clear_caches()  # as after a restart
    env.setattr(ws, "_http_get", offline)
    for ds_id in sorted(VALID_DS_IDS):
        history, _ = ws.get_history(ds_id, None)
        assert history["monthly_avg_rain_mm"] > 0, ds_id


def test_warm_weather_reports_failure_when_the_archive_is_unreachable(env, capsys):
    from backend import manage, weather_service as ws

    def offline(url, params):
        raise OSError("offline")

    env.setattr(ws, "_http_get", offline)
    env.setattr(ws, "RETRY_BACKOFF_S", 0)
    assert manage.main(["warm-weather"]) == 1
    assert "0 of 12 baselines" in capsys.readouterr().out


# --- upgrade from the previous published checkpoint (migrations up to 015) ----

def test_database_from_the_published_checkpoint_upgrades_without_loss(env):
    from backend import db

    everything = list(db.MIGRATIONS)
    env.setattr(db, "MIGRATIONS", [m for m in everything if m[0] < "016"])
    conn = db.get_connection()
    db.init_schema(conn)
    with conn:
        conn.execute("INSERT INTO users (phone, role, ds_id, pw_hash) VALUES "
                     "('+94771234505', 'farmer', 'KAL-BUL', 'x')")
        conn.execute("INSERT INTO plots (user_id, name, crop_id, acres, ds_id) "
                     "VALUES (1, 'old', 'paddy', 2.0, 'KAL-BUL')")
        conn.execute("INSERT INTO issued_tasks (user_id, plot_id, ds_id, action, ruleset_version, "
                     "status, issued_at, completed_at) VALUES (1, 1, 'KAL-BUL', 'a', 'v', "
                     "'completed', '2026-12-07T01:00:00Z', '2026-12-07T02:00:00Z')")
        conn.execute("INSERT INTO todo_log (user_id, ds_id, action, acres, plot_id, issued_task_id) "
                     "VALUES (1, 'KAL-BUL', 'a', 2.0, 1, 1)")
        conn.execute("INSERT INTO damage_reports (user_id, ds_id, description) "
                     "VALUES (1, 'KAL-BUL', 'old report')")

    tables = ("users", "plots", "issued_tasks", "todo_log", "damage_reports")
    before = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in tables}
    env.setattr(db, "MIGRATIONS", everything)
    db.init_schema(conn)

    assert {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in tables} == before
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    user = conn.execute("SELECT phone_verified_at, sms_consent_at, verification_evidence FROM users").fetchone()
    assert tuple(user) == (None, None, None)  # nothing is invented for old accounts
    conn.close()
