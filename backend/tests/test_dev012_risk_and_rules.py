"""DEV-012: ratified risk formula, automatic alerts, daily tasks, consent, rescue plans.

Weather and the SMS provider are always injected; nothing here reaches a network.
"""

import calendar
import os
import re
import shutil
import sqlite3
import threading
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user

COLOMBO = timezone(timedelta(hours=5, minutes=30))
REPO_DATA = Path(__file__).resolve().parents[2] / "data"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

def _hours(count=72, rain=0.0, prob=0, wind=5.0):
    start = datetime(2026, 12, 8, 0, 0, tzinfo=COLOMBO)
    return [{"time": (start + timedelta(hours=i)).isoformat(), "rain_mm": rain,
             "rain_prob_pct": prob, "wind_kmh": wind} for i in range(count)]


def _inputs(**kw):
    base = {"rain_24h_max": 0.0, "rain_72h_sum": 0.0, "rain_prob_max": 0.0,
            "ratio_vs_10y": 0.0, "dry_hours": 0, "forecast_dry_hours": 0}
    base.update(kw)
    return base


def _forecast_payload(rain_by_offset=None, prob=90):
    """Open-Meteo shaped: three past days, five future ones. Offsets count from now."""
    now = datetime.now(tz=COLOMBO)
    start = datetime(now.year, now.month, now.day) - timedelta(days=3)
    current = 72 + now.hour
    times = [(start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(8 * 24)]
    rain = [0.0] * len(times)
    for offset, value in (rain_by_offset or {}).items():
        rain[current + offset] = value
    days = [(start.date() + timedelta(days=i)).isoformat() for i in range(8)]
    n = len(times)
    return {
        "utc_offset_seconds": 19800,
        "current": {"time": times[current], "temperature_2m": 27.0, "relative_humidity_2m": 80,
                    "precipitation": rain[current], "weather_code": 3, "wind_speed_10m": 9.0},
        "hourly": {"time": times, "temperature_2m": [26.0] * n, "relative_humidity_2m": [80] * n,
                   "precipitation": rain, "precipitation_probability": [prob] * n,
                   "wind_speed_10m": [10.0] * n},
        "daily": {"time": days, "precipitation_sum": [0.0] * 8,
                  "precipitation_probability_max": [prob] * 8,
                  "temperature_2m_max": [30.0] * 8, "temperature_2m_min": [22.0] * 8},
    }


def _archive_payload(daily_rain=10.0):
    year = datetime.now(tz=COLOMBO).year
    start, end = date(year - 10, 1, 1), date(year - 1, 12, 31)
    days = [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
    return {"daily": {"time": days, "precipitation_sum": [daily_rain] * len(days)}}


FLOOD_RAIN = {offset: 6.0 for offset in range(3, 27)}   # 144 mm inside 24 hours


def _copy_data(tmp_path):
    target = tmp_path / "data"
    target.mkdir(exist_ok=True)
    for name in ("crops.json", "ds_divisions.json", "rescue_plans.json", "flood_scenario.json"):
        shutil.copy(REPO_DATA / name, target / name)


@pytest.fixture
def api(tmp_path, monkeypatch):
    """App with injected weather. ``weather['forecast']`` can be replaced per test."""
    _copy_data(tmp_path)
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    weather = {"forecast": _forecast_payload(FLOOD_RAIN), "archive": _archive_payload()}

    def fake_get(url, params):
        value = weather["archive" if "archive" in url else "forecast"]
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(ws, "_http_get", fake_get)
    with TestClient(main_mod.app) as client:
        yield client, weather


def _db(sql, params=()):
    from backend.db import get_connection

    conn = get_connection()
    try:
        with conn:
            cur = conn.execute(sql, params)
            return [dict(r) for r in cur.fetchall()] if cur.description else cur.lastrowid
    finally:
        conn.close()


def _officer(phone="+94771800001", ds_id="KAL-BUL", is_demo=1):
    uid = seed_user(phone, "officer", ds_id, is_demo=is_demo)
    _db("INSERT INTO officer_claims (ds_id, user_id, is_demo) VALUES (?, ?, ?)",
        (ds_id, uid, is_demo))
    return uid, bearer(uid, "officer", ds_id)


def _farmer(phone="+94771800010", ds_id="KAL-BUL", acres=2.0, crop="paddy"):
    uid = seed_user(phone, "farmer", ds_id)
    plot = _db("INSERT INTO plots (user_id, name, crop_id, acres, ds_id) VALUES (?, 'p', ?, ?, ?)",
               (uid, crop, acres, ds_id))
    return uid, bearer(uid, "farmer", ds_id), plot


# ---------------------------------------------------------------------------
# A. Formula boundaries
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("r24,ratio,prob,expected", [
    (0, 0, 0, 0),
    (120, 3, 100, 100),
    (600, 30, 100, 100),          # component scores are capped
    (60, 1.5, 50, 50),            # 0.55*50 + 0.25*50 + 0.20*50
    (96, 3, 55, 80),              # 44 + 25 + 11: exactly red
])
def test_flood_score(r24, ratio, prob, expected):
    from backend import risk

    assert risk.flood_score(r24, ratio, prob) == expected


@pytest.mark.parametrize("r24,prob,expected", [
    (0, 0, 0), (85, 100, 100), (850, 100, 100), (50, 0, 38), (68, 80, 80), (67, 80, 79),
])
def test_heavy_rain_score(r24, prob, expected):
    from backend import risk

    assert risk.heavy_rain_score(r24, prob) == expected


@pytest.mark.parametrize("r72,prob,dry,history,expected", [
    (4.9, 24, 0, None, 40),
    (4.9, 24, 72, None, 85),
    (4.9, 24, 200, None, 85),     # ceiling
    (5.0, 24, 72, None, 0),       # rain threshold is strict
    (4.9, 25, 72, None, 0),       # probability threshold is strict
    (30.0, 90, 0, 13, 0),
    (30.0, 90, 0, 14, 60),        # historical rule: the stated minimum, no higher
])
def test_drought_score(r72, prob, dry, history, expected):
    from backend import risk

    assert risk.drought_score(r72, prob, dry, history) == expected


def test_inputs_use_the_approved_windows():
    from backend import risk

    hours = _hours(rain=0.0)
    for i in range(30, 54):
        hours[i]["rain_mm"] = 2.0
    hours[47]["rain_prob_pct"], hours[48]["rain_prob_pct"] = 40, 99   # 48h window
    hours[47]["wind_kmh"], hours[48]["wind_kmh"] = 30.0, 90.0
    result = risk.compute_inputs(hours, 300.0)
    assert result["rain_24h_max"] == 48.0 and result["rain_72h_sum"] == 48.0
    assert result["rain_prob_max"] == 40 and result["wind_max"] == 30.0
    assert result["monthly_3day_avg_mm"] == 30.0 and result["ratio_vs_10y"] == 1.6
    assert result["forecast_dry_hours"] == 30
    # A dry past extends the running spell; a wet last hour does not.
    assert risk.compute_inputs(hours, 300.0, [3.0, 0.0, 0.1])["dry_hours"] == 32
    assert risk.compute_inputs(hours, 300.0, [0.0, 0.2])["dry_hours"] == 30
    assert risk.compute_inputs(_hours(), 0.0)["ratio_vs_10y"] == 0.0   # floor of 10 mm


@pytest.mark.parametrize("hours,monthly", [
    (_hours(71), 100.0),
    (_hours(72), None),
    (_hours(72, rain=None), 100.0),
    (_hours(72, rain=-1.0), 100.0),
    (_hours(72, rain=float("nan")), 100.0),
    (_hours(72, prob=101), 100.0),
])
def test_missing_or_invalid_inputs_are_rejected_not_filled(hours, monthly):
    from backend import risk

    with pytest.raises(risk.InvalidRiskValue):
        risk.compute_inputs(hours, monthly)


def test_hazard_selection_and_alert_blocking():
    from backend import risk

    extreme = _inputs(rain_24h_max=120, rain_prob_max=100, ratio_vs_10y=1.5)
    chosen = risk.select_hazard("KAL-BUL", extreme)
    # flood is red, so heavy_rain is not applicable even though it scores higher
    assert (chosen["hazard"], chosen["risk_pct"]) == ("flood", 88)
    assert chosen["scores"]["heavy_rain"] == 100 and chosen["auto_alert_blocked"] is None

    wet = _inputs(rain_24h_max=80, rain_prob_max=90, ratio_vs_10y=1.0)
    hill = risk.select_hazard("NUE-NUE", wet)
    assert (hill["hazard"], hill["risk_pct"], hill["auto_alert_blocked"]) == ("heavy_rain", 93, None)
    flat = risk.select_hazard("ANU-NUW", wet)
    assert flat["auto_alert_blocked"] == "heavy_rain_applicability_pending"

    # Hill rule matches but flood scores higher: maximum wins, the conflict is recorded,
    # and no red alert depends on it.
    conflict = risk.select_hazard("KAL-PAL", _inputs(rain_24h_max=50, rain_prob_max=0,
                                                     ratio_vs_10y=3))
    assert (conflict["hazard"], conflict["risk_pct"]) == ("flood", 48)
    assert "heavy_rain_rule_precedence_over_maximum_score" in conflict["ambiguities"]


def test_drought_alert_blocked_when_it_depends_on_past_hours():
    from backend import risk

    through_past = risk.select_hazard("ANU-NUW", _inputs(dry_hours=72, forecast_dry_hours=10))
    assert through_past["risk_pct"] == 85
    assert through_past["auto_alert_blocked"] == "drought_dry_hours_window_pending"
    forecast_only = risk.select_hazard("ANU-NUW", _inputs(dry_hours=72, forecast_dry_hours=72))
    assert forecast_only["auto_alert_blocked"] is None


def test_eta_rules():
    from backend import risk

    hours = _hours()
    assert risk.estimate_eta("flood", 90, hours) is None             # no rain, no peak
    hours[20]["rain_mm"] = 4.9
    assert risk.estimate_eta("flood", 90, hours) == 20               # peak hour
    hours[30]["rain_mm"] = 5.0
    assert risk.estimate_eta("flood", 90, hours) == 30               # first qualifying
    for i in range(10, 16):
        hours[i]["rain_mm"] = 3.4
    assert risk.estimate_eta("heavy_rain", 90, hours) == 15          # six-hour total
    hours[0]["rain_mm"] = 8.0
    assert risk.estimate_eta("flood", 90, hours) == 6                # already raining
    assert risk.estimate_eta("drought", 70, hours) == 24
    assert risk.estimate_eta("drought", 69, hours) == 48


def test_stale_or_baseline_less_weather_is_never_scored():
    from backend import risk

    forecast = {"hourly_72h": _hours()}
    old = risk.assess_forecast("KAL-BUL", forecast, "fallback", 6 * 3600 + 1,
                               {"monthly_avg_rain_mm": 100})
    assert (old.status, old.risk_pct, old.risk_level) == ("stale", None, None)
    no_base = risk.assess_forecast("KAL-BUL", forecast, "live", 0, None)
    assert (no_base.status, no_base.risk_pct) == ("unavailable", None)


def test_one_forecast_snapshot_keeps_one_assessment_time():
    from backend import risk

    forecast = {"hourly_72h": _hours(), "fetched_at_epoch": 1_796_700_000.999}
    history = {"monthly_avg_rain_mm": 100}
    base = datetime(2026, 12, 8, 6, 0, tzinfo=timezone.utc)
    times = {risk.assess_forecast("KAL-BUL", forecast, "cached", age, history,
                                  now=base + timedelta(milliseconds=ms)).assessed_at
             for age, ms in ((0.0, 0), (1.0004, 999), (599.0, 1500))}
    assert len(times) == 1


def test_monthly_baseline_needs_ten_complete_months():
    from backend import weather_service as ws

    today = datetime.now(tz=COLOMBO).date()
    raw = _archive_payload(10.0)
    full = ws.compute_history(raw, today, None)
    assert full["monthly_baseline_years"] == 10
    days = [calendar.monthrange(y, today.month)[1] for y in range(today.year - 10, today.year)]
    assert full["monthly_avg_rain_mm"] == round(10.0 * sum(days) / 10, 1)
    gap = date(today.year - 3, today.month, 15).isoformat()
    raw["daily"]["precipitation_sum"][raw["daily"]["time"].index(gap)] = None
    assert ws.compute_history(raw, today, None)["monthly_avg_rain_mm"] is None


# ---------------------------------------------------------------------------
# B. Engine through the API and automatic alerts
# ---------------------------------------------------------------------------

def test_weather_and_dashboard_publish_the_same_computed_risk(api):
    client, _ = api
    _, officer = _officer()
    weather = client.get("/api/weather/KAL-BUL").json()["data"]
    assert (weather["risk_status"], weather["hazard"], weather["risk_level"]) == ("computed", "flood", "red")
    assert weather["eta_hours"] == 3 and weather["risk_pct"] >= 80
    assert "not_a_calibrated_probability" in weather["risk_detail"]["risk_basis"]
    dashboard = client.get("/api/officer/dashboard", headers=officer).json()["data"]
    assert (dashboard["risk_pct"], dashboard["hazard"]) == (weather["risk_pct"], "flood")
    assert len(dashboard["ds_markers"]) == 12 and dashboard["risk_summary"]["all_known"]
    others = [m for m in dashboard["ds_markers"] if m["ds_id"] != "KAL-BUL"]
    assert all(m["registered_farmers"] is None for m in others)


def test_automatic_alert_is_dry_run_scoped_and_never_repeated(api, monkeypatch):
    from backend import auto_alerts, risk, sms

    def provider_forbidden():
        raise AssertionError("dry run must not build a provider client")

    monkeypatch.setattr(sms, "_twilio_client_factory", provider_forbidden)
    _officer()
    _farmer()
    _farmer("+94771800011", "KAL-AGA")          # another division: no officer
    first = auto_alerts.run_cycle(send=True)
    sent = [d for d in first["dispatches"] if d.get("dispatch_id")]
    assert len(sent) == 1 and sent[0]["ds_id"] == "KAL-BUL"
    assert sent[0]["dry_run"] is True and sent[0]["recipient_count"] == 1
    assert {d["outcome"] for d in first["dispatches"] if d["ds_id"] != "KAL-BUL"} <= {
        "no_officer_for_division"}
    again = auto_alerts.run_cycle(send=True)
    assert [d["outcome"] for d in again["dispatches"] if d["ds_id"] == "KAL-BUL"] == [
        "already_alerted_for_this_forecast"]
    rows = _db("SELECT message, ds_id, auto_event_key FROM sms_log")
    assert len(rows) == 1 and rows[0]["auto_event_key"].startswith("KAL-BUL:1:flood:")
    assert not re.search(r"(?i)\bmm\b|reply|%", rows[0]["message"])
    assert risk.assess("KAL-BUL").status == "computed"


def test_manual_cooldown_still_applies_to_the_automatic_alert(api):
    client, _ = api
    from backend import auto_alerts

    _, officer = _officer()
    _farmer()
    body = {"message": "TEST ONLY", "lang": "en"}
    assert client.post("/api/alerts/send", json=body, headers=officer).status_code == 200
    result = auto_alerts.run_cycle(send=True)
    assert [d["outcome"] for d in result["dispatches"] if d["ds_id"] == "KAL-BUL"] == ["cooldown_active"]


@pytest.mark.parametrize("hazard", ["flood", "heavy_rain", "drought"])
@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_alert_text_is_sendable_and_asks_for_no_reply(hazard, lang):
    from backend import risk, risk_alerts

    assessment = risk.RiskAssessment("KAL-BUL", "computed", 90, hazard, 72)
    text, info = risk_alerts.message(assessment, lang)
    assert info["segments"] <= 2
    assert not re.search(r"(?i)\bmm\b|reply|පිළිතුරු|பதில்|\d+\s*%", text)


def test_archive_requests_are_bounded_and_survive_a_restart(api, monkeypatch):
    import time as clock

    from backend import risk, weather_service as ws

    inner = ws._http_get
    lock, active, peak, calls = threading.Lock(), [0], [0], [0]

    def counting(url, params):
        if "archive" not in url:
            return inner(url, params)
        with lock:
            calls[0] += 1
            active[0] += 1
            peak[0] = max(peak[0], active[0])
        clock.sleep(0.02)
        try:
            return inner(url, params)
        finally:
            with lock:
                active[0] -= 1

    monkeypatch.setattr(ws, "_http_get", counting)
    assert all(a.status == "computed" for a in risk.assess_all().values())
    assert peak[0] <= 2 and calls[0] == 12
    ws.clear_caches()                      # same effect as a process restart
    assert all(a.status == "computed" for a in risk.assess_all().values())
    assert calls[0] == 12


# ---------------------------------------------------------------------------
# C. Daily tasks and impact credit
# ---------------------------------------------------------------------------

def _clock(monkeypatch, moment):
    from backend import tasks

    monkeypatch.setattr(tasks, "utc_now", lambda: moment)


def _tasks(client, auth, plot):
    response = client.get(f"/api/todos/{plot}?lang=en", headers=auth)
    assert response.status_code == 200, response.text
    return response.json()["data"]["tasks"]


def _complete(client, auth, body, key=None):
    headers = {**auth, **({"Idempotency-Key": key} if key else {})}
    return client.post("/api/todo-complete", json=body, headers=headers)


def test_one_credit_per_plot_action_per_utc_day(api, monkeypatch):
    client, _ = api
    uid, auth, plot = _farmer(acres=2.0)
    before_midnight = datetime(2026, 12, 8, 23, 59, 59, tzinfo=timezone.utc)
    _clock(monkeypatch, before_midnight)
    day_one = _tasks(client, auth, plot)
    assert {t["task_date"] for t in day_one} == {"2026-12-08"}
    assert [t["task_id"] for t in _tasks(client, auth, plot)] == [t["task_id"] for t in day_one]
    first, other = day_one[0]["task_id"], day_one[1]["task_id"]
    done = _complete(client, auth, {"todo_id": first, "plot_id": plot}, "key-day-one-a")
    assert done.status_code == 200 and done.json()["data"]["already_completed"] is False
    replay = _complete(client, auth, {"task_id": first}, "a-different-key")
    assert replay.json()["data"]["already_completed"] is True

    _clock(monkeypatch, before_midnight + timedelta(seconds=1))
    # An open task from yesterday is not creditable; a completed one only replays.
    assert _complete(client, auth, {"task_id": other}).status_code == 409
    assert _complete(client, auth, {"task_id": first}).json()["data"]["already_completed"] is True
    day_two = _tasks(client, auth, plot)
    assert {t["task_id"] for t in day_two}.isdisjoint({first, other})
    assert _complete(client, auth, {"task_id": day_two[0]["task_id"]}).status_code == 200

    rows = _db("SELECT action, acres, credit_date FROM todo_log WHERE user_id = ? ORDER BY id", (uid,))
    assert [(r["acres"], r["credit_date"]) for r in rows] == [(2.0, "2026-12-08"), (2.0, "2026-12-09")]
    total = client.get("/api/impact/me", headers=auth).json()["data"]["total_impact"]
    assert total["emissions_avoided_kg_co2e"] == 184.8       # 4 acre-actions x 46.2


def test_completion_identifier_and_ownership_rules(api):
    client, _ = api
    _, auth, plot = _farmer()
    _, intruder, other_plot = _farmer("+94771800012")
    one, two = [t["task_id"] for t in _tasks(client, auth, plot)]
    assert _complete(client, auth, {"task_id": one, "todo_id": two}).status_code == 422
    assert _complete(client, auth, {}).status_code == 422
    assert _complete(client, auth, {"task_id": one, "plot_id": other_plot}).status_code == 409
    assert _complete(client, auth, {"task_id": one, "acres": 999}).status_code == 422
    assert _complete(client, auth, {"task_id": one, "action": "x"}).status_code == 422
    assert _complete(client, intruder, {"task_id": one}).status_code == 404
    assert _db("SELECT COUNT(*) AS n FROM todo_log")[0]["n"] == 0
    assert _complete(client, auth, {"task_id": one}, "shared-key-1").status_code == 200
    assert _complete(client, auth, {"task_id": two}, "shared-key-1").status_code == 409
    assert _db("SELECT COUNT(*) AS n FROM todo_log")[0]["n"] == 1


def test_concurrent_completions_credit_once(api):
    client, _ = api
    uid, auth, plot = _farmer()
    task_id = _tasks(client, auth, plot)[0]["task_id"]
    results = []
    threads = [threading.Thread(target=lambda i=i: results.append(
        _complete(client, auth, {"task_id": task_id}, f"concurrent-key-{i}")))
        for i in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(r.status_code for r in results) == [200] * 6
    assert sum(not r.json()["data"]["already_completed"] for r in results) == 1
    assert _db("SELECT COUNT(*) AS n FROM todo_log WHERE user_id = ?", (uid,))[0]["n"] == 1


def test_migration_018_preserves_history_and_dates_it(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    from backend import db

    full = list(db.MIGRATIONS)
    monkeypatch.setattr(db, "MIGRATIONS", [m for m in full if not m[0].startswith("018")])
    conn = db.get_connection()
    db.init_schema(conn)
    conn.execute("INSERT INTO users (phone, role, ds_id, pw_hash) VALUES ('+94771800020','farmer','KAL-BUL','x')")
    conn.execute("INSERT INTO plots (user_id, name, crop_id, acres, ds_id) VALUES (1,'p','paddy',1,'KAL-BUL')")
    conn.execute(
        "INSERT INTO issued_tasks (user_id, plot_id, ds_id, action, ruleset_version, issued_at, status, completed_at) "
        "VALUES (1,1,'KAL-BUL','skip_irrigation','v','2026-12-06T10:00:00Z','completed','2026-12-07T01:00:00Z')")
    conn.execute(
        "INSERT INTO todo_log (user_id, ds_id, action, acres, completed_at, plot_id, issued_task_id) "
        "VALUES (1,'KAL-BUL','skip_irrigation',1,'2026-12-07T01:00:00Z',1,1)")
    conn.execute(
        "INSERT INTO todo_log (user_id, ds_id, action, acres, completed_at) "
        "VALUES (1,'KAL-BUL','legacy',1,'2026-12-01T01:00:00Z')")
    conn.commit()
    monkeypatch.setattr(db, "MIGRATIONS", full)
    db.init_schema(conn)
    db.init_schema(conn)   # idempotent
    assert [r["credit_date"] for r in conn.execute("SELECT credit_date FROM todo_log ORDER BY id")] == [
        "2026-12-07", None]
    assert conn.execute("SELECT task_date FROM issued_tasks").fetchone()[0] == "2026-12-07"
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO todo_log (user_id, ds_id, action, acres, plot_id, credit_date) "
            "VALUES (1,'KAL-BUL','skip_irrigation',1,1,'2026-12-07')")
    conn.close()


# ---------------------------------------------------------------------------
# D. Consent and test-recipient restrictions
# ---------------------------------------------------------------------------

def test_registration_records_consent_but_never_ownership(api):
    client, _ = api
    base = {"password": "NovaFarmer#2026", "ds_id": "KAL-BUL"}
    yes = client.post("/api/auth/farmer-register", json={**base, "phone": "0771800031", "sms_consent": True})
    no = client.post("/api/auth/farmer-register", json={**base, "phone": "0771800032"})
    text = client.post("/api/auth/farmer-register", json={**base, "phone": "0771800033", "sms_consent": "true"})
    assert (yes.status_code, no.status_code, text.status_code) == (201, 201, 422)
    assert yes.json()["data"]["sms_consent"] is True and yes.json()["data"]["phone_verified"] is False
    rows = _db("SELECT phone, sms_consent_at, phone_verified_at FROM users ORDER BY phone")
    assert [bool(r["sms_consent_at"]) for r in rows] == [True, False]
    assert all(r["phone_verified_at"] is None for r in rows)
    from backend import sms

    full = _db("SELECT * FROM users WHERE phone = '+94771800031'")[0]
    assert sms.recipient_eligibility(full) == (False, "phone_ownership_unverified")


def test_test_recipients_are_limited_to_two_kalutara_and_one_anuradhapura(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    from backend import manage

    def enroll(phone, ds_id, evidence="owner confirmed in person"):
        return manage.main(["enroll-test-recipient", "--confirm-consent", "--phone", phone,
                            "--ds", ds_id, "--evidence", evidence])

    assert enroll("0771800041", "KAL-BUL", evidence="ok") == 2       # too thin
    assert enroll("0771800041", "KAL-BUL") == 0
    assert enroll("0771800042", "KAL-AGA") == 0
    assert enroll("0771800043", "KAL-BUL") == 2
    assert enroll("0771800044", "ANU-NUW") == 0
    assert enroll("0771800045", "ANU-KEK") == 2
    assert enroll("0771800046", "NUE-NUE") == 2
    assert enroll("0771800041", "KAL-BUL") == 0                      # re-enrolment
    assert _db("SELECT COUNT(*) AS n FROM users")[0]["n"] == 3


# ---------------------------------------------------------------------------
# E. Rescue plans
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("lang", ["si", "ta", "en"])
def test_rescue_plan_matches_computed_hazard_and_strips_reply_text(api, lang):
    client, _ = api
    _, auth, _ = _farmer()
    response = client.get(f"/api/rescue-plan/KAL-BUL?lang={lang}", headers=auth)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert (data["hazard_applied"], data["hazard_source"], data["crops"]) == ("flood", "computed_risk", ["paddy"])
    assert data["plans"][0]["plan_id"] == "rp_flood_paddy"
    assert data["guidance"]["expert_certified"] is False
    assert data["guidance"]["dataset_review_status"] == "needs_expert_review"
    assert data["risk_alert"]["headline"]
    blob = str(data["plans"]) + str(data["risk_alert"])
    assert not re.search(r"(?i)reply\s*[12]|2 ලෙස පිළිතුරු|2 என பதிலளி|sms_template", blob)


def test_rescue_plan_scope_validation_and_unknown_risk(api):
    client, weather = api
    _, auth, _ = _farmer()
    assert client.get("/api/rescue-plan/KAL-BUL").status_code == 401
    assert client.get("/api/rescue-plan/ANU-NUW", headers=auth).status_code == 403
    assert client.get("/api/rescue-plan/XXX-XXX", headers=auth).status_code == 404
    assert client.get("/api/rescue-plan/KAL-BUL?crop=mango", headers=auth).status_code == 422
    assert client.get("/api/rescue-plan/KAL-BUL?lang=fr", headers=auth).status_code == 422
    import httpx
    from backend import weather_service

    weather["forecast"] = httpx.ConnectError("down")
    weather_service.clear_caches()
    data = client.get("/api/rescue-plan/KAL-BUL?lang=en", headers=auth).json()["data"]
    assert data["actual_risk_available"] is False and data["risk"]["risk_pct"] is None
    assert data["hazard_source"] == "general_preparedness" and data["risk_alert"] is None
    assert data["plans"]


# ---------------------------------------------------------------------------
# F. Cache mode cannot reach an AI provider
# ---------------------------------------------------------------------------

def test_cache_mode_never_constructs_a_provider_client(tmp_path, monkeypatch):
    ai_path = os.getenv("NOVA_AI_TEST_PATH")
    if not ai_path:
        pytest.skip("set NOVA_AI_TEST_PATH to run against the real nova_ai package")
    genai = pytest.importorskip("google.genai")
    reload_backend(monkeypatch, tmp_path, NOVA_AI_PATH=ai_path, AI_MODE="cache",
                   NOVA_DATA_DIR=os.environ["NOVA_AI_TEST_DATA"])

    def forbidden(*_a, **_k):
        raise AssertionError("cache mode must not create a provider client")

    monkeypatch.setattr(genai, "Client", forbidden)
    from backend import ai_adapter

    explored = ai_adapter.explore_crop("an unrecorded crop", "KAL-BUL", "en")
    triaged = ai_adapter.triage({"description": "unrecorded text 91827", "ds_id": "KAL-BUL"})
    explained = ai_adapter.explain_risk({"ds_id": "KAL-BUL", "risk_pct": 91, "eta_hours": 7,
                                         "hazard": "flood", "crops": ["paddy"], "lang": "en",
                                         "risk_level": "red"})
    assert explored and triaged and explained["headline"]
