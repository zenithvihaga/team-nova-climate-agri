"""GET /api/officer/dashboard farmers & plots: masked phones and strict DS / identity-class scope."""

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, reload_backend, seed_user

MASK = "••••"


@pytest.fixture
def client(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.main as main_mod

    with TestClient(main_mod.app) as c:
        yield c


def _seed_plot(user_id: int, name: str, crop_id: str, acres: float, ds_id: str) -> None:
    from backend.db import get_connection

    conn = get_connection()
    try:
        with conn:
            conn.execute(
                "INSERT INTO plots (user_id, name, crop_id, acres, ds_id) VALUES (?,?,?,?,?)",
                (user_id, name, crop_id, acres, ds_id),
            )
    finally:
        conn.close()


def _seed_world():
    officer = seed_user("+94770000601", "officer", "KAL-BUL")
    in_scope_a = seed_user("+94700001111", "farmer", "KAL-BUL")
    in_scope_b = seed_user("+94700002222", "farmer", "KAL-BUL")
    other_ds = seed_user("+94700003333", "farmer", "KAL-AGA")
    other_class = seed_user("+94700004444", "farmer", "KAL-BUL", is_demo=0)
    _seed_plot(in_scope_a, "Lower field", "paddy", 1.5, "KAL-BUL")
    _seed_plot(in_scope_a, "Hill plot", "chilli", 0.5, "KAL-BUL")
    _seed_plot(other_ds, "Other DS plot", "carrot", 2.0, "KAL-AGA")
    _seed_plot(other_class, "Production plot", "potato", 3.0, "KAL-BUL")
    return officer, {"a": in_scope_a, "b": in_scope_b, "other_ds": other_ds, "other_class": other_class}


def _dashboard(client, officer):
    r = client.get("/api/officer/dashboard", headers=bearer(officer, "officer", "KAL-BUL"))
    assert r.status_code == 200, r.text
    return r.json()["data"]


def test_phone_numbers_are_masked_to_last_four_digits(client):
    officer, _ = _seed_world()
    d = _dashboard(client, officer)
    assert {f["phone_masked"] for f in d["farmers"]} == {MASK + "1111", MASK + "2222"}
    for farmer in d["farmers"]:
        assert "phone" not in farmer
    body = str(d)
    for full in ("+94700001111", "94700001111", "0700001111", "700001111"):
        assert full not in body


def test_only_same_ds_and_identity_class_farmers_and_plots(client):
    officer, ids = _seed_world()
    d = _dashboard(client, officer)
    assert {f["id"] for f in d["farmers"]} == {ids["a"], ids["b"]}
    assert all(f["ds_id"] == "KAL-BUL" for f in d["farmers"])
    assert {p["user_id"] for p in d["plots"]} == {ids["a"]}
    assert {p["name"] for p in d["plots"]} == {"Lower field", "Hill plot"}
    # The existing count keeps its meaning and agrees with the list.
    assert d["registered_farmers"] == len(d["farmers"])


def test_farmer_summary_totals(client):
    officer, ids = _seed_world()
    d = _dashboard(client, officer)
    a = next(f for f in d["farmers"] if f["id"] == ids["a"])
    b = next(f for f in d["farmers"] if f["id"] == ids["b"])
    assert a["crops"] == ["chilli", "paddy"] and a["plot_count"] == 2 and a["acres"] == 2.0
    assert b["crops"] == [] and b["plot_count"] == 0 and b["acres"] == 0
    assert set(a) >= {"id", "name", "phone_masked", "ds_id", "registered_at", "crops", "plot_count", "acres"}
    plot = d["plots"][0]
    assert set(plot) == {"id", "user_id", "name", "crop_id", "acres", "season", "growth_stage",
                         "irrigation_method", "gn_division_id"}


def test_production_officer_sees_only_production_farmers(client):
    _, ids = _seed_world()
    prod_officer = seed_user("+94770000602", "officer", "KAL-BUL", is_demo=0)
    d = _dashboard(client, prod_officer)
    assert {f["id"] for f in d["farmers"]} == {ids["other_class"]}
    assert {p["name"] for p in d["plots"]} == {"Production plot"}


def test_existing_dashboard_keys_are_kept(client):
    officer, _ = _seed_world()
    d = _dashboard(client, officer)
    for key in ("ds_id", "registered_farmers", "damage_reports", "completed_tasks", "sms_history",
                "relief_queue", "impact_totals", "ds_markers"):
        assert key in d
