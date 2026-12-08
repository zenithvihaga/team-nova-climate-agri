"""DEV-010: crop explorer, AI triage, seed alignment, SMS replies and test recipients.

Two kinds of test, kept apart on purpose:

* MOCKED -- nova_ai is replaced by a fake, to drive success and failure paths.
* REAL AI PACKAGE (names start with ``test_real_``) -- the repository's ai/ and
  data/ folders in AI_MODE=cache, so recorded cache files are exercised end to
  end. No network and no model call.

SMS tests use dry run or a recording fake provider; nothing is ever sent.
"""

import json
import os
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from twilio.request_validator import RequestValidator

from backend.tests._helpers import bearer, reload_backend, seed_user

REPO = Path(__file__).resolve().parents[2]
AI_DIR, DATA_DIR = REPO / "ai", REPO / "data"
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
INBOUND_URL = "https://nova.test/api/sms/inbound"
AUTH_TOKEN = "dev010-test-signing-token"


def _client(tmp_path, monkeypatch, **env):
    reload_backend(monkeypatch, tmp_path, **env)
    import backend.main as main_mod

    return TestClient(main_mod.app)


def _rows(sql: str, args: tuple = ()) -> list[dict]:
    from backend.db import get_connection

    conn = get_connection()
    try:
        return [dict(r) for r in conn.execute(sql, args)]
    finally:
        conn.close()


@pytest.fixture
def env(tmp_path, monkeypatch):
    with _client(tmp_path, monkeypatch) as c:
        farmer = seed_user("+94771100001", "farmer", "KAL-BUL")
        officer = seed_user("+94771100002", "officer", "KAL-BUL")
        other = seed_user("+94771100003", "officer", "ANU-NUW")
        yield SimpleNamespace(
            c=c,
            farmer_id=farmer,
            farmer=bearer(farmer, "farmer", "KAL-BUL"),
            officer=bearer(officer, "officer", "KAL-BUL"),
            other_officer=bearer(other, "officer", "ANU-NUW"),
        )


@pytest.fixture
def real_ai(tmp_path, monkeypatch):
    """The real nova_ai package, unloaded again so other tests see it as absent."""
    saved_path = list(sys.path)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("PYTHON_DOTENV_DISABLED", "1")  # nova_ai.config loads .env on import
    with _client(tmp_path, monkeypatch, NOVA_AI_PATH=str(AI_DIR),
                 NOVA_DATA_DIR=str(DATA_DIR), AI_MODE="cache") as c:
        yield c
    for name in [n for n in sys.modules if n == "nova_ai" or n.startswith("nova_ai.")]:
        del sys.modules[name]
    sys.path[:] = saved_path


def _fake_nova(monkeypatch, **functions):
    """Replace the nova_ai module, keeping the real adapter around it."""
    from backend import ai_adapter

    monkeypatch.setattr(ai_adapter, "_load", lambda: SimpleNamespace(**functions))


def _out(**fields):
    return SimpleNamespace(model_dump=lambda: dict(fields))


def _guide(**over):
    return {"crop": "Tomato", "verified": True, "guide": "Grow it.",
            "sources": ["DOA"], "is_fallback": False, **over}


# ---------------------------------------------------------------------------
# A. Crop Explorer (mocked)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("lang,name", [("en", "Tomato"), ("si", "තක්කාලි"), ("ta", "தக்காளி")])
def test_explorer_maps_input_and_takes_ds_from_account(env, monkeypatch, lang, name):
    calls = []

    def explore(name, ds_id, lang):
        calls.append((name, ds_id, lang))
        return _out(**_guide(crop=name))

    _fake_nova(monkeypatch, explore_crop=explore)
    r = env.c.post("/api/crop-explorer", headers=env.farmer,
                   json={"crop_name": name, "lang": lang, "ds_id": "ANU-NUW"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok" and body["error"] is None
    d = body["data"]
    assert calls == [(name, "KAL-BUL", lang)]
    assert d["ds_id"] == "KAL-BUL" and d["lang"] == lang
    assert d["crop"] == d["crop_name"] == name
    assert d["verified"] is True and d["sources"] == ["DOA"]
    assert d["verification_basis"] == "team_dataset" and d["advisory"]


@pytest.mark.parametrize("path", ["/api/crop-explorer", "/api/crop-explore"])
@pytest.mark.parametrize("payload", [{"query": " Okra "}, {"query": "Okra", "crop_name": "Okra"}])
def test_explorer_query_alias(env, monkeypatch, path, payload):
    seen = []
    _fake_nova(monkeypatch, explore_crop=lambda n, d, lg: seen.append(n) or _out(**_guide(crop=n)))
    assert env.c.post(path, headers=env.farmer, json=payload).status_code == 200
    assert seen == ["Okra"]


def test_explorer_path_alias_is_not_published(env):
    paths = env.c.get("/openapi.json").json()["paths"]
    assert "/api/crop-explorer" in paths and "/api/crop-explore" not in paths


@pytest.mark.parametrize("payload", [
    {"crop_name": "Tomato", "query": "Potato"},
    {"crop_name": ""}, {"crop_name": "   "}, {"crop_name": "<>"}, {},
    {"crop_name": "x" * 101}, {"crop_name": 7},
    {"crop_name": "Tomato", "lang": "fr"},
])
def test_explorer_rejects_bad_input_without_calling_ai(env, monkeypatch, payload):
    _fake_nova(monkeypatch, explore_crop=lambda *a: pytest.fail("AI must not be called"))
    r = env.c.post("/api/crop-explorer", headers=env.farmer, json=payload)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_explorer_requires_a_farmer(env):
    body = {"crop_name": "Tomato"}
    assert env.c.post("/api/crop-explorer", json=body).status_code == 401
    r = env.c.post("/api/crop-explorer", json=body, headers=env.officer)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN_ROLE"


def _schema_error() -> ValidationError:
    from backend.routes.plots import PlotCreateRequest

    try:
        PlotCreateRequest.model_validate({})
    except ValidationError as exc:
        return exc
    raise AssertionError("expected a ValidationError")


@pytest.mark.parametrize("raised,mode,status,code", [
    (ValueError("internal detail"), "cache", 422, "VALIDATION_ERROR"),
    (ValueError("internal detail"), "auto", 422, "VALIDATION_ERROR"),
    (ValueError("internal detail"), "live", 503, "SERVICE_UNAVAILABLE"),
    (RuntimeError("internal detail"), "cache", 503, "SERVICE_UNAVAILABLE"),
    ("schema", "cache", 503, "SERVICE_UNAVAILABLE"),
])
def test_explorer_ai_errors(env, monkeypatch, raised, mode, status, code):
    from backend.config import settings

    error = _schema_error() if raised == "schema" else raised

    def explore(*_args):
        raise error

    monkeypatch.setattr(settings, "ai_mode", mode)
    _fake_nova(monkeypatch, explore_crop=explore)
    r = env.c.post("/api/crop-explorer", headers=env.farmer, json={"crop_name": "Okra"})
    assert (r.status_code, r.json()["error"]["code"]) == (status, code)
    assert "internal detail" not in r.text


@pytest.mark.parametrize("bad", [
    {"verified": "false"}, {"is_fallback": 0}, {"is_fallback": True}, {"guide": ""},
    {"guide": None}, {"sources": "DOA"}, {"sources": [{"url": "x"}]},
])
def test_explorer_rejects_malformed_ai_output(env, monkeypatch, bad):
    _fake_nova(monkeypatch, explore_crop=lambda *a: _out(**_guide(**bad)))
    r = env.c.post("/api/crop-explorer", headers=env.farmer, json={"crop_name": "Tomato"})
    assert r.status_code == 503, r.text


# ---------------------------------------------------------------------------
# A. Crop Explorer (real nova_ai, cache mode)
# ---------------------------------------------------------------------------

def _demo_inputs() -> dict:
    return json.loads((DATA_DIR / "demo_inputs.json").read_text(encoding="utf-8"))


def test_real_explorer_verified_cached_and_cache_miss(real_ai):
    farmer = seed_user("+94771100011", "farmer", "KAL-BUL")
    h = bearer(farmer, "farmer", "KAL-BUL")

    def explore(name, lang):
        r = real_ai.post("/api/crop-explorer", headers=h, json={"crop_name": name, "lang": lang})
        assert r.status_code == 200, r.text
        return r.json()["data"]

    for entry in _demo_inputs()["crop_explorer"]:
        d = explore(entry["crop_name"], entry["lang"])
        assert d["verified"] is entry["verified"], entry
        assert d["is_fallback"] is False, f"cache miss for demo input {entry}"
        assert d["sources"], entry

    miss = explore("zzz-not-a-recorded-crop", "en")
    assert miss["is_fallback"] is True and miss["verified"] is False
    assert miss["sources"] == [] and miss["verification_basis"] == "no_information_available"


# ---------------------------------------------------------------------------
# B. Damage-report triage (mocked)
# ---------------------------------------------------------------------------

REPORT = {"description": "Paddy flooded", "crop_id": "paddy", "acres_affected": 2.5}


def _triage(urgency="HIGH", score=78, **over):
    return {"urgency": urgency, "reason": "Fields under water.", "priority_score": score,
            "is_fallback": False, **over}


def _submit(env, **over):
    r = env.c.post("/api/damage-report", headers=env.farmer, json={**REPORT, **over})
    assert r.status_code == 201, r.text
    return r.json()["data"]


def _dashboard(env, headers=None):
    r = env.c.get("/api/officer/dashboard", headers=headers or env.officer)
    assert r.status_code == 200, r.text
    return r.json()["data"]


@pytest.mark.parametrize("urgency,score", [("HIGH", 78), ("MEDIUM", 48), ("LOW", 18)])
def test_triage_is_stored_and_shown_on_dashboard(env, monkeypatch, urgency, score):
    sent = []
    _fake_nova(monkeypatch, triage=lambda rep: sent.append(rep) or _out(**_triage(urgency, score)))
    d = _submit(env, ds_id="ANU-NUW", lang="si")
    assert sent == [{**REPORT, "ds_id": "KAL-BUL", "lang": "en"}]
    expected = (urgency, "Fields under water.", score, "completed")
    keys = ("urgency", "reason", "priority_score", "assessment_status")
    assert tuple(d[k] for k in keys) == expected
    data = _dashboard(env)
    assert tuple(data["damage_reports"][0][k] for k in keys) == expected
    item = data["relief_queue"][0]
    assert (item["triage_priority"], item["priority_score"]) == (urgency, score)
    slip = env.c.get(f"/api/damage-report/{d['report_id']}", headers=env.officer).json()["data"]
    assert slip["claim_slip"]["triage_priority"] == urgency
    assert _dashboard(env, env.other_officer)["damage_reports"] == []
    assert env.c.get(f"/api/damage-report/{d['report_id']}",
                     headers=env.other_officer).status_code == 404


def test_triage_multipart_report(env, monkeypatch):
    _fake_nova(monkeypatch, triage=lambda rep: _out(**_triage()))
    r = env.c.post("/api/damage-report", headers=env.farmer,
                   data={"description": "Paddy flooded", "acres_affected": "2.5"},
                   files={"photo": ("p.jpg", JPEG, "image/jpeg")})
    assert r.status_code == 201, r.text
    assert r.json()["data"]["urgency"] == "HIGH" and r.json()["data"]["has_photo"] is True


def _raising(exc):
    def triage(_report):
        raise exc

    return triage


@pytest.mark.parametrize("triage", [
    _raising(RuntimeError("provider down")),
    _raising(ValueError("bad")),
    lambda r: _out(**_triage(urgency="CRITICAL")),
    lambda r: _out(**_triage(score=True)),
    lambda r: _out(**_triage(score=101)),
    lambda r: _out(**_triage(score="70")),
    lambda r: _out(**_triage(reason="  ")),
    lambda r: _out(**_triage(is_fallback="no")),
    lambda r: _out(urgency="LOW"),
    lambda r: SimpleNamespace(model_dump=lambda: None),
    # nova_ai's offline placeholder is not an assessment.
    lambda r: _out(**_triage(urgency="MEDIUM", score=40, is_fallback=True)),
])
def test_report_survives_triage_failure(env, monkeypatch, triage):
    _fake_nova(monkeypatch, triage=triage)
    d = _submit(env)
    assert d["assessment_status"] == "unavailable"
    assert d["urgency"] is None and d["priority_score"] is None
    assert "manual officer review" in d["reason"]
    assert _rows("SELECT COUNT(*) AS n FROM damage_reports")[0]["n"] == 1


def test_report_survives_triage_timeout(env, monkeypatch):
    from backend import ai_adapter

    _fake_nova(monkeypatch, triage=lambda rep: time.sleep(1.0) or _out(**_triage()))
    monkeypatch.setattr(ai_adapter, "_deadline_s", lambda: 0.1)
    assert _submit(env)["assessment_status"] == "unavailable"


def test_report_is_committed_and_database_unlocked_during_ai_call(env, monkeypatch):
    from backend.db import get_connection

    seen = {}

    def triage(_report):
        conn = get_connection()
        try:
            conn.execute("PRAGMA busy_timeout=0")
            conn.execute("BEGIN IMMEDIATE")  # raises if the request holds a write lock
            seen["status"] = conn.execute(
                "SELECT assessment_status FROM damage_reports").fetchone()[0]
            conn.rollback()
        finally:
            conn.close()
        return _out(**_triage())

    _fake_nova(monkeypatch, triage=triage)
    assert _submit(env)["assessment_status"] == "completed"
    assert seen == {"status": "pending"}


def test_relief_queue_review_order(env, monkeypatch):
    results = {"low": _triage("LOW", 10), "medium": _triage("MEDIUM", 40),
               "high-small": _triage("HIGH", 73), "high-big": _triage("HIGH", 99),
               "unread": _triage("MEDIUM", 40, is_fallback=True)}
    _fake_nova(monkeypatch, triage=lambda rep: _out(**results[rep["description"]]))
    for name in results:
        _submit(env, description=name)
    order = [i["description"] for i in _dashboard(env)["relief_queue"]]
    assert order == ["high-big", "high-small", "unread", "medium", "low"]


def test_migration_keeps_reports_made_before_triage(tmp_path, monkeypatch):
    reload_backend(monkeypatch, tmp_path)
    import backend.db as db

    all_migrations = db.MIGRATIONS
    monkeypatch.setattr(db, "MIGRATIONS",
                        [m for m in all_migrations if m[0] < "016"])
    seed_user("+94771100021", "farmer", "KAL-BUL")
    conn = db.get_connection()
    try:
        with conn:
            conn.execute("INSERT INTO damage_reports (user_id, ds_id, description) "
                         "VALUES (1, 'KAL-BUL', 'old report')")
        monkeypatch.setattr(db, "MIGRATIONS", all_migrations)
        db.init_schema(conn)
        db.init_schema(conn)  # idempotent
        row = dict(conn.execute("SELECT * FROM damage_reports").fetchone())
    finally:
        conn.close()
    assert row["description"] == "old report" and row["assessment_status"] == "not_requested"
    assert row["triage_urgency"] is None and row["triage_priority_score"] is None


# ---------------------------------------------------------------------------
# B. Triage and image features (real nova_ai, cache mode)
# ---------------------------------------------------------------------------

def test_real_triage_demo_inputs_and_unrecorded_report(real_ai):
    matches = 0
    reports = _demo_inputs()["triage_reports"]
    for index, item in enumerate(reports):
        farmer = seed_user(f"+9477110003{index}", "farmer", item["ds_id"])
        r = real_ai.post("/api/damage-report", headers=bearer(farmer, "farmer", item["ds_id"]),
                         json={k: item[k] for k in ("description", "crop_id", "acres_affected")})
        d = r.json()["data"]
        assert d["assessment_status"] == "completed", item["id"]
        matches += d["urgency"] == item["expected_urgency"]
    assert matches >= 5, f"only {matches}/{len(reports)} urgencies match M4's expectations"

    farmer = seed_user("+94771100041", "farmer", "KAL-BUL")
    r = real_ai.post("/api/damage-report", headers=bearer(farmer, "farmer", "KAL-BUL"),
                     json={"description": "Something nobody recorded"})
    assert r.status_code == 201
    assert r.json()["data"]["assessment_status"] == "unavailable"


def test_real_plant_doctor_and_soil_cache_hits(real_ai, monkeypatch):
    import backend.weather_service as ws
    from backend.tests.test_ai_routes import forecast_payload

    monkeypatch.setattr(ws, "_http_get", lambda url, params: forecast_payload(rain=2.0, prob=80))
    demo = _demo_inputs()
    leaf, soil = demo["plant_doctor"][0], demo["soil_vision"][0]
    farmer = seed_user("+94771100051", "farmer", soil["ds_id"])
    h = bearer(farmer, "farmer", soil["ds_id"])

    r = real_ai.post("/api/plant-doctor", headers=h,
                     data={"crop": leaf["crop_id"], "lang": leaf["lang"]},
                     files={"image": ("l.jpg", (REPO / leaf["image_path"]).read_bytes(), "image/jpeg")})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["is_fallback"] is False
    assert r.json()["data"]["spray_now"] is False  # 80 % rain: Rain Guard holds

    r = real_ai.post("/api/crop-plan", headers=h,
                     data={"budget_rs": soil["budget_rs"], "acres": soil["acres"], "lang": soil["lang"]},
                     files={"image": ("s.jpg", (REPO / soil["image_path"]).read_bytes(), "image/jpeg")})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["is_fallback"] is False and r.json()["data"]["top_crops"]


# ---------------------------------------------------------------------------
# C. Demo seed alignment and geographic isolation
# ---------------------------------------------------------------------------

def test_seed_places_demo_farmers_in_dataset_divisions(tmp_path, monkeypatch):
    with _client(tmp_path, monkeypatch, NOVA_DATA_DIR=str(DATA_DIR)) as c:
        from backend import manage

        assert manage.main(["seed-demo"]) == 0
        count = "SELECT (SELECT COUNT(*) FROM users) u, (SELECT COUNT(*) FROM plots) p"
        first = _rows(count)
        assert manage.main(["seed-demo"]) == 0
        assert _rows(count) == first

        two = _rows("SELECT id, ds_id FROM users WHERE phone = '+94700000002'")[0]
        assert two["ds_id"] == "KAL-AGA"
        assert {p["ds_id"] for p in _rows("SELECT ds_id FROM plots WHERE user_id = ?",
                                          (two["id"],))} == {"KAL-AGA"}

        dataset = json.loads((DATA_DIR / "sample_farmers.json").read_text(encoding="utf-8"))
        for index, ds_id in enumerate(("KAL-BUL", "KAL-AGA", "ANU-NUW")):
            officer = seed_user(f"+9477110006{index}", "officer", ds_id)
            r = c.post("/api/alerts/send", headers=bearer(officer, "officer", ds_id),
                       json={"message": "TEST clear drains", "lang": "en", "ds_id": "NUE-NUE"})
            data = r.json()["data"]
            expected = sum(1 for f in dataset["farmers"] if f["ds_id"] == ds_id)
            assert (data["ds_id"], data["recipient_count"], data["dry_run"]) == (ds_id, expected, True)


def test_builtin_roster_matches_dataset_for_shared_numbers():
    from backend.manage import DEMO_FARMERS

    dataset = json.loads((DATA_DIR / "sample_farmers.json").read_text(encoding="utf-8"))
    by_phone = {f["phone"]: f["ds_id"] for f in dataset["farmers"]}
    assert {p: by_phone[p] for p, _ in DEMO_FARMERS} == dict(DEMO_FARMERS)


# ---------------------------------------------------------------------------
# D. Two-way SMS replies (signed test requests; no provider involved)
# ---------------------------------------------------------------------------

@pytest.fixture
def inbound(tmp_path, monkeypatch):
    with _client(tmp_path, monkeypatch, TWILIO_AUTH_TOKEN=AUTH_TOKEN,
                 SMS_INBOUND_URL=INBOUND_URL) as c:
        farmer = seed_user("+94771100071", "farmer", "KAL-BUL")
        officer = seed_user("+94771100072", "officer", "KAL-BUL")
        other = seed_user("+94771100073", "officer", "KAL-AGA")
        yield SimpleNamespace(
            c=c, farmer_id=farmer,
            officer=bearer(officer, "officer", "KAL-BUL"),
            other_officer=bearer(other, "officer", "KAL-AGA"),
        )


def _reply(c, body, sid, sender="+94771100071", signature=None):
    params = {"MessageSid": sid, "From": sender, "Body": body}
    if signature is None:
        signature = RequestValidator(AUTH_TOKEN).compute_signature(INBOUND_URL, params)
    return c.post("/api/sms/inbound", data=params, headers={"X-Twilio-Signature": signature})


def test_inbound_disabled_until_configured(env):
    r = env.c.post("/api/sms/inbound", data={"MessageSid": "SM1", "From": "+94771100001", "Body": "1"})
    assert r.status_code == 503


@pytest.mark.parametrize("signature", ["", "forged"])
def test_inbound_rejects_unsigned_requests(inbound, signature):
    assert _reply(inbound.c, "2", "SM1", signature=signature).status_code == 401
    assert _rows("SELECT * FROM sms_replies") == []
    assert _rows("SELECT * FROM damage_reports") == []


def test_reply_one_is_correlated_once_and_credits_nothing(inbound):
    sent = inbound.c.post("/api/alerts/send", headers=inbound.officer,
                          json={"message": "TEST clear drains", "lang": "en"}).json()["data"]
    for _ in range(2):  # second call is a replay of the same MessageSid
        r = _reply(inbound.c, " 1 ", "SM-one")
        assert r.status_code == 200 and r.headers["content-type"].startswith("application/xml")
    rows = _rows("SELECT * FROM sms_replies")
    assert len(rows) == 1
    assert (rows[0]["user_id"], rows[0]["reply_code"], rows[0]["dispatch_id"]) == (
        inbound.farmer_id, "1", sent["dispatch_id"])
    assert _rows("SELECT * FROM todo_log") == []

    data = _dashboard(inbound)
    assert data["sms_stats"]["reply_1_confirmed"] == 1
    assert data["sms_stats"]["two_way_status"] == "webhook_configured"
    assert [x["user_id"] for x in data["sms_replies"]] == [inbound.farmer_id]
    other = _dashboard(inbound, inbound.other_officer)
    assert other["sms_replies"] == [] and other["sms_stats"]["total_replies"] == 0


def test_reply_two_opens_one_sos_report_per_day(inbound):
    assert _reply(inbound.c, "2", "SM-a").status_code == 200
    assert _reply(inbound.c, "2", "SM-b").status_code == 200
    reports = _rows("SELECT ds_id, user_id, assessment_status FROM damage_reports")
    assert reports == [{"ds_id": "KAL-BUL", "user_id": inbound.farmer_id,
                        "assessment_status": "not_requested"}]
    assert len(_dashboard(inbound)["relief_queue"]) == 1


def test_reply_from_unknown_number_is_ignored(inbound):
    assert _reply(inbound.c, "2", "SM-x", sender="+94779999999").status_code == 200
    assert _rows("SELECT * FROM sms_replies") == []


# ---------------------------------------------------------------------------
# G. Test #3: consenting recipients, DS scope, cooldown (recording fake provider)
# ---------------------------------------------------------------------------

def test_real_send_path_reaches_only_the_officers_division(tmp_path, monkeypatch):
    sent = []
    fake = SimpleNamespace(messages=SimpleNamespace(create=lambda **kw: sent.append(kw["to"])))
    with _client(tmp_path, monkeypatch, DEMO_MODE="0", OFFICER_INVITES_ENABLED="1",
                 SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", TWILIO_ACCOUNT_SID="ACtest",
                 TWILIO_AUTH_TOKEN=AUTH_TOKEN, TWILIO_FROM_NUMBER="NovaTest") as c:
        from backend import manage, sms
        from backend.db import get_connection
        from backend.invites import issue_invite

        monkeypatch.setattr(sms, "_twilio_client_factory", lambda: fake)
        enroll = ["enroll-test-recipient", "--confirm-consent",
                  "--evidence", "owner confirmed in person"]
        for phone, ds_id in (("0771200001", "KAL-BUL"), ("0771200002", "KAL-BUL"),
                             ("0771200003", "ANU-NUW")):
            assert manage.main([*enroll, "--phone", phone, "--ds", ds_id]) == 0
        # Same person again is harmless; a different DS is refused, not reassigned.
        assert manage.main([*enroll, "--phone", "0771200001", "--ds", "KAL-BUL"]) == 0
        assert manage.main([*enroll, "--phone", "0771200001", "--ds", "ANU-NUW"]) == 2

        conn = get_connection()
        try:
            code = issue_invite(conn, "KAL-BUL", 1)["code"]
        finally:
            conn.close()
        claim = c.post("/api/auth/officer-claim", json={
            "phone": "0771200009", "password": "OfficerPass#2026", "claim_code": code})
        assert claim.status_code == 201, claim.text
        h = {"Authorization": f"Bearer {claim.json()['data']['token']}"}

        body = {"message": "TEST ONLY - no real flood. Please ignore.", "lang": "en",
                "ds_id": "ANU-NUW"}
        r = c.post("/api/alerts/send", headers=h, json=body)
        assert r.status_code == 200, r.text
        assert (r.json()["data"]["ds_id"], r.json()["data"]["sent_count"]) == ("KAL-BUL", 2)
        assert sorted(sent) == ["+94771200001", "+94771200002"]

        assert c.post("/api/alerts/send", headers=h, json=body).status_code == 429
        assert len(sent) == 2

        assert manage.main(["revoke-test-recipients"]) == 0
        assert _rows("SELECT COUNT(*) AS n FROM users WHERE sms_consent_at IS NOT NULL")[0]["n"] == 0


@pytest.mark.parametrize("argv", [
    ["--phone", "0771200011", "--ds", "KAL-BUL"],                          # no consent flag
    ["--phone", "+94700000001", "--ds", "KAL-BUL", "--confirm-consent"],   # synthetic
    ["--phone", "12345", "--ds", "KAL-BUL", "--confirm-consent"],
    ["--phone", "0771200011", "--ds", "XXX-YYY", "--confirm-consent"],
    ["--phone", "0771200012", "--ds", "KAL-BUL", "--confirm-consent"],     # existing demo account
])
def test_enrolment_refusals_change_nothing(tmp_path, monkeypatch, argv):
    reload_backend(monkeypatch, tmp_path)
    from backend import manage

    seed_user("+94771200012", "farmer", "KAL-BUL")
    before = _rows("SELECT * FROM users")
    evidence = ["--evidence", "owner confirmed in person"]
    assert manage.main(["enroll-test-recipient", *evidence, *argv]) == 2
    assert _rows("SELECT * FROM users") == before


# ---------------------------------------------------------------------------
# F. Rate-limit key behind a reverse proxy
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("trust,expected", [("1", "203.0.113.9"), ("0", "testclient")])
def test_rate_limit_key(tmp_path, monkeypatch, trust, expected):
    with _client(tmp_path, monkeypatch, TRUST_PROXY_HEADERS=trust) as c:
        from backend.routes import auth

        keys = []
        monkeypatch.setattr(auth.login_ip_limiter, "hit", lambda k: keys.append(k) or False)
        c.post("/api/auth/login", json={"phone": "0771200099", "password": "x"},
               headers={"X-Forwarded-For": "1.2.3.4, 203.0.113.9"})
        assert keys == [expected]


def test_rate_limit_key_ignores_a_client_supplied_first_header_line(tmp_path, monkeypatch):
    """A client can send its own X-Forwarded-For line; only the final entry is the proxy's."""
    with _client(tmp_path, monkeypatch, TRUST_PROXY_HEADERS="1") as c:
        from backend.routes import auth

        keys = []
        monkeypatch.setattr(auth.login_ip_limiter, "hit", lambda k: keys.append(k) or False)
        c.post("/api/auth/login", json={"phone": "0771200099", "password": "x"},
               headers=[("X-Forwarded-For", "1.2.3.4"), ("X-Forwarded-For", "203.0.113.9")])
        assert keys == ["203.0.113.9"]


# ---------------------------------------------------------------------------
# Dataset cache freshness
# ---------------------------------------------------------------------------

def test_dataset_cache_notices_a_rewrite_within_one_timestamp_tick(tmp_path, monkeypatch):
    """Two writes can share an mtime on coarse filesystem clocks (seen on Windows)."""
    reload_backend(monkeypatch, tmp_path)
    from backend import datasets

    path = tmp_path / "data" / "sample.json"
    path.write_text('{"review_status": "needs_expert_review"}', encoding="utf-8")
    first = path.stat()
    assert datasets.load_json("sample.json")["review_status"] == "needs_expert_review"
    path.write_text('{"review_status": "approved"}', encoding="utf-8")
    os.utime(path, ns=(first.st_atime_ns, first.st_mtime_ns))
    assert datasets.load_json("sample.json")["review_status"] == "approved"
