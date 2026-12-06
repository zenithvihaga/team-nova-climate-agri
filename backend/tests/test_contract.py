"""API contract: all 9 locked paths, OpenAPI Bearer auth, envelopes, new damage-report fields."""

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user

LOCKED = {
    ("/api/auth/officer-claim", "post"),
    ("/api/auth/login", "post"),
    ("/api/weather/{ds_id}", "get"),
    ("/api/crop-plan", "post"),
    ("/api/plant-doctor", "post"),
    ("/api/todo-complete", "post"),
    ("/api/alerts/send", "post"),
    ("/api/damage-report", "post"),
    ("/api/officer/dashboard", "get"),
}
PROTECTED = LOCKED - {("/api/auth/officer-claim", "post"), ("/api/auth/login", "post"),
                      ("/api/weather/{ds_id}", "get")}


@pytest.fixture
def client(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        yield c


def test_openapi_lists_all_locked_paths_with_bearer(client):
    spec = client.get("/openapi.json").json()
    present = {(p, m) for p, ops in spec["paths"].items() for m in ops}
    assert LOCKED <= present
    assert ("/health", "get") in present
    scheme = spec["components"]["securitySchemes"]["BearerAuth"]
    assert scheme == {**scheme, "type": "http", "scheme": "bearer"}
    for path, method in PROTECTED:
        assert {"BearerAuth": []} in spec["paths"][path][method].get("security", []), path


def test_docs_page_served(client):
    r = client.get("/docs")
    assert r.status_code == 200 and "swagger" in r.text.lower()


def test_health_reports_safety_flags(client):
    d = client.get("/health").json()["data"]
    assert d["sms_dry_run"] is True and d["ai_mode"] == "cache"


@pytest.mark.parametrize("path,method", sorted(PROTECTED))
def test_protected_paths_require_auth_with_envelope(client, path, method):
    r = client.request(method.upper(), path)
    assert r.status_code == 401
    assert r.json() == {"status": "error", "data": None,
                        "error": {"code": "UNAUTHORIZED", "message": "Authentication required"}}
    assert r.headers.get("www-authenticate") == "Bearer"


def test_error_envelopes(client):
    assert client.get("/nope").json()["error"]["code"] == "NOT_FOUND"
    r = client.get("/api/auth/login")
    assert r.status_code == 405 and r.json()["error"]["code"] == "METHOD_NOT_ALLOWED"
    r = client.post("/api/auth/login", content=b"{not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 422 and r.json()["status"] == "error" and r.json()["data"] is None


def test_damage_report_optional_fields_and_validation(client):
    farmer = seed_user("+94700000701", "farmer", "KAL-PAL")
    h = bearer(farmer, "farmer", "KAL-PAL")
    r = client.post("/api/damage-report", headers=h, json={
        "description": "Bund breached", "crop_id": "Paddy", "acres_affected": 2.5, "gn_name": " Baduraliya "})
    assert r.status_code == 201
    d = r.json()["data"]
    assert d["crop_id"] == "paddy" and d["acres_affected"] == 2.5 and d["gn_name"] == "Baduraliya"
    assert d["status"] == "pending" and d["ds_id"] == "KAL-PAL"
    for bad in ({"description": "x", "acres_affected": -1}, {"description": "x", "crop_id": "1bad"},
                {"description": "x" * 1001}):
        assert client.post("/api/damage-report", headers=h, json=bad).status_code == 422


def test_dashboard_isolated_by_identity_class(client):
    demo_farmer = seed_user("+94700000801", "farmer", "KAL-BER", is_demo=1)
    prod_farmer = seed_user("+94700000802", "farmer", "KAL-BER", is_demo=0)
    client.post("/api/damage-report", headers=bearer(demo_farmer, "farmer", "KAL-BER"), json={"description": "demo"})
    client.post("/api/damage-report", headers=bearer(prod_farmer, "farmer", "KAL-BER"), json={"description": "prod"})
    officer = seed_user("+94770000801", "officer", "KAL-BER", is_demo=1)
    d = client.get("/api/officer/dashboard", headers=bearer(officer, "officer", "KAL-BER")).json()["data"]
    assert [r["description"] for r in d["damage_reports"]] == ["demo"]
    assert d["registered_farmers"] == 1
