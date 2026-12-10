"""DEV-007 Stage E: damage report location, multipart photo and honest triage state.

The original JSON contract must keep working unchanged; multipart is additive.
Photo bytes are validated and discarded (only metadata is retained), so these
tests assert metadata rather than stored files.
"""

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@pytest.fixture
def app(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path, MAX_UPLOAD_BYTES="2048")
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        f1 = seed_user("+94700005001", "farmer", "KAL-BUL")
        f2 = seed_user("+94700005002", "farmer", "NUE-NUE")
        officer = seed_user("+94770005001", "officer", "KAL-BUL")
        other_officer = seed_user("+94770005002", "officer", "NUE-NUE")
        yield {
            "c": c,
            "f1": bearer(f1, "farmer", "KAL-BUL"),
            "f2": bearer(f2, "farmer", "NUE-NUE"),
            "officer": bearer(officer, "officer", "KAL-BUL"),
            "other_officer": bearer(other_officer, "officer", "NUE-NUE"),
        }


# ---------------------------------------------------------------------------
# Backward compatibility of the original JSON contract
# ---------------------------------------------------------------------------

def test_json_damage_report_still_works(app):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      json={"description": "Bund breached", "crop_id": "paddy",
                            "acres_affected": 2.5, "gn_name": "Delmella"})
    assert r.status_code == 201, r.text
    d = r.json()["data"]
    assert d["description"] == "Bund breached"
    assert d["ds_id"] == "KAL-BUL"
    assert d["status"] == "pending"
    assert d["has_photo"] is False
    assert d["lat"] is None and d["lon"] is None
    # An unavailable AI assessment is never reported as completed.
    assert d["assessment_status"] == "unavailable"
    assert d["urgency"] is None and d["priority_score"] is None


def test_json_blank_description_still_422(app):
    r = app["c"].post("/api/damage-report", headers=app["f1"], json={"description": "   "})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_malformed_json_body_is_422_not_500(app):
    r = app["c"].post(
        "/api/damage-report",
        headers={**app["f1"], "Content-Type": "application/json"},
        content=b"{not valid json",
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


# ---------------------------------------------------------------------------
# Location
# ---------------------------------------------------------------------------

def test_location_is_recorded(app):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      json={"description": "Flooded", "lat": 6.6525, "lon": 80.1776})
    assert r.status_code == 201, r.text
    d = r.json()["data"]
    assert d["lat"] == 6.6525
    assert d["lon"] == 80.1776


@pytest.mark.parametrize("lat,lon", [
    (0.0, 0.0),            # Gulf of Guinea, outside Sri Lanka
    (51.5, -0.12),         # London
    (6.6525, 200.0),       # impossible longitude
    (-6.6525, 80.1776),    # southern hemisphere
])
def test_location_outside_sri_lanka_rejected(app, lat, lon):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      json={"description": "x", "lat": lat, "lon": lon})
    assert r.status_code == 422


@pytest.mark.parametrize("payload", [
    {"description": "x", "lat": 6.6525},
    {"description": "x", "lon": 80.1776},
])
def test_half_supplied_location_rejected(app, payload):
    """A lone coordinate is not a usable location."""
    assert app["c"].post("/api/damage-report", headers=app["f1"], json=payload).status_code == 422


# ---------------------------------------------------------------------------
# Multipart with photo
# ---------------------------------------------------------------------------

def test_multipart_report_with_photo(app):
    import hashlib

    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      data={"description": "Landslide at boundary", "crop_id": "paddy",
                            "acres_affected": "1.5", "lat": "6.6525", "lon": "80.1776"},
                      files={"photo": ("damage.png", PNG, "image/png")})
    assert r.status_code == 201, r.text
    d = r.json()["data"]
    assert d["has_photo"] is True
    assert d["photo_sha256"] == hashlib.sha256(PNG).hexdigest()
    assert d["acres_affected"] == 1.5
    assert d["lat"] == 6.6525
    assert d["description"] == "Landslide at boundary"


def test_multipart_report_without_photo(app):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      data={"description": "No photo available"})
    assert r.status_code == 201, r.text
    assert r.json()["data"]["has_photo"] is False


@pytest.mark.parametrize("image,expected", [
    (b"GIF89a" + b"\x00" * 64, "Only JPEG, PNG or WEBP"),
    (b"<svg onload=alert(1)>" + b" " * 64, "Only JPEG, PNG or WEBP"),
    (b"\x89PNG", "empty or truncated"),
    (PNG + b"\x00" * 4096, "exceeds"),
])
def test_multipart_rejects_unsafe_photo(app, image, expected):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      data={"description": "Attack attempt"},
                      files={"photo": ("x.png", image, "image/png")})
    assert r.status_code == 400
    assert expected in r.json()["error"]["message"]


def test_multipart_validation_errors_are_422(app):
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      data={"description": "", "acres_affected": "-5"},
                      files={"photo": ("d.png", PNG, "image/png")})
    assert r.status_code == 422


def test_multipart_ds_id_cannot_be_spoofed(app):
    """ds_id in the form body must be ignored in favour of the verified account."""
    r = app["c"].post("/api/damage-report", headers=app["f1"],
                      data={"description": "Spoof attempt", "ds_id": "NUE-NUE"})
    assert r.status_code == 201
    assert r.json()["data"]["ds_id"] == "KAL-BUL"


# ---------------------------------------------------------------------------
# Authorisation and jurisdiction scoping
# ---------------------------------------------------------------------------

def test_damage_report_requires_farmer(app):
    c = app["c"]
    assert c.post("/api/damage-report", json={"description": "x"}).status_code == 401
    assert c.post("/api/damage-report", headers=app["officer"],
                  json={"description": "x"}).status_code == 403


def test_officer_dashboard_stays_ds_scoped_with_new_fields(app):
    """An officer must see only their own DS reports, including the new fields."""
    c = app["c"]
    c.post("/api/damage-report", headers=app["f1"],
           json={"description": "KAL report", "lat": 6.6525, "lon": 80.1776})
    c.post("/api/damage-report", headers=app["f2"], json={"description": "NUE report"})

    kal = c.get("/api/officer/dashboard", headers=app["officer"]).json()["data"]
    nue = c.get("/api/officer/dashboard", headers=app["other_officer"]).json()["data"]

    kal_desc = [r["description"] for r in kal["damage_reports"]]
    nue_desc = [r["description"] for r in nue["damage_reports"]]
    assert kal_desc == ["KAL report"]
    assert nue_desc == ["NUE report"]
    assert kal["damage_reports"][0]["lat"] == 6.6525
    assert kal["damage_reports"][0]["assessment_status"] == "unavailable"
