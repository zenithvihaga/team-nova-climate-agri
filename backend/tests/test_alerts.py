"""POST /api/alerts/send: dry-run, cooldown, recipient isolation, segmentation, provider failures."""

import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import bearer, make_sms_eligible, reload_backend, seed_user

MSG = {"message": "Heavy rain expected tonight. Clear field drains and delay fertilizer.", "lang": "en"}


@pytest.fixture
def make_client(tmp_path, monkeypatch):
    def _make(**env):
        reload_backend(monkeypatch, tmp_path, **env)
        import backend.main as main_mod
        import backend.sms as sms

        def _no_twilio():
            raise AssertionError("Twilio client must not be constructed")

        monkeypatch.setattr(sms, "_twilio_client_factory", _no_twilio)
        return TestClient(main_mod.app)

    return _make


def _seed_world():
    officer = seed_user("+94770000501", "officer", "KAL-BUL")
    seed_user("+94700000011", "farmer", "KAL-BUL")
    seed_user("+94700000012", "farmer", "KAL-BUL")
    seed_user("+94700000013", "farmer", "KAL-AGA")              # other DS
    seed_user("+94700000014", "farmer", "KAL-BUL", is_demo=0)   # other identity class
    seed_user("+94770000502", "officer", "KAL-BUL", is_demo=0)
    return officer


# ---------------------------------------------------------------------------
# Segmentation unit tests
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("text,encoding,segments", [
    ("a" * 160, "GSM-7", 1),
    ("a" * 161, "GSM-7", 2),
    ("a" * 306, "GSM-7", 2),
    ("a" * 307, "GSM-7", 3),
    ("{" * 80, "GSM-7", 1),        # extension chars count double: 160 units
    ("{" * 81, "GSM-7", 2),
    ("අ" * 70, "UCS-2", 1),
    ("අ" * 71, "UCS-2", 2),
    ("அ" * 134, "UCS-2", 2),
    ("அ" * 135, "UCS-2", 3),
    ("Rain 😀", "UCS-2", 1),        # emoji -> UCS-2 surrogate pair (2 units)
])
def test_segment_analysis(text, encoding, segments):
    from backend.sms import analyse

    info = analyse(text)
    assert info["encoding"] == encoding and info["segments"] == segments


def test_emoji_counts_two_utf16_units():
    from backend.sms import analyse

    assert analyse("😀")["units"] == 2


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------

def test_dry_run_targets_only_officer_ds_and_identity_class(make_client):
    with make_client() as c:
        officer = _seed_world()
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 200, r.text
        d = r.json()["data"]
        assert d["ds_id"] == "KAL-BUL"
        assert d["recipient_count"] == 2      # demo farmers in KAL-BUL only
        assert d["dry_run"] is True and d["status"] == "dry_run"
        assert d["sent_count"] == 0 and d["encoding"] == "GSM-7" and d["segments"] == 1
        assert d["cooldown_until"]
        assert "+947" not in r.text           # phone numbers never returned


def test_body_ds_id_is_ignored(make_client):
    with make_client() as c:
        officer = _seed_world()
        r = c.post("/api/alerts/send", json={**MSG, "ds_id": "KAL-AGA"}, headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.json()["data"]["ds_id"] == "KAL-BUL"


def test_cooldown_blocks_second_dispatch(make_client):
    with make_client() as c:
        officer = _seed_world()
        h = bearer(officer, "officer", "KAL-BUL")
        assert c.post("/api/alerts/send", json=MSG, headers=h).status_code == 200
        r = c.post("/api/alerts/send", json={**MSG, "message": "Different text."}, headers=h)
        assert r.status_code == 429
        assert r.json()["error"]["code"] == "SMS_COOLDOWN"


def test_cooldown_is_per_ds(make_client):
    with make_client() as c:
        officer = _seed_world()
        other = seed_user("+94770000503", "officer", "KAL-AGA")
        assert c.post("/api/alerts/send", json=MSG, headers=bearer(officer, "officer", "KAL-BUL")).status_code == 200
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(other, "officer", "KAL-AGA"))
        assert r.status_code == 200 and r.json()["data"]["recipient_count"] == 1


def test_zero_cooldown_allows_repeat(make_client):
    with make_client(SMS_COOLDOWN_MIN="0") as c:
        officer = _seed_world()
        h = bearer(officer, "officer", "KAL-BUL")
        assert c.post("/api/alerts/send", json=MSG, headers=h).status_code == 200
        assert c.post("/api/alerts/send", json=MSG, headers=h).status_code == 200


def test_no_recipients_does_not_start_cooldown(make_client):
    with make_client() as c:
        officer = seed_user("+94770000504", "officer", "NUE-HAN")
        h = bearer(officer, "officer", "NUE-HAN")
        r = c.post("/api/alerts/send", json=MSG, headers=h)
        assert r.json()["data"]["status"] == "no_recipients"
        assert c.post("/api/alerts/send", json=MSG, headers=h).status_code == 200


@pytest.mark.parametrize("message", [
    "   ",
    "Expect 40mm of rain tonight",
    "Expect 40 mm of rain",
    "වැසි මි.මී. 40 ක් බලාපොරොත්තු වේ",
    "bell\x07char",
    "a" * 307,                 # 3 GSM-7 segments
    "අ" * 135,                 # 3 UCS-2 segments
])
def test_invalid_messages_rejected(make_client, message):
    with make_client() as c:
        officer = _seed_world()
        r = c.post("/api/alerts/send", json={"message": message, "lang": "en"},
                   headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 422, message
        assert r.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("lang,text", [
    ("si", "අද රාත්‍රියේ තද වැසි. කාණු පිරිසිදු කරන්න."),
    ("ta", "இன்று இரவு கனமழை. வடிகால்களை சுத்தம் செய்யவும்."),
])
def test_sinhala_and_tamil_messages_accepted(make_client, lang, text):
    with make_client() as c:
        officer = _seed_world()
        r = c.post("/api/alerts/send", json={"message": text, "lang": lang},
                   headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 200
        assert r.json()["data"]["encoding"] == "UCS-2" and r.json()["data"]["lang"] == lang


def test_authorization(make_client):
    with make_client() as c:
        _seed_world()
        farmer = seed_user("+94700000099", "farmer", "KAL-BUL")
        assert c.post("/api/alerts/send", json=MSG).status_code == 401
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(farmer, "farmer", "KAL-BUL"))
        assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN_ROLE"


def test_demo_officer_never_sends_real_sms_even_if_dry_run_off(make_client):
    with make_client(SMS_DRY_RUN="0", DEMO_MODE="1", TWILIO_ACCOUNT_SID="AC_test",
                     TWILIO_AUTH_TOKEN="tok", TWILIO_FROM_NUMBER="+10000000000") as c:
        officer = _seed_world()
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 200 and r.json()["data"]["dry_run"] is True


def test_production_send_uses_provider_and_records_failures(tmp_path, monkeypatch):
    # SMS_REAL_SEND_APPROVED is the second, independent gate added in DEV-008:
    # clearing SMS_DRY_RUN alone no longer authorises real traffic.
    reload_backend(monkeypatch, tmp_path, SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1",
                   DEMO_MODE="0", TWILIO_ACCOUNT_SID="AC_test",
                   TWILIO_AUTH_TOKEN="tok", TWILIO_FROM_NUMBER="+10000000000")
    import backend.main as main_mod
    import backend.sms as sms

    sent_to = []

    class FakeMessages:
        def create(self, to, from_, body):
            if to.endswith("16"):
                raise RuntimeError("provider rejected")
            sent_to.append(to)

    class FakeClient:
        messages = FakeMessages()

    monkeypatch.setattr(sms, "_twilio_client_factory", lambda: FakeClient())
    with TestClient(main_mod.app) as c:
        officer = seed_user("+94770000601", "officer", "KAL-BUL", is_demo=0)
        # NOT +947000000xx: that block is M4's reserved synthetic range and is
        # now blocked from real delivery whatever an account's class says, which
        # is the QA-007 P1-E finding. These are ordinary subscriber numbers.
        seed_user("+94771115015", "farmer", "KAL-BUL", is_demo=0)
        seed_user("+94771115016", "farmer", "KAL-BUL", is_demo=0)
        seed_user("+94771115017", "farmer", "KAL-BUL", is_demo=1)  # demo farmer: excluded
        make_sms_eligible("+94771115015", "+94771115016")
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(officer, "officer", "KAL-BUL"))
        d = r.json()["data"]
        assert r.status_code == 200
        assert d["dry_run"] is False and d["status"] == "partial"
        assert d["recipient_count"] == 2 and d["sent_count"] == 1 and d["failed_count"] == 1
        assert sent_to == ["+94771115015"]


def test_production_without_credentials_is_503(make_client):
    with make_client(SMS_DRY_RUN="0", SMS_REAL_SEND_APPROVED="1", DEMO_MODE="0") as c:
        officer = seed_user("+94770000602", "officer", "KAL-BUL", is_demo=0)
        r = c.post("/api/alerts/send", json=MSG, headers=bearer(officer, "officer", "KAL-BUL"))
        assert r.status_code == 503 and r.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_concurrent_dispatch_only_one_passes_cooldown(make_client):
    from concurrent.futures import ThreadPoolExecutor

    with make_client() as c:
        officer = _seed_world()
        h = bearer(officer, "officer", "KAL-BUL")
        with ThreadPoolExecutor(max_workers=5) as pool:
            codes = list(pool.map(lambda _: c.post("/api/alerts/send", json=MSG, headers=h).status_code, range(5)))
        assert codes.count(200) == 1 and codes.count(429) == 4


def test_dashboard_shows_sms_history(make_client):
    with make_client() as c:
        officer = _seed_world()
        h = bearer(officer, "officer", "KAL-BUL")
        c.post("/api/alerts/send", json=MSG, headers=h)
        hist = c.get("/api/officer/dashboard", headers=h).json()["data"]["sms_history"]
        assert len(hist) == 1 and hist[0]["status"] == "dry_run" and hist[0]["dry_run"] == 1
