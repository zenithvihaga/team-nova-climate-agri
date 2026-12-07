"""POST /api/plant-doctor and POST /api/crop-plan.

Unit tests mock backend.ai_adapter. The opt-in integration test runs the real
M1 nova_ai package in AI_MODE=cache when NOVA_AI_TEST_PATH (folder containing
nova_ai) and NOVA_AI_TEST_DATA (M4 data folder) are set.
"""

import json
import os

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user
from backend.tests.test_weather import forecast_payload

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@pytest.fixture
def env(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, MAX_UPLOAD_BYTES="2048")
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "RETRY_BACKOFF_S", 0)
    weather = {"value": forecast_payload(rain=0.0, prob=10)}

    def fake_get(url, params):
        if isinstance(weather["value"], Exception):
            raise weather["value"]
        return weather["value"]

    monkeypatch.setattr(ws, "_http_get", fake_get)
    calls = {}

    def fake_diagnose(image_bytes, crop, rain_prob_48h, rain_mm_48h, lang):
        calls["diagnose"] = (crop, rain_prob_48h, rain_mm_48h, lang)
        guard = rain_prob_48h >= 60 or rain_mm_48h >= 15
        return {"disease_id": "paddy_blast", "name": "Paddy Blast", "confidence": 0.82,
                "spray_now": not guard, "rain_warning": "", "treatment_steps": ["Step one", "<b>Step two</b>"],
                "is_fallback": False}

    def fake_plan(image_bytes, budget_rs, ds_id, acres, lang):
        calls["plan"] = (budget_rs, ds_id, acres, lang)
        return {"soil_type": "red_yellow_podzolic",
                "top_crops": [{"crop_id": "paddy", "suitability_pct": 80, "est_cost_rs": 110000.0 * acres, "reason": "ok"},
                              {"crop_id": "potato", "suitability_pct": 40, "est_cost_rs": 380000.0 * acres, "reason": "ok"}],
                "cost_plan": {"total_rs": 110000.0 * acres}, "is_fallback": True}

    monkeypatch.setattr(adapter, "diagnose", fake_diagnose)
    monkeypatch.setattr(adapter, "plan_from_soil", fake_plan)
    monkeypatch.setattr(adapter, "rain_guard_thresholds", lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0})
    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700000201", "farmer", "KAL-BUL")
        officer = seed_user("+94770000201", "officer", "KAL-BUL")
        yield c, bearer(farmer, "farmer", "KAL-BUL"), bearer(officer, "officer", "KAL-BUL"), weather, calls


def _doctor(c, headers, data=None, image=PNG, name="leaf.png"):
    return c.post("/api/plant-doctor", headers=headers, data=data or {"crop": "paddy", "lang": "en"},
                  files={"image": (name, image, "image/png")})


def test_plant_doctor_dry_weather_allows_spray(env):
    c, farmer, _, _, calls = env
    r = _doctor(c, farmer)
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert d["confirmed"] is False and d["diagnosis_status"] == "likely"
    assert d["spray_now"] is True and d["rain_guard"]["active"] is False
    assert d["rain_guard"]["weather_source"] == "live"
    assert calls["diagnose"] == ("paddy", 10, 0.0, "en")
    assert "not a confirmed diagnosis" in d["advisory"]


def test_plant_doctor_rain_guard_blocks_spray(env):
    c, farmer, _, weather, _ = env
    weather["value"] = forecast_payload(rain=1.0, prob=70)
    d = _doctor(c, farmer).json()["data"]
    assert d["spray_now"] is False and d["rain_guard"]["active"] is True


def test_plant_doctor_without_weather_never_sprays(env):
    c, farmer, _, weather, calls = env
    weather["value"] = RuntimeError("down")
    d = _doctor(c, farmer, data={"crop": "paddy", "lang": "si"}).json()["data"]
    assert d["spray_now"] is False and d["rain_guard"]["weather_source"] == "unavailable"
    assert d["rain_warning"].startswith("කාලගුණ")
    assert calls["diagnose"][1] == 100


@pytest.mark.parametrize("image,expected", [
    (b"GIF89a" + b"\x00" * 64, "Only JPEG, PNG or WEBP"),
    (b"<svg onload=alert(1)>" + b" " * 64, "Only JPEG, PNG or WEBP"),
    (b"\x89PNG", "empty or truncated"),
    (PNG + b"\x00" * 4096, "exceeds"),
])
def test_unsafe_uploads_rejected(env, image, expected):
    c, farmer, *_ = env
    r = _doctor(c, farmer, image=image)
    assert r.status_code == 400 and expected in r.json()["error"]["message"]


def test_plant_doctor_validation_and_auth(env):
    c, farmer, officer, *_ = env
    assert _doctor(c, {}).status_code == 401
    assert _doctor(c, officer).status_code == 403
    assert _doctor(c, farmer, data={"crop": "Paddy; DROP TABLE", "lang": "en"}).status_code == 422
    assert _doctor(c, farmer, data={"crop": "paddy", "lang": "fr"}).status_code == 422
    r = c.post("/api/plant-doctor", headers=farmer, data={"crop": "paddy"})
    assert r.status_code == 422


def test_low_confidence_reported_as_uncertain(env, monkeypatch):
    c, farmer, *_ = env
    import backend.ai_adapter as adapter

    monkeypatch.setattr(adapter, "diagnose", lambda *a: {
        "disease_id": "paddy_blast", "name": "x", "confidence": 0.3, "spray_now": False,
        "rain_warning": "", "treatment_steps": [], "is_fallback": True})
    d = _doctor(c, farmer).json()["data"]
    assert d["diagnosis_status"] == "uncertain" and d["confirmed"] is False


def test_ai_unavailable_returns_503(env, monkeypatch):
    c, farmer, *_ = env
    import backend.ai_adapter as adapter

    def boom(*_a):
        raise adapter.AIUnavailableError("down")

    monkeypatch.setattr(adapter, "diagnose", boom)
    monkeypatch.setattr(adapter, "plan_from_soil", boom)
    assert _doctor(c, farmer).status_code == 503
    r = c.post("/api/crop-plan", headers=farmer, data={"budget_rs": "100000", "acres": "1"},
               files={"image": ("s.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 503 and r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_missing_nova_ai_package_gives_503(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import sys

    monkeypatch.setitem(sys.modules, "nova_ai", None)  # force ImportError
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700000301", "farmer", "KAL-BUL")
        r = c.post("/api/crop-plan", headers=bearer(farmer, "farmer", "KAL-BUL"),
                   data={"budget_rs": "100000", "acres": "1"}, files={"image": ("s.jpg", JPEG, "image/jpeg")})
        assert r.status_code == 503


def test_crop_plan_uses_token_ds_and_flags_budget(env):
    c, farmer, _, _, calls = env
    r = c.post("/api/crop-plan", headers=farmer,
               data={"budget_rs": "200000", "acres": "1.5", "lang": "en", "ds_id": "NUE-NUE"},
               files={"image": ("soil.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 200, r.text
    d = r.json()["data"]
    assert calls["plan"] == (200000.0, "KAL-BUL", 1.5, "en")
    assert d["ds_id"] == "KAL-BUL"
    assert d["top_crops"][0]["within_budget"] is True and d["top_crops"][1]["within_budget"] is False
    assert d["soil_type_basis"] == "ai_visual_estimate_not_lab_test"
    assert d["cost_source"]["basis"] == "assumption"


@pytest.mark.parametrize("form", [
    {"budget_rs": "0", "acres": "1"},
    {"budget_rs": "-5", "acres": "1"},
    {"budget_rs": "100000", "acres": "0"},
    {"budget_rs": "100000", "acres": "5000"},
    {"budget_rs": "abc", "acres": "1"},
])
def test_crop_plan_validation(env, form):
    c, farmer, *_ = env
    r = c.post("/api/crop-plan", headers=farmer, data=form, files={"image": ("s.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 422


# ---------------------------------------------------------------------------
# Stage B — G-3: crop validation and nova_ai exception mapping
# ---------------------------------------------------------------------------

def test_unsupported_crop_returns_422_without_dataset(env):
    """An unsupported crop_id is 422 even when crops.json is absent (snapshot fallback).

    The test fixture points NOVA_DATA_DIR at an empty tmp dir, so this exercises the
    constant-snapshot path: validation must still reject 'mango' before nova_ai.
    """
    c, farmer, *_ = env
    r = _doctor(c, farmer, data={"crop": "mango", "lang": "en"})
    assert r.status_code == 422
    body = r.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    # Ensure the error message does not echo internal exception details.
    assert "nova_ai" not in body["error"]["message"].lower()
    assert "require_core" not in body["error"]["message"].lower()


def test_supported_crop_reports_snapshot_catalog_source(env):
    """Without crops.json the catalog source is reported honestly as the snapshot."""
    c, farmer, *_ = env
    d = _doctor(c, farmer).json()["data"]
    assert d["crop_catalog_source"] == "constant_snapshot"


def test_crop_catalog_read_from_dataset_when_present(tmp_path, monkeypatch):
    """A readable crops.json is authoritative and is labelled 'dataset'."""
    reload_backend(monkeypatch, tmp_path)
    import backend.ai_adapter as adapter
    import backend.main as main_mod
    import backend.weather_service as ws

    (tmp_path / "data" / "crops.json").write_text(
        json.dumps({"meta": {"version": "test"}, "crops": [{"crop_id": "paddy"}, {"crop_id": "okra"}]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(ws, "_http_get", lambda *_: forecast_payload(rain=0.0, prob=10))
    monkeypatch.setattr(adapter, "rain_guard_thresholds",
                        lambda: {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0})
    monkeypatch.setattr(adapter, "diagnose", lambda *a: {
        "disease_id": "x", "name": "x", "confidence": 0.9, "spray_now": True,
        "rain_warning": "", "treatment_steps": [], "is_fallback": False})

    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700000501", "farmer", "KAL-BUL")
        h = bearer(farmer, "farmer", "KAL-BUL")
        # 'okra' is in the dataset but not in the constant snapshot.
        d = _doctor(c, h, data={"crop": "okra", "lang": "en"}).json()["data"]
        assert d["crop_catalog_source"] == "dataset"
        # 'chilli' is in the snapshot but not in this dataset, so it must be rejected.
        assert _doctor(c, h, data={"crop": "chilli", "lang": "en"}).status_code == 422


def test_nova_ai_internal_exception_returns_503_not_500(env, monkeypatch):
    """Any exception from nova_ai (including ValueError) must map to 503, never 500."""
    c, farmer, *_ = env
    import backend.ai_adapter as adapter

    def crash_with_value_error(*_):
        raise ValueError("nova_ai internal crop validation error")

    monkeypatch.setattr(adapter, "diagnose", crash_with_value_error)
    r = _doctor(c, farmer)
    assert r.status_code == 503
    body = r.json()
    assert body["error"]["code"] == "SERVICE_UNAVAILABLE"
    # Ensure no internal detail is echoed.
    assert "nova_ai" not in body["error"]["message"].lower()
    assert "internal" not in body["error"]["message"].lower()


def test_crop_plan_nova_ai_exception_returns_503_not_500(env, monkeypatch):
    """ValueError from plan_from_soil must yield 503, not 422 or 500."""
    c, farmer, *_ = env
    import backend.ai_adapter as adapter

    def crash(*_):
        raise ValueError("plan_from_soil validation failure")

    monkeypatch.setattr(adapter, "plan_from_soil", crash)
    r = c.post("/api/crop-plan", headers=farmer,
               data={"budget_rs": "100000", "acres": "1"},
               files={"image": ("s.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
    assert "validation failure" not in r.json()["error"]["message"]


# ---------------------------------------------------------------------------
# Opt-in integration with the real M1 package (offline cache mode)
# ---------------------------------------------------------------------------

_AI = os.getenv("NOVA_AI_TEST_PATH")
_DATA = os.getenv("NOVA_AI_TEST_DATA")


@pytest.mark.skipif(not (_AI and _DATA), reason="set NOVA_AI_TEST_PATH and NOVA_AI_TEST_DATA")
def test_real_nova_ai_cache_mode(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, NOVA_AI_PATH=_AI, NOVA_DATA_DIR=_DATA, AI_MODE="cache")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    import backend.main as main_mod
    import backend.weather_service as ws

    monkeypatch.setattr(ws, "_http_get", lambda url, params: forecast_payload(rain=2.0, prob=80))
    with TestClient(main_mod.app) as c:
        farmer = seed_user("+94700000401", "farmer", "KAL-BUL")
        h = bearer(farmer, "farmer", "KAL-BUL")
        r = _doctor(c, h)
        assert r.status_code == 200, r.text
        d = r.json()["data"]
        assert d["is_fallback"] is True and d["spray_now"] is False and d["confirmed"] is False
        assert d["rain_guard"]["thresholds"] == {"rain_prob_pct_gte": 60, "rain_mm_48h_gte": 15.0}

        r = c.post("/api/crop-plan", headers=h, data={"budget_rs": "200000", "acres": "1.5", "lang": "en"},
                   files={"image": ("soil.jpg", JPEG, "image/jpeg")})
        assert r.status_code == 200, r.text
        d = r.json()["data"]
        assert d["cost_source"]["dataset"] == "data/crops.json"
        paddy = next(x for x in d["top_crops"] if x["crop_id"] == "paddy")
        assert paddy["est_cost_rs"] == 165000.0  # 110000 LKR/acre x 1.5 from crops.json
