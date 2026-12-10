"""Notify.lk provider (SMS_PROVIDER=notify_lk). HTTP is faked: no SMS is ever sent."""

import logging

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.tests._helpers import reload_backend

USER_ID = "notify-user-7731"
API_KEY = "notify-key-Qm4Zt81xP"
PHONE = "0771300001"
ENGLISH = "TEST ONLY - no real flood. Please ignore."
SINHALA = "TEST ONLY - පරීක්ෂණ පණිවිඩයකි."


class FakeNotify:
    """Stands in for httpx.post and records every request."""

    def __init__(self):
        self.calls = []
        self.reply = lambda: httpx.Response(200, json={"status": "success", "data": "Sent"})

    def __call__(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return self.reply()


def _officer_headers(client):
    from backend import manage
    from backend.db import get_connection
    from backend.invites import issue_invite

    assert manage.main(["enroll-test-recipient", "--confirm-consent", "--evidence",
                        "owner confirmed in person", "--phone", PHONE, "--ds", "KAL-BUL"]) == 0
    conn = get_connection()
    try:
        code = issue_invite(conn, "KAL-BUL", 1)["code"]
    finally:
        conn.close()
    claim = client.post("/api/auth/officer-claim", json={
        "phone": "0771300009", "password": "OfficerPass#2026", "claim_code": code})
    assert claim.status_code == 201, claim.text
    return {"Authorization": f"Bearer {claim.json()['data']['token']}"}


@pytest.fixture
def app(tmp_path, monkeypatch, request):
    env = {"DEMO_MODE": "0", "OFFICER_INVITES_ENABLED": "1", "SMS_DRY_RUN": "0",
           "SMS_REAL_SEND_APPROVED": "1", "SMS_PROVIDER": "notify_lk",
           "NOTIFY_USER_ID": USER_ID, "NOTIFY_API_KEY": API_KEY, **getattr(request, "param", {})}
    reload_backend(monkeypatch, tmp_path, **env)
    import backend.main as main_mod
    from backend import sms

    fake = FakeNotify()
    monkeypatch.setattr(httpx, "post", fake)

    def no_twilio():
        raise AssertionError("Twilio must not be used with SMS_PROVIDER=notify_lk")

    monkeypatch.setattr(sms, "_twilio_client_factory", no_twilio)
    with TestClient(main_mod.app) as c:
        headers = _officer_headers(c)

        def send(message=ENGLISH, lang="en"):
            return c.post("/api/alerts/send", headers=headers, json={"message": message, "lang": lang})

        yield send, fake


def test_success_posts_a_form_body_without_unicode_flag(app):
    send, fake = app
    data = send().json()["data"]
    assert (data["status"], data["sent_count"], data["failed_count"]) == ("sent", 1, 0)
    assert fake.calls == [("https://app.notify.lk/api/v1/send", {
        "data": {"user_id": USER_ID, "api_key": API_KEY, "sender_id": "NotifyDEMO",
                 "to": "94771300001", "message": ENGLISH},
        "timeout": 15,
    })]
    assert send().status_code == 429  # cooldown still applies
    assert len(fake.calls) == 1


def test_non_gsm_message_sets_the_unicode_flag(app):
    send, fake = app
    data = send(SINHALA, "si").json()["data"]
    assert (data["encoding"] != "GSM-7", data["sent_count"]) == (True, 1)
    assert fake.calls[0][1]["data"]["type"] == "unicode"


def _timeout():
    raise httpx.ReadTimeout(f"timed out sending to 94771300001 with {API_KEY}")


@pytest.mark.parametrize("reply", [
    lambda: httpx.Response(401, json={"status": "error", "errors": ["bad key"]}),
    lambda: httpx.Response(200, json={"status": "error"}),
    lambda: httpx.Response(200, text="<html>maintenance</html>"),
    lambda: httpx.Response(200, json=["success"]),
    lambda: httpx.Response(500),
    _timeout,
], ids=["rejected", "error-status", "not-json", "unexpected-json", "server-error", "timeout"])
def test_failure_is_counted_and_logs_nothing_sensitive(app, caplog, reply):
    send, fake = app
    fake.reply = reply
    with caplog.at_level(logging.DEBUG):
        data = send().json()["data"]
    assert (data["status"], data["sent_count"], data["failed_count"]) == ("failed", 0, 1)
    assert len(fake.calls) == 1  # never retried
    assert "SMS send failed" in caplog.text
    for secret in (API_KEY, USER_ID, "771300001"):
        assert secret not in caplog.text


@pytest.mark.parametrize("app", [{"NOTIFY_API_KEY": ""}], indirect=True)
def test_missing_credentials_are_reported_not_sent(app):
    send, fake = app
    r = send()
    assert (r.status_code, r.json()["error"]["code"]) == (503, "SERVICE_UNAVAILABLE")
    assert fake.calls == []


@pytest.mark.parametrize("app", [
    {"SMS_DRY_RUN": "1"},
    {"SMS_REAL_SEND_APPROVED": "0"},
], indirect=True, ids=["dry-run", "not-approved"])
def test_closed_gate_never_contacts_the_provider(app):
    send, fake = app
    data = send().json()["data"]
    assert (data["dry_run"], data["status"]) == (True, "dry_run")
    assert fake.calls == []


def test_preview_reports_the_selected_provider(app, capsys):
    from backend import manage

    assert manage.main(["preview-recipients", "--ds", "KAL-BUL"]) == 0
    assert "sms_provider=notify_lk provider_configured=1" in capsys.readouterr().out


def test_unknown_provider_stops_startup(tmp_path, monkeypatch):
    with pytest.raises(RuntimeError, match="SMS_PROVIDER"):
        reload_backend(monkeypatch, tmp_path, SMS_PROVIDER="notifylk")
    monkeypatch.setenv("SMS_PROVIDER", "twilio")
    reload_backend(monkeypatch, tmp_path)  # leave clean modules for later tests
