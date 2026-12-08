"""DEV-009: remaining backend development -- risk boundary, crop balance, rescue
plans, flood simulation, dashboard completion, damage-report retrieval, spray
window route, automatic-alert evaluation and the shared dataset loader.

Sections
  A. Risk boundary (WP-02)
  B. Automatic-alert evaluation (WP-05A)
  C. Crop balance and salvage (WP-03)
  D. Rescue plans (WP-07)
  E. Flood simulation (WP-06)
  F. Officer dashboard (WP-04)
  G. Damage report retrieval (WP-04 / WP-08)
  H. Spray-window route (WP-08)
  I. Migration 015 and dataset loader
  J. Pinned M4 integration (real data, executed when NOVA_AI_TEST_DATA is set)
"""

from __future__ import annotations

import json
import os
import random
import shutil
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, make_sms_eligible, reload_backend, seed_user

NOW = datetime(2026, 12, 8, 6, 0, tzinfo=timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


@pytest.fixture
def env(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    return tmp_path


@pytest.fixture
def client(env):
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        yield c


def _write(tmp_path: Path, name: str, document) -> None:
    (tmp_path / "data" / name).write_text(json.dumps(document, ensure_ascii=False), encoding="utf-8")


def _pinned_m4() -> Path:
    source = os.getenv("NOVA_AI_TEST_DATA")
    if not source or not Path(source).is_dir():
        pytest.skip("set NOVA_AI_TEST_DATA to the pinned M4 data directory")
    return Path(source)


def _copy_m4(tmp_path: Path, *names: str) -> None:
    source = _pinned_m4()
    for name in names:
        shutil.copy(source / name, tmp_path / "data" / name)


# ===========================================================================
# A. Risk boundary
# ===========================================================================

@pytest.mark.parametrize("pct,eta,hazard", [
    (0, 0, "flood"), (100, 72, "heavy_rain"), (92.0, 6.0, "drought"),
])
def test_valid_risk_values_are_accepted(env, pct, eta, hazard):
    from backend import risk

    assert risk.validate_risk_values(pct, eta, hazard) == (int(pct), int(eta), hazard)


@pytest.mark.parametrize("pct,eta,hazard", [
    (True, 6, "flood"),            # bool is not a percentage
    ("92", 6, "flood"),            # string is not coerced
    (92.5, 6, "flood"),            # non-integral is not rounded
    (float("nan"), 6, "flood"),
    (float("inf"), 6, "flood"),
    (-1, 6, "flood"),
    (101, 6, "flood"),             # not clamped to 100
    (92, 73, "flood"),             # ETA beyond the 72h forecast
    (92, -1, "flood"),
    (92, 6, "landslide"),          # not in M4's hazard vocabulary
    (92, 6, None),
    (None, 6, "flood"),
])
def test_invalid_risk_values_are_rejected_not_coerced(env, pct, eta, hazard):
    from backend import risk

    with pytest.raises(risk.InvalidRiskValue):
        risk.validate_risk_values(pct, eta, hazard)


@pytest.mark.parametrize("pct,level", [(0, "green"), (39, "green"), (40, "yellow"),
                                       (79, "yellow"), (80, "red"), (100, "red")])
def test_risk_level_follows_the_approved_bands_exactly(env, pct, level):
    from backend import risk

    assert risk.simulated("KAL-BUL", pct, 6, "flood", scenario_id="s1").risk_level == level


def test_every_division_without_weather_is_unavailable_never_green(env):
    from backend import risk

    assessments = risk.assess_all()
    assert sorted(assessments) == sorted(__import__("backend.constants").constants.VALID_DS_IDS)
    for a in assessments.values():
        assert a.as_fields() == {"risk_pct": None, "risk_level": None, "hazard": None,
                                 "eta_hours": None, "risk_status": "unavailable"}
    summary = risk.summarize(assessments)
    assert summary["by_level"] == {"red": 0, "yellow": 0, "green": 0, "unknown": 12}
    assert summary["all_known"] is False and summary["max_risk_pct"] is None


def test_summary_of_a_mixed_picture_keeps_unknown_separate(env):
    from backend import risk

    items = [risk.simulated("KAL-BUL", 92, 6, "flood", scenario_id="s"),
             risk.simulated("KAL-AGA", 92, 8, "flood", scenario_id="s"),
             risk.simulated("ANU-NUW", 20, 30, "heavy_rain", scenario_id="s"),
             risk.unknown("NUE-NUE")]
    summary = risk.summarize(items)
    assert summary["by_level"] == {"red": 2, "yellow": 0, "green": 1, "unknown": 1}
    assert summary["highest_ds_ids"] == ["KAL-AGA", "KAL-BUL"]
    assert summary["all_known"] is False


def _computed(pct: int, at: datetime, ds_id: str = "KAL-BUL"):
    from backend import risk

    return risk.RiskAssessment(ds_id=ds_id, status=risk.STATUS_COMPUTED, risk_pct=pct,
                               hazard="flood", eta_hours=6, source="formula", assessed_at=_iso(at))


def test_freshness_window_is_six_hours_inclusive_with_bounded_skew(env):
    from backend import risk

    assert risk.is_fresh(_computed(90, NOW), NOW)
    assert risk.is_fresh(_computed(90, NOW - timedelta(hours=6)), NOW)
    assert not risk.is_fresh(_computed(90, NOW - timedelta(hours=6, seconds=1)), NOW)
    assert risk.is_fresh(_computed(90, NOW + timedelta(seconds=60)), NOW)
    assert not risk.is_fresh(_computed(90, NOW + timedelta(seconds=61)), NOW)
    assert not risk.is_fresh(risk.unknown("KAL-BUL"), NOW)


def test_explain_risk_boundary_refuses_everything_but_fresh_computed_risk(env):
    from backend import risk

    for refused in (risk.unknown("KAL-BUL"),
                    risk.simulated("KAL-BUL", 92, 6, "flood", scenario_id="s", at=NOW),
                    _computed(92, NOW - timedelta(hours=7))):
        with pytest.raises(risk.RiskUnavailable):
            risk.explain_risk_inputs(refused, ["paddy"], "si", NOW)
    with pytest.raises(risk.RiskUnavailable):
        risk.explain_risk_inputs(_computed(92, NOW), ["paddy"], "fr", NOW)
    kwargs = risk.explain_risk_inputs(_computed(92, NOW), ["paddy"], "ta", NOW)
    assert kwargs == {"ds_id": "KAL-BUL", "risk_pct": 92, "eta_hours": 6, "hazard": "flood",
                      "crops": ["paddy"], "lang": "ta", "risk_level": "red"}


# ===========================================================================
# B. Automatic-alert evaluation
# ===========================================================================

def test_auto_alert_reasons_follow_the_most_fundamental_refusal(env):
    from backend import auto_alerts, risk

    cases = [
        (risk.unknown("KAL-BUL"), False, "risk_unavailable"),
        (risk.unknown("KAL-BUL", risk.STATUS_STALE), False, "risk_assessment_stale"),
        (risk.simulated("KAL-BUL", 92, 6, "flood", scenario_id="s", at=NOW), False,
         "simulated_risk_never_dispatches"),
        (_computed(95, NOW - timedelta(hours=7)), False, "risk_assessment_stale"),
        (_computed(79, NOW), False, "below_auto_alert_threshold"),
        (_computed(80, NOW), True, "eligible"),
    ]
    for assessment, would, reason in cases:
        decision = auto_alerts.evaluate(assessment, NOW).as_dict()
        assert (decision["would_trigger"], decision["reason"]) == (would, reason)


def test_auto_alert_threshold_comes_from_configuration(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, RISK_SMS_THRESHOLD="90")
    from backend import auto_alerts

    assert auto_alerts.evaluate(_computed(85, NOW), NOW).reason == "below_auto_alert_threshold"
    assert auto_alerts.evaluate(_computed(90, NOW), NOW).would_trigger is True


def test_evaluation_only_cycle_never_calls_dispatch(env, monkeypatch):
    from backend import auto_alerts, sms

    def forbidden(*_a, **_k):
        raise AssertionError("evaluation without send must never dispatch")

    monkeypatch.setattr(sms, "dispatch", forbidden)
    red = {ds: _computed(95, NOW, ds) for ds in ("KAL-BUL", "KAL-AGA")}
    result = auto_alerts.run_cycle(lambda: red, NOW)
    assert result["status"] == "evaluated" and result["dispatches"] == []
    assert all(d["would_trigger"] for d in result["decisions"])


def test_default_cycle_reports_all_twelve_divisions_unavailable(env):
    from backend import auto_alerts

    result = auto_alerts.run_cycle(now=NOW, send=True)
    assert len(result["decisions"]) == 12
    assert {d["reason"] for d in result["decisions"]} == {"risk_unavailable"}
    assert result["dispatches"] == []


def test_overlapping_cycles_are_skipped_not_queued(env):
    from backend import auto_alerts

    assert auto_alerts._cycle_lock.acquire()
    try:
        assert auto_alerts.run_cycle(now=NOW)["status"] == "skipped_overlap"
    finally:
        auto_alerts._cycle_lock.release()
    assert auto_alerts.run_cycle(now=NOW)["status"] == "evaluated"


def test_failed_assessment_source_fails_the_cycle_closed(env):
    from backend import auto_alerts

    def broken():
        raise RuntimeError("provider down")

    result = auto_alerts.run_cycle(broken, NOW)
    assert result == {"status": "assessment_failed", "error": "RuntimeError",
                      "decisions": [], "dispatches": []}


# ===========================================================================
# C. Crop balance and salvage
# ===========================================================================

def _sd_entry(ds_id, crop_id, acres, yld, demand, **extra):
    return {"ds_id": ds_id, "crop_id": crop_id, "cultivated_acres": acres,
            "yield_kg_per_acre": yld, "demand_kg": demand, **extra}


def _sd_document(entries, **top):
    return {"demo_data": True, "meta": {"version": "test", "demo_data": True,
                                        "disclaimer": "illustrative"},
            "entries": entries, **top}


@pytest.mark.parametrize("balance,demand,expected", [
    (2001, 10000, "surplus"),       # just above +20 %
    (2000, 10000, "balanced"),      # exactly +20 % does not trigger
    (1000, 10000, "balanced"),
    (-1000, 10000, "deficit"),      # exactly -10 %
    (999, 10000, "balanced"),
    (-999, 10000, "balanced"),
    (0, 10000, "balanced"),
    (500, 0, "undefined_zero_demand"),
    (0, 0, "undefined_zero_demand"),
])
def test_classification_boundaries_are_exact(env, balance, demand, expected):
    from backend import crop_balance

    assert crop_balance.classify(balance, demand) == expected


@pytest.mark.parametrize("bad", [
    {"cultivated_acres": True},
    {"cultivated_acres": -1},
    {"demand_kg": "100"},
    {"yield_kg_per_acre": float("nan")},
    {"ds_id": "COL-COL"},
    {"crop_id": "mango"},
    {"unit": "t"},
])
def test_invalid_supply_demand_entries_reject_the_whole_dataset(env, bad):
    from backend import crop_balance
    from backend.datasets import DatasetUnavailable

    entry = {**_sd_entry("KAL-BUL", "paddy", 10, 1000, 5000), **bad}
    with pytest.raises(DatasetUnavailable):
        crop_balance.parse_entries(_sd_document([entry]), frozenset({"paddy"}))


def test_duplicate_and_empty_supply_demand_datasets_are_rejected(env):
    from backend import crop_balance
    from backend.datasets import DatasetUnavailable

    dup = [_sd_entry("KAL-BUL", "paddy", 1, 1, 1)] * 2
    for document in (_sd_document(dup), _sd_document([]), {"entries": "x"}, []):
        with pytest.raises(DatasetUnavailable):
            crop_balance.parse_entries(document, frozenset({"paddy"}))


def _coords():
    from backend.weather_service import ds_catalog

    return ds_catalog()[0]


def _entries(rows):
    from backend import crop_balance

    return crop_balance.parse_entries(_sd_document(rows), frozenset({"paddy", "chilli"}))


def test_salvage_never_exceeds_surplus_or_deficit_and_never_mixes_crops(env):
    from backend import crop_balance

    entries = _entries([
        _sd_entry("ANU-KEK", "paddy", 100, 1000, 50000),   # +50000 surplus
        _sd_entry("ANU-THA", "paddy", 30, 1000, 20000),    # +10000 surplus
        _sd_entry("KAL-BUL", "paddy", 10, 1000, 60000),    # -50000 deficit
        _sd_entry("KAL-AGA", "paddy", 10, 1000, 40000),    # -30000 deficit
        _sd_entry("NUE-NUE", "chilli", 1, 1000, 9000),     # chilli deficit, no chilli surplus
    ])
    result = crop_balance.allocate(entries, _coords())
    out: dict = {}
    into: dict = {}
    for t in result["transfers"]:
        assert t["crop_id"] == "paddy" and t["qty_kg"] > 0
        out[t["from_ds_id"]] = out.get(t["from_ds_id"], 0) + t["qty_kg"]
        into[t["to_ds_id"]] = into.get(t["to_ds_id"], 0) + t["qty_kg"]
    assert out == {"ANU-KEK": 50000, "ANU-THA": 10000}          # all surplus, never more
    assert into["KAL-BUL"] <= 50000 and into["KAL-AGA"] <= 30000
    assert sum(into.values()) == 60000
    unmet = {(u["crop_id"], u["ds_id"]): u["qty_kg"] for u in result["unmet_deficits"]}
    assert unmet[("chilli", "NUE-NUE")] == 8000
    assert sum(v for (c, _), v in unmet.items() if c == "paddy") == 20000
    assert result["unallocated_surplus"] == []


def test_salvage_is_deterministic_regardless_of_input_order(env):
    from backend import crop_balance

    rows = [_sd_entry("ANU-KEK", "paddy", 100, 1000, 50000),
            _sd_entry("ANU-THA", "paddy", 100, 1000, 50000),
            _sd_entry("ANU-NUW", "paddy", 100, 1000, 50000),
            _sd_entry("KAL-BUL", "paddy", 10, 1000, 70000),
            _sd_entry("KAL-BER", "paddy", 10, 1000, 70000),
            _sd_entry("NUE-KOT", "paddy", 10, 1000, 70000)]
    baseline = crop_balance.allocate(_entries(rows), _coords())
    for seed in range(5):
        shuffled = rows[:]
        random.Random(seed).shuffle(shuffled)
        assert crop_balance.allocate(_entries(shuffled), _coords()) == baseline


def test_zero_demand_rows_are_excluded_from_matching(env):
    from backend import crop_balance

    entries = _entries([_sd_entry("ANU-KEK", "paddy", 100, 1000, 0),
                        _sd_entry("KAL-BUL", "paddy", 10, 1000, 60000)])
    result = crop_balance.allocate(entries, _coords())
    assert result["transfers"] == []
    assert entries[0].status == "undefined_zero_demand"


def test_haversine_matches_a_known_distance(env):
    from backend import crop_balance

    # Colombo Fort -> Kandy is ~94 km in a straight line.
    assert 93 < crop_balance.haversine_km(6.9344, 79.8428, 7.2906, 80.6337) < 96


def test_supply_demand_route_roles_labels_and_unavailability(client, env):
    officer = seed_user("+94771230001", "officer", "KAL-BUL")
    farmer = seed_user("+94771230002", "farmer", "KAL-BUL")
    assert client.get("/api/officer/supply-demand").status_code == 401
    assert client.get("/api/officer/supply-demand",
                      headers=bearer(farmer, "farmer", "KAL-BUL")).status_code == 403
    missing = client.get("/api/officer/supply-demand", headers=bearer(officer, "officer", "KAL-BUL"))
    assert missing.status_code == 503 and missing.json()["error"]["code"] == "SERVICE_UNAVAILABLE"

    _write(env, "supply_demand.json", _sd_document([
        _sd_entry("ANU-KEK", "paddy", 100, 1000, 50000),
        _sd_entry("KAL-BUL", "paddy", 10, 1000, 30000),
    ]))
    r = client.get("/api/officer/supply-demand", headers=bearer(officer, "officer", "KAL-BUL"))
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["demo_data"] is True
    assert data["salvage"]["allocation_status"] == "proposed_pending_approval"
    assert data["provenance"]["classification_status"] == "proposed_pending_approval"
    assert "not_road_distance" in data["provenance"]["distance_basis"]
    assert data["salvage"]["transfers"][0]["involves_jurisdiction"] is True
    assert {e["ds_id"]: e["in_jurisdiction"] for e in data["entries"]} == {
        "ANU-KEK": False, "KAL-BUL": True}
    assert data["salvage"]["matches_dataset_suggestions"] is None   # file has none


# ===========================================================================
# D. Rescue plans
# ===========================================================================

def _plan(**over):
    langs = ("si", "ta", "en")
    plan = {
        "plan_id": "rp_test_flood", "hazard": "flood", "applies_to_hazards": ["flood", "heavy_rain"],
        "crop_ids": ["paddy"], "disease_ids": [],
        "trigger": {"min_risk_pct": 80, "max_eta_hours": 72, "auto_sms": True},
        **{f"title_{l}": f"title {l}" for l in langs},
        "timeline": [{"phase": p, "offset_hours": o, **{f"text_{l}": f"{p} {l}" for l in langs}}
                     for p, o in (("t_minus_72h", -72), ("during", 0), ("after", 24))],
        "fallback_alert": {l: {"headline": "h", "action_steps": ["a", "b", "c"],
                               "sms_template": "Flood risk {risk_pct}% in {eta_hours}h. Reply 1=done"}
                           for l in langs},
    }
    plan.update(over)
    return plan


def _plans_doc(*plans, review="needs_expert_review"):
    return {"demo_data": True, "meta": {"version": "t", "review_status": review,
                                        "assumed_keys": "proposed"}, "plans": list(plans)}


def test_valid_rescue_plans_load_but_unreviewed_plans_are_not_publishable(env):
    from backend import rescue_plans

    _write(env, "rescue_plans.json", _plans_doc(_plan()))
    plans, review = rescue_plans.load_plans()
    assert [p["plan_id"] for p in plans] == ["rp_test_flood"]
    assert review["publishable"] is False and review["keys_status"] == "proposed"
    _write(env, "rescue_plans.json", _plans_doc(_plan(), review="approved"))
    assert rescue_plans.load_plans()[1]["publishable"] is True


def _alert_with(template):
    return {l: {"headline": "h", "action_steps": ["a", "b", "c"], "sms_template": template}
            for l in ("si", "ta", "en")}


@pytest.mark.parametrize("over", [
    {"hazard": "landslide"},
    {"applies_to_hazards": ["drought"]},              # must include its own hazard
    {"crop_ids": ["mango"]},
    {"crop_ids": []},
    {"trigger": {"min_risk_pct": 80, "max_eta_hours": 72, "auto_sms": "yes"}},
    {"title_ta": "  "},
    {"timeline": []},
    {"fallback_alert": _alert_with("Rain {rain_mm} expected")},          # unknown placeholder
    {"fallback_alert": _alert_with("Rain of 40 mm expected {risk_pct}%")},  # raw mm
    {"fallback_alert": _alert_with("x" * 400 + " {risk_pct}")},           # > 2 segments
    {"fallback_alert": {l: {"headline": "h", "action_steps": ["a", "b"],
                            "sms_template": "{risk_pct}"} for l in ("si", "ta", "en")}},
])
def test_any_malformed_plan_rejects_the_whole_rescue_dataset(env, over):
    from backend import rescue_plans
    from backend.datasets import DatasetUnavailable

    _write(env, "rescue_plans.json", _plans_doc(_plan(), _plan(plan_id="rp_other", **over)))
    with pytest.raises(DatasetUnavailable):
        rescue_plans.load_plans()


def test_out_of_order_timeline_and_duplicate_ids_are_rejected(env):
    from backend import rescue_plans
    from backend.datasets import DatasetUnavailable

    reversed_timeline = list(reversed(_plan()["timeline"]))
    for doc in (_plans_doc(_plan(timeline=reversed_timeline)), _plans_doc(_plan(), _plan())):
        _write(env, "rescue_plans.json", doc)
        with pytest.raises(DatasetUnavailable):
            rescue_plans.load_plans()


def test_a_template_may_omit_eta_because_disease_has_no_arrival_time(env):
    from backend import rescue_plans

    _write(env, "rescue_plans.json",
           _plans_doc(_plan(fallback_alert=_alert_with("Disease risk {risk_pct}%. Reply 1=done"))))
    assert len(rescue_plans.load_plans()[0]) == 1


def test_matching_prefers_the_primary_hazard_and_localize_never_falls_back(env):
    from backend import rescue_plans

    plans = [_plan(plan_id="rp_b_rain", hazard="heavy_rain", applies_to_hazards=["heavy_rain", "flood"]),
             _plan(plan_id="rp_a_flood")]
    assert [p["plan_id"] for p in rescue_plans.match(plans, "flood", "paddy")] == [
        "rp_a_flood", "rp_b_rain"]
    assert rescue_plans.match(plans, "flood", "tomato") == []
    with pytest.raises(ValueError):
        rescue_plans.match(plans, "landslide", "paddy")
    assert rescue_plans.localize(plans[1], "si")["timeline"][0]["text"] == "t_minus_72h si"
    with pytest.raises(ValueError):
        rescue_plans.localize(plans[1], "fr")


# ===========================================================================
# E. Flood simulation
# ===========================================================================

def _scenario(**over):
    doc = {
        "demo_data": True, "meta": {"version": "t", "demo_data": True},
        "scenario_id": "kalutara_flood_test", "hazard": "flood",
        "title_en": "Flood (demo)", "title_si": "ගංවතුර", "title_ta": "வெள்ளம்",
        "affected_ds_ids": ["KAL-BUL", "KAL-AGA"],
        "ds_risks": [
            {"ds_id": "KAL-BUL", "hazard": "flood", "risk_pct": 92, "risk_level": "red",
             "eta_hours": 6, "rescue_plan_id": "rp_test_flood"},
            {"ds_id": "KAL-AGA", "hazard": "flood", "risk_pct": 88, "risk_level": "red",
             "eta_hours": 8, "rescue_plan_id": "rp_test_flood"},
        ],
        "officer_dispatches": [
            {"ds_id": "KAL-BUL", "officer_code": "AGRI-KAL-BUL-2026",
             "request": {"message": "Flood risk 92% in 6h. Clear drains. Reply 1=done, 2=damage",
                         "lang": "en"},
             "expected_recipient_farmer_ids": [1, 16]},
            {"ds_id": "KAL-AGA", "officer_code": "AGRI-KAL-AGA-2026",
             "request": {"message": "Flood risk 88% in 8h. Clear drains.", "lang": "en"}},
        ],
        "sms_alerts": [{"farmer_id": 1, "phone": "+94700000001"}],
    }
    doc.update(over)
    return doc


def _demo_officer(ds_id="KAL-BUL", phone="+94771239001", is_demo=1):
    uid = seed_user(phone, "officer", ds_id, is_demo=is_demo)
    return uid, bearer(uid, "officer", ds_id)


def _table_counts() -> dict:
    from backend.db import get_connection

    conn = get_connection()
    try:
        return {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                for t in ("users", "plots", "issued_tasks", "todo_log", "damage_reports", "sms_log")}
    finally:
        conn.close()


def test_simulation_requires_demo_mode(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="0")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        uid = seed_user("+94771239002", "officer", "KAL-BUL", is_demo=0)
        for path in ("/api/demo/simulate-flood", "/api/demo/reset"):
            r = c.post(path, headers=bearer(uid, "officer", "KAL-BUL"))
            assert r.status_code == 503, path


def test_simulation_rejects_farmers_production_officers_and_anonymous_callers(client, env):
    _write(env, "flood_scenario.json", _scenario())
    farmer = seed_user("+94771239003", "farmer", "KAL-BUL")
    _, production = _demo_officer(phone="+94771239004", is_demo=0)
    for path in ("/api/demo/simulate-flood", "/api/demo/reset"):
        assert client.post(path).status_code == 401
        assert client.post(path, headers=bearer(farmer, "farmer", "KAL-BUL")).status_code == 403
        r = client.post(path, headers=production)
        assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN_ROLE"


def test_simulation_response_is_labelled_scoped_and_carries_no_credentials(client, env):
    _write(env, "flood_scenario.json", _scenario())
    _, kal = _demo_officer()
    _, anu = _demo_officer("ANU-NUW", "+94771239005")
    r = client.post("/api/demo/simulate-flood", headers=kal)
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["is_simulation"] is True and data["real_sms_possible"] is False
    assert data["automatic_dispatch"] is False and data["dispatch_mode"] == "officer_manual_send_per_ds"
    assert [d["risk_status"] for d in data["ds_risks"]] == ["simulated", "simulated"]
    assert {d["ds_id"]: d["risk_level"] for d in data["ds_risks"]} == {"KAL-AGA": "red", "KAL-BUL": "red"}
    assert data["own_ds_prefilled_alert"]["message"].startswith("Flood risk 92%")
    raw = r.text
    assert "AGRI-KAL" not in raw and "+947000" not in raw and "expected_recipient" not in raw
    assert data["rescue_plans"]["status"] == "rescue_dataset_unavailable"

    other = client.post("/api/demo/simulate-flood", headers=anu).json()["data"]
    assert other["already_active"] is True and other["simulation_id"] == data["simulation_id"]
    assert other["own_ds_affected"] is False and other["own_ds_prefilled_alert"] is None


def test_simulation_start_is_idempotent_and_single_under_concurrency(client, env):
    _write(env, "flood_scenario.json", _scenario())
    _, headers = _demo_officer()
    barrier = threading.Barrier(6)
    results: list[int] = []

    def start():
        barrier.wait()
        results.append(client.post("/api/demo/simulate-flood", headers=headers)
                       .json()["data"]["simulation_id"])

    threads = [threading.Thread(target=start) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(set(results)) == 1
    from backend.db import get_connection

    conn = get_connection()
    try:
        assert conn.execute("SELECT COUNT(*) FROM demo_simulations").fetchone()[0] == 1
    finally:
        conn.close()


def test_reset_is_idempotent_and_erases_nothing_real(client, env):
    _write(env, "flood_scenario.json", _scenario())
    _, headers = _demo_officer()
    farmer = seed_user("+94771239006", "farmer", "KAL-BUL")
    fh = bearer(farmer, "farmer", "KAL-BUL")
    assert client.post("/api/damage-report", json={"description": "Bund breached"},
                       headers=fh).status_code == 201
    assert client.post("/api/demo/simulate-flood", headers=headers).status_code == 200
    assert client.post("/api/alerts/send", json={"message": "Clear drains now", "lang": "en"},
                       headers=headers).status_code == 200
    before = _table_counts()

    first = client.post("/api/demo/reset", headers=headers).json()["data"]
    assert first["reset"] is True and first["already_reset"] is False
    second = client.post("/api/demo/reset", headers=headers).json()["data"]
    assert second == {**second, "reset": False, "already_reset": True, "simulation_id": None}
    assert _table_counts() == before
    # The cooldown that the demo dispatch started still applies after reset.
    again = client.post("/api/alerts/send", json={"message": "Clear drains now", "lang": "en"},
                        headers=headers)
    assert again.status_code == 429
    # A new simulation can start after reset.
    restarted = client.post("/api/demo/simulate-flood", headers=headers).json()["data"]
    assert restarted["simulation_id"] != first["simulation_id"]


@pytest.mark.parametrize("over", [
    {"demo_data": False, "meta": {"version": "t"}},     # not labelled demo -> refused
    {"ds_risks": [{"ds_id": "KAL-BUL", "hazard": "flood", "risk_pct": 55, "risk_level": "red",
                   "eta_hours": 6}]},                     # colour contradicts the bands
    {"ds_risks": [{"ds_id": "KAL-BUL", "hazard": "flood", "risk_pct": "92", "eta_hours": 6}]},
    {"affected_ds_ids": ["KAL-BUL", "KAL-BUL"]},
    {"hazard": "tsunami"},
    {"scenario_id": "Bad Id!"},
    {"officer_dispatches": [{"ds_id": "KAL-BUL",
                             "request": {"message": "Expect 120 mm of rain", "lang": "en"}}]},
    {"officer_dispatches": [{"ds_id": "ANU-NUW", "request": {"message": "ok", "lang": "en"}}]},
])
def test_invalid_scenarios_are_refused_with_503(client, env, over):
    doc = _scenario(**over)
    if "ds_risks" in over:
        doc["affected_ds_ids"] = ["KAL-BUL"]
        doc["officer_dispatches"] = []
    _write(env, "flood_scenario.json", doc)
    _, headers = _demo_officer()
    r = client.post("/api/demo/simulate-flood", headers=headers)
    assert r.status_code == 503 and r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_a_simulated_event_cannot_produce_real_sms_under_any_flags(tmp_path, monkeypatch):
    from backend.tests.test_qa007_closure_dev008 import _RecordingClient

    reload_backend(monkeypatch, tmp_path, SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1",
                   TWILIO_ACCOUNT_SID="AC_test", TWILIO_AUTH_TOKEN="tok",
                   TWILIO_FROM_NUMBER="+10000000000")
    import backend.main as main_mod
    import backend.sms as sms

    recorder = _RecordingClient()
    monkeypatch.setattr(sms, "_twilio_client_factory", lambda: recorder)
    _write(tmp_path, "flood_scenario.json", _scenario())
    with TestClient(main_mod.app) as c:
        _, headers = _demo_officer()
        seed_user("+94771239007", "farmer", "KAL-BUL")
        make_sms_eligible("+94771239007")       # even a verified, consenting recipient
        prefill = c.post("/api/demo/simulate-flood", headers=headers).json()["data"][
            "own_ds_prefilled_alert"]
        r = c.post("/api/alerts/send", json={"message": prefill["message"], "lang": prefill["lang"]},
                   headers=headers)
    assert r.status_code == 200 and r.json()["data"]["dry_run"] is True
    assert recorder.attempts == []


# ===========================================================================
# F. Officer dashboard
# ===========================================================================

PRESERVED_DASHBOARD_KEYS = {
    "ds_id", "account_type", "registered_farmers", "damage_reports", "completed_tasks",
    "total_acres_protected", "total_impact", "excluded_invalid_tasks", "sms_history",
    "risk_pct", "risk_status",
}


def test_dashboard_keeps_every_published_key_and_adds_the_map(client, env):
    officer = seed_user("+94771240001", "officer", "KAL-BUL")
    seed_user("+94771240002", "farmer", "KAL-BUL")
    seed_user("+94771240003", "farmer", "ANU-NUW")
    data = client.get("/api/officer/dashboard", headers=bearer(officer, "officer", "KAL-BUL")).json()["data"]
    assert PRESERVED_DASHBOARD_KEYS <= set(data)
    assert data["risk_pct"] is None and data["risk_status"] == "unavailable"
    markers = {m["ds_id"]: m for m in data["ds_markers"]}
    assert len(markers) == 12
    assert markers["KAL-BUL"]["registered_farmers"] == 1 and markers["KAL-BUL"]["in_jurisdiction"]
    for ds_id, marker in markers.items():
        assert marker["risk_pct"] is None and marker["risk_level"] is None
        assert marker["simulated_risk"] is None
        if ds_id != "KAL-BUL":
            assert marker["registered_farmers"] is None and marker["officer_claimed"] is None
    assert data["risk_summary"]["by_level"]["unknown"] == 12
    assert data["risk_summary"]["by_level"]["green"] == 0
    assert data["simulation"] is None


def test_relief_queue_is_own_ds_own_class_oldest_first_and_untriaged(client, env):
    from backend.db import get_connection

    officer = seed_user("+94771240011", "officer", "KAL-BUL")
    mine = seed_user("+94771240012", "farmer", "KAL-BUL")
    other_ds = seed_user("+94771240013", "farmer", "KAL-AGA")
    other_class = seed_user("+94771240014", "farmer", "KAL-BUL", is_demo=0)
    conn = get_connection()
    try:
        with conn:
            for uid, ds, at in ((mine, "KAL-BUL", "2026-12-07T09:00:00Z"),
                                (mine, "KAL-BUL", "2026-12-07T08:00:00Z"),
                                (other_ds, "KAL-AGA", "2026-12-07T07:00:00Z"),
                                (other_class, "KAL-BUL", "2026-12-07T06:00:00Z")):
                conn.execute("INSERT INTO damage_reports (user_id, ds_id, description, reported_at) "
                             "VALUES (?, ?, 'flooded', ?)", (uid, ds, at))
    finally:
        conn.close()
    data = client.get("/api/officer/dashboard", headers=bearer(officer, "officer", "KAL-BUL")).json()["data"]
    queue = data["relief_queue"]
    assert [q["created_at"] for q in queue] == ["2026-12-07T08:00:00Z", "2026-12-07T09:00:00Z"]
    for item in queue:
        assert item["triage_priority"] is None and item["triage_reason"] is None
        assert item["assessment_status"] == "not_requested" and item["photo_path"] is None
        assert "phone" not in item and "user_id" not in item


def test_impact_totals_and_sms_stats_are_consistent_and_honest(client, env):
    from backend import tasks
    from backend.db import get_connection

    officer = seed_user("+94771240021", "officer", "KAL-BUL")
    farmer = seed_user("+94771240022", "farmer", "KAL-BUL")
    conn = get_connection()
    try:
        with conn:
            plot = conn.execute("INSERT INTO plots (user_id, name, crop_id, acres, ds_id) "
                                "VALUES (?, 'p', 'paddy', 2.5, 'KAL-BUL')", (farmer,)).lastrowid
        task = tasks.issue(conn, user_id=farmer, plot_id=plot, ds_id="KAL-BUL",
                           action="skip_irrigation")
        tasks.complete(conn, user_id=farmer, task_id=task["id"], idempotency_key=None)
    finally:
        conn.close()
    oh = bearer(officer, "officer", "KAL-BUL")
    assert client.post("/api/alerts/send", json={"message": "Clear drains", "lang": "en"},
                       headers=oh).status_code == 200
    data = client.get("/api/officer/dashboard", headers=oh).json()["data"]
    totals = data["impact_totals"]
    assert totals["actions_completed"] == 1 and totals["farmers_protected"] == 1
    assert totals["acres_protected"] == data["total_acres_protected"] == 2.5
    assert totals["co2e_kg"] == data["total_impact"]["emissions_avoided_kg_co2e"] == 115.5
    assert totals["water_l"] == 10000.0 and totals["money_rs"] == 11250.0
    stats = data["sms_stats"]
    assert (stats["total_dispatches"], stats["dry_run_dispatches"], stats["total_sent"]) == (1, 1, 0)
    assert stats["total_delivered"] is None and stats["total_replies"] is None
    assert stats["two_way_status"] == "not_enabled"
    assert stats["active_cooldowns"][0]["ds_id"] == "KAL-BUL"


def test_cooldown_reporting_matches_dispatch_when_cooldown_is_disabled(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, SMS_COOLDOWN_MIN="0")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        officer = seed_user("+94771240031", "officer", "KAL-BUL")
        oh = bearer(officer, "officer", "KAL-BUL")
        for _ in range(2):  # no cooldown: both dispatches accepted
            assert c.post("/api/alerts/send", json={"message": "Clear drains", "lang": "en"},
                          headers=oh).status_code == 200
        assert c.get("/api/officer/dashboard", headers=oh).json()["data"]["sms_stats"][
            "active_cooldowns"] == []


def test_dashboard_overlay_is_demo_only_separate_and_cleared_by_reset(client, env):
    _write(env, "flood_scenario.json", _scenario())
    _, demo = _demo_officer()
    _, production = _demo_officer("KAL-AGA", "+94771240041", is_demo=0)
    assert client.post("/api/demo/simulate-flood", headers=demo).status_code == 200

    data = client.get("/api/officer/dashboard", headers=demo).json()["data"]
    markers = {m["ds_id"]: m for m in data["ds_markers"]}
    assert markers["KAL-BUL"]["simulated_risk"]["risk_pct"] == 92
    assert markers["KAL-BUL"]["simulated_risk"]["is_simulated"] is True
    assert markers["KAL-BUL"]["risk_pct"] is None            # live field untouched
    assert markers["ANU-NUW"]["simulated_risk"] is None
    assert data["simulation"]["summary"]["by_level"]["red"] == 2

    prod = client.get("/api/officer/dashboard", headers=production).json()["data"]
    assert all(m["simulated_risk"] is None for m in prod["ds_markers"]) and prod["simulation"] is None

    client.post("/api/demo/reset", headers=demo)
    after = client.get("/api/officer/dashboard", headers=demo).json()["data"]
    assert all(m["simulated_risk"] is None for m in after["ds_markers"])


def test_public_weather_never_carries_simulated_risk(client, env, monkeypatch):
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "get_forecast",
                        lambda ds: ({"hourly_72h": [], "current": None, "daily": []}, "live", 0.0))
    monkeypatch.setattr(ws, "get_history", lambda ds, f: (None, "unavailable"))
    _write(env, "flood_scenario.json", _scenario())
    _, demo = _demo_officer()
    client.post("/api/demo/simulate-flood", headers=demo)
    data = client.get("/api/weather/KAL-BUL").json()["data"]
    assert data["risk_pct"] is None and data["risk_status"] == "unavailable"


# ===========================================================================
# G. Damage report retrieval
# ===========================================================================

def test_damage_report_is_visible_only_to_its_owner_and_same_ds_class_officers(client, env):
    owner = seed_user("+94771250001", "farmer", "KAL-BUL")
    stranger = seed_user("+94771250002", "farmer", "KAL-BUL")
    officer = seed_user("+94771250003", "officer", "KAL-BUL")
    other_ds = seed_user("+94771250004", "officer", "KAL-AGA")
    other_class = seed_user("+94771250005", "officer", "KAL-BUL", is_demo=0)
    created = client.post("/api/damage-report", headers=bearer(owner, "farmer", "KAL-BUL"),
                          json={"description": "Bund breached", "crop_id": "paddy",
                                "acres_affected": 2.5, "gn_name": "Delmella"}).json()["data"]
    rid = created["report_id"]
    url = f"/api/damage-report/{rid}"

    for headers in (bearer(owner, "farmer", "KAL-BUL"), bearer(officer, "officer", "KAL-BUL")):
        r = client.get(url, headers=headers)
        assert r.status_code == 200
        slip = r.json()["data"]["claim_slip"]
        assert slip["report_id"] == rid and slip["triage_priority"] is None
        assert slip["slip_status"] == "requires_officer_verification"
        assert "officer_code" not in slip and "AGRI-" not in r.text

    for headers in (bearer(stranger, "farmer", "KAL-BUL"), bearer(other_ds, "officer", "KAL-AGA"),
                    bearer(other_class, "officer", "KAL-BUL")):
        r = client.get(url, headers=headers)
        assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_FOUND"
    for missing in ("/api/damage-report/999999", "/api/damage-report/0"):
        assert client.get(missing, headers=bearer(owner, "farmer", "KAL-BUL")).status_code == 404
    assert client.get(url).status_code == 401
    assert client.get("/api/damage-report/abc",
                      headers=bearer(owner, "farmer", "KAL-BUL")).status_code == 422


# ===========================================================================
# H. Spray-window route
# ===========================================================================

def test_spray_window_route_is_the_same_projection_as_the_weather_payload(client, monkeypatch):
    import backend.weather_service as ws

    hourly_calls = []

    def fake_history(ds, f):
        hourly_calls.append(ds)
        return None, "unavailable"

    monkeypatch.setattr(ws, "get_forecast",
                        lambda ds: ({"hourly_72h": [], "current": None, "daily": []}, "cached", 42.0))
    monkeypatch.setattr(ws, "get_history", fake_history)
    full = client.get("/api/weather/KAL-BUL").json()["data"]
    calls_after_full = len(hourly_calls)
    window = client.get("/api/weather/KAL-BUL/spray-window").json()["data"]
    assert window["spray_window_48h"] == full["spray_window_48h"]
    assert window["source"] == "cached" and window["data_age_s"] == 42
    assert len(hourly_calls) == calls_after_full    # no history fetch for the window
    assert set(window) == {"ds_id", "source", "data_age_s", "timezone",
                           "forecast_coverage_hours", "spray_window_48h"}
    assert client.get("/api/weather/COL-COL/spray-window").status_code == 404


# ===========================================================================
# I. Migration 015 and dataset loader
# ===========================================================================

def test_migration_015_is_idempotent_and_enforces_one_active_simulation(env):
    from backend.db import get_connection, init_schema

    officer = seed_user("+94771260001", "officer", "KAL-BUL")
    conn = get_connection()
    try:
        init_schema(conn)
        init_schema(conn)
        assert conn.execute("SELECT COUNT(*) FROM schema_migrations WHERE name = "
                            "'015_demo_simulations'").fetchone()[0] == 1
        with conn:
            conn.execute("INSERT INTO demo_simulations (scenario_id, started_by) VALUES ('a', ?)",
                         (officer,))
        with pytest.raises(sqlite3.IntegrityError):
            with conn:
                conn.execute("INSERT INTO demo_simulations (scenario_id, started_by) VALUES ('b', ?)",
                             (officer,))
        with pytest.raises(sqlite3.IntegrityError):
            with conn:
                conn.execute("INSERT INTO demo_simulations (scenario_id, started_by, status) "
                             "VALUES ('c', ?, 'paused')", (officer,))
    finally:
        conn.close()


def test_dataset_loader_returns_private_copies_and_fails_closed(env):
    from backend import datasets

    with pytest.raises(datasets.DatasetUnavailable):
        datasets.load_json("absent.json")
    (env / "data" / "broken.json").write_text("{not json", encoding="utf-8")
    with pytest.raises(datasets.DatasetUnavailable):
        datasets.load_json("broken.json")
    _write(env, "x.json", {"meta": {"demo_data": True}, "items": [1]})
    first = datasets.load_json("x.json")
    first["items"].append(2)
    assert datasets.load_json("x.json")["items"] == [1]
    assert datasets.is_demo_dataset(first) is True
    assert datasets.is_demo_dataset({"meta": {}}) is False


def test_dataset_loader_picks_up_a_changed_file(env):
    from backend import datasets

    path = env / "data" / "y.json"
    path.write_text(json.dumps({"v": 1}), encoding="utf-8")
    assert datasets.load_json("y.json") == {"v": 1}
    path.write_text(json.dumps({"v": 2}), encoding="utf-8")
    stat = path.stat()
    os.utime(path, (stat.st_atime, stat.st_mtime + 5))
    assert datasets.load_json("y.json") == {"v": 2}


# ===========================================================================
# J. Pinned M4 integration
# ===========================================================================

def test_pinned_supply_demand_recomputes_exactly_and_conserves_quantities(env):
    _copy_m4(env, "supply_demand.json", "crops.json", "ds_divisions.json")
    from backend import crop_balance

    report = crop_balance.build_report("KAL-BUL")
    assert len(report["entries"]) == 22 and report["demo_data"] is True
    # M4's file predates the ratified > 20 % trigger: exactly one record, at
    # exactly +20 %, is labelled surplus there and does not trigger here.
    assert report["provenance"]["dataset_record_mismatches"] == 1
    differs = [(e["ds_id"], e["crop_id"], e["surplus_pct"], e["status"])
               for e in report["entries"] if not e["matches_dataset_record"]]
    assert differs == [("ANU-THA", "tomato", 20.0, "balanced")]
    surplus = {(e["crop_id"], e["ds_id"]): e["balance_kg"] for e in report["entries"]
               if e["status"] == "surplus"}
    deficit = {(e["crop_id"], e["ds_id"]): -e["balance_kg"] for e in report["entries"]
               if e["status"] == "deficit"}
    sent: dict = {}
    got: dict = {}
    for t in report["salvage"]["transfers"]:
        sent[(t["crop_id"], t["from_ds_id"])] = sent.get((t["crop_id"], t["from_ds_id"]), 0) + t["qty_kg"]
        got[(t["crop_id"], t["to_ds_id"])] = got.get((t["crop_id"], t["to_ds_id"]), 0) + t["qty_kg"]
    assert all(sent[k] <= surplus[k] for k in sent)
    assert all(got[k] <= deficit[k] for k in got)
    unmet = {(u["crop_id"], u["ds_id"]): u["qty_kg"] for u in report["salvage"]["unmet_deficits"]}
    for key, need in deficit.items():
        assert got.get(key, 0) + unmet.get(key, 0) == need
    # M4's suggestions satisfy the same totals with a different source order --
    # evidence that the allocation order is the unresolved part of the rule.
    # ANU-THA's 12 000 kg at exactly +20 % is no longer redirected.
    assert unmet == {("tomato", "ANU-KEK"): 10000, ("tomato", "NUE-KOT"): 10000}
    assert report["salvage"]["matches_dataset_suggestions"] is False


def test_pinned_rescue_plans_validate_and_stay_unpublishable(env):
    _copy_m4(env, "rescue_plans.json", "crops.json")
    from backend import rescue_plans

    plans, review = rescue_plans.load_plans()
    assert len(plans) == 5
    assert review["review_status"] == "needs_expert_review" and review["publishable"] is False
    assert [p["plan_id"] for p in rescue_plans.match(plans, "flood", "paddy")][0] == "rp_flood_paddy"


def test_pinned_flood_demo_timeline_end_to_end(tmp_path, monkeypatch):
    """Replays M4's demo_timeline: map, simulate, per-DS send, geo filter, cooldown."""
    _pinned_m4()
    reload_backend(monkeypatch, tmp_path)
    _copy_m4(tmp_path, "flood_scenario.json", "rescue_plans.json", "crops.json",
             "ds_divisions.json", "sample_farmers.json")
    import backend.main as main_mod
    from backend import manage

    assert manage.main(["seed-demo"]) == 0
    scenario = json.loads((tmp_path / "data" / "flood_scenario.json").read_text(encoding="utf-8"))
    with TestClient(main_mod.app) as c:
        officers = {}
        for n, ds in enumerate(("KAL-BUL", "KAL-AGA", "KAL-PAL", "KAL-BER", "ANU-NUW", "NUE-NUE")):
            uid = seed_user(f"+9477128800{n}", "officer", ds)
            officers[ds] = bearer(uid, "officer", ds)

        sim = c.post("/api/demo/simulate-flood", headers=officers["KAL-BUL"]).json()["data"]
        assert sim["affected_ds_ids"] == ["KAL-AGA", "KAL-BER", "KAL-BUL", "KAL-PAL"]
        assert {d["ds_id"]: d["risk_pct"] for d in sim["ds_risks"]} == {
            "KAL-BUL": 92, "KAL-AGA": 88, "KAL-PAL": 84, "KAL-BER": 81}
        assert sim["rescue_plans"]["missing"] == [] and sim["rescue_plans"]["publishable"] is False

        total = 0
        for dispatch in scenario["officer_dispatches"]:
            ds = dispatch["ds_id"]
            view = c.post("/api/demo/simulate-flood", headers=officers[ds]).json()["data"]
            prefill = view["own_ds_prefilled_alert"]
            assert prefill["message"] == dispatch["request"]["message"]
            sent = c.post("/api/alerts/send", headers=officers[ds],
                          json={"message": prefill["message"], "lang": prefill["lang"]})
            assert sent.status_code == 200
            result = sent.json()["data"]
            assert result["recipient_count"] == dispatch["expected_result"]["recipient_count"]
            assert result["encoding"] == dispatch["expected_result"]["encoding"]
            assert result["dry_run"] is True
            total += result["recipient_count"]
            repeat = c.post("/api/alerts/send", headers=officers[ds],
                            json={"message": prefill["message"], "lang": prefill["lang"]})
            assert repeat.status_code == 429 and repeat.json()["error"]["code"] == "SMS_COOLDOWN"
        assert total == len(scenario["geo_filter_check"]["must_receive_farmer_ids"]) == 8

        for ds in ("ANU-NUW", "NUE-NUE"):     # zero cross-DS leak
            stats = c.get("/api/officer/dashboard", headers=officers[ds]).json()["data"]["sms_stats"]
            assert stats["total_dispatches"] == 0 and stats["total_recipients"] == 0
