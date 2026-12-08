"""SMS encoding, segmentation, cooldown and dispatch.

Real SMS is sent ONLY when every condition holds:
  SMS_DRY_RUN=0, SMS_REAL_SEND_APPROVED=1, DEMO_MODE!=1, the officer is a
  production identity, the selected SMS_PROVIDER (Twilio or Notify.lk) has all its
  credentials, and the recipient passes recipient_eligibility(). Otherwise the
  dispatch is a dry run that records counts but contacts no provider.
"""

from __future__ import annotations

import hashlib
import logging
import math
import re
import sqlite3
from datetime import datetime, timedelta, timezone

import httpx

from .config import settings
from .phone import is_canonical, is_synthetic_placeholder

logger = logging.getLogger(__name__)

GSM7_BASIC = (
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?"
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
)
GSM7_EXTENSION = "^{}\\[~]|€\f"
_GSM7_BASIC_SET = frozenset(GSM7_BASIC)
_GSM7_EXT_SET = frozenset(GSM7_EXTENSION)

GSM7_SINGLE, GSM7_MULTI = 160, 153
UCS2_SINGLE, UCS2_MULTI = 70, 67

# Raw rainfall units are not farmer-friendly (team rule: no raw "mm" in SMS).
_RAW_MM_RE = re.compile(
    r"(?i)(?:\d+(?:[.,]\d+)?\s*)?(?:(?<![A-Za-z])mm\b|millimet(?:re|er)s?\b|මිලිමීටර|මි\.\s*මී|மில்லிமீட்டர்|மி\.\s*மீ)"
)
_CONTROL_RE = re.compile(r"[\x00-\x09\x0b-\x1f\x7f]")

ACTIVE_STATUSES = ("dispatching", "dry_run", "sent", "partial")
TEST_RECIPIENT_PROVENANCE = "test_recipient"
PROVIDER_TIMEOUT_S = 15
NOTIFY_LK_URL = "https://app.notify.lk/api/v1/send"


class SmsValidationError(ValueError):
    pass


def analyse(text: str) -> dict:
    """Return encoding, code units and actual segment count for `text`."""
    if all(ch in _GSM7_BASIC_SET or ch in _GSM7_EXT_SET for ch in text):
        units = sum(2 if ch in _GSM7_EXT_SET else 1 for ch in text)
        segments = 1 if units <= GSM7_SINGLE else math.ceil(units / GSM7_MULTI)
        return {"encoding": "GSM-7", "units": units, "segments": segments}
    units = len(text.encode("utf-16-le")) // 2
    segments = 1 if units <= UCS2_SINGLE else math.ceil(units / UCS2_MULTI)
    return {"encoding": "UCS-2", "units": units, "segments": segments}


def validate_message(text: str) -> tuple[str, dict]:
    message = text.strip()
    if not message:
        raise SmsValidationError("message must not be blank")
    if _CONTROL_RE.search(message):
        raise SmsValidationError("message contains control characters")
    if _RAW_MM_RE.search(message):
        raise SmsValidationError("message must not contain raw rainfall units such as 'mm'")
    info = analyse(message)
    if info["segments"] > settings.sms_max_segments:
        raise SmsValidationError(
            f"message needs {info['segments']} {info['encoding']} segments; "
            f"maximum is {settings.sms_max_segments}"
        )
    return message, info


def _now() -> datetime:
    return datetime.now(tz=timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _parse(ts: str) -> datetime:
    for fmt in ("%Y-%m-%dT%H:%M:%S.%fZ", "%Y-%m-%dT%H:%M:%SZ"):
        try:
            return datetime.strptime(ts, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    raise ValueError(f"unparseable timestamp {ts!r}")


def inbound_configured() -> bool:
    """The reply webhook works only with a signing token and its public URL."""
    return bool(settings.twilio_auth_token and settings.sms_inbound_url)


def real_sms_allowed(officer_is_demo: bool) -> bool:
    """True only when every independent gate for real delivery is open.

    SMS_REAL_SEND_APPROVED is a second switch beside SMS_DRY_RUN (QA007-C05):
    clearing the dry-run flag alone must not authorise real traffic, because the
    verified-ownership and consent policy that governs it is not approved yet.
    """
    return (
        (not settings.sms_dry_run)
        and settings.sms_real_send_approved
        and (not settings.demo_mode)
        and (not officer_is_demo)
    )


def recipient_eligibility(row: sqlite3.Row | dict) -> tuple[bool, str | None]:
    """Decide whether one farmer record may receive a REAL message.

    A probe selected a production-labelled account whose number was one of M4's
    synthetic placeholders, so account class alone is not a sufficient test
    (QA-007 P1-E). Independent conditions that must all hold:

    * the number is not a documented synthetic placeholder -- checked first and
      regardless of ``is_demo``, because nobody has shown those numbers are
      unassigned;
    * the account is an approved controlled-test recipient (enrolled with
      ``manage enroll-test-recipient``, at most two in Kalutara and one in
      Anuradhapura);
    * phone ownership has been verified (``phone_verified_at``);
    * the farmer has consented to alerts (``sms_consent_at``).

    Ordinary registration records consent only, never ownership, so it can never
    make an account eligible for real delivery.
    """
    phone_value = row["phone"] if not isinstance(row, dict) else row.get("phone")
    if is_synthetic_placeholder(phone_value):
        return False, "synthetic_placeholder_number"
    if not is_canonical(phone_value):
        return False, "non_canonical_number"
    if not _value(row, "phone_verified_at"):
        return False, "phone_ownership_unverified"
    if not _value(row, "sms_consent_at"):
        return False, "no_sms_consent"
    if _value(row, "provenance") != TEST_RECIPIENT_PROVENANCE:
        return False, "not_an_approved_test_recipient"
    return True, None


def _value(row: sqlite3.Row | dict, key: str) -> object:
    """Read a column that may be absent on an older row factory."""
    if isinstance(row, dict):
        return row.get(key)
    try:
        return row[key]
    except (IndexError, KeyError):
        return None


def _twilio_client_factory():  # replaced in tests, never used in dry run
    from twilio.http.http_client import TwilioHttpClient
    from twilio.rest import Client

    # The library's default has no timeout. No automatic retry: it could send twice.
    return Client(settings.twilio_account_sid, settings.twilio_auth_token,
                  http_client=TwilioHttpClient(timeout=PROVIDER_TIMEOUT_S))


class ProviderRejected(Exception):
    """The provider did not confirm acceptance. Carries no request data."""


def _send_notify_lk(phone: str, message: str, *, unicode: bool) -> None:
    payload = {
        "user_id": settings.notify_user_id,
        "api_key": settings.notify_api_key,
        "sender_id": settings.notify_sender_id,
        "to": phone.removeprefix("+"),  # the API expects 947XXXXXXXX
        "message": message,
    }
    if unicode:
        payload["type"] = "unicode"
    # A form body, never a query string: request URLs end up in logs. No automatic
    # retry: it could send twice.
    response = httpx.post(NOTIFY_LK_URL, data=payload, timeout=PROVIDER_TIMEOUT_S)
    try:
        body = response.json()
    except ValueError:
        body = None
    # The failure format is undocumented, so only an explicit success counts.
    if response.status_code != 200 or not isinstance(body, dict) or body.get("status") != "success":
        raise ProviderRejected(f"HTTP {response.status_code}")


def provider_configured() -> bool:
    """True when the selected provider has every credential it needs."""
    if settings.sms_provider == "notify_lk":
        return bool(settings.notify_user_id and settings.notify_api_key and settings.notify_sender_id)
    return bool(settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from_number)


def _provider_sender(encoding: str):
    """Return ``send(phone, message)`` for the selected provider."""
    if settings.sms_provider == "notify_lk":
        return lambda phone, message: _send_notify_lk(phone, message, unicode=encoding != "GSM-7")
    client = _twilio_client_factory()
    return lambda phone, message: client.messages.create(
        to=phone, from_=settings.twilio_from_number, body=message)


class CooldownActive(Exception):
    def __init__(self, until: datetime) -> None:
        super().__init__("cooldown active")
        self.until = until


def cooldown_until(
    conn: sqlite3.Connection, ds_id: str, is_demo: int, now: datetime | None = None
) -> datetime | None:
    """When the DS cooldown ends, or None if no cooldown is active.

    One query used both by dispatch() (inside its BEGIN IMMEDIATE, where it
    decides) and by the dashboard (where it only reports), so the two can never
    disagree about whether a DS may be messaged.
    """
    cooldown = timedelta(minutes=settings.sms_cooldown_min)
    if cooldown.total_seconds() <= 0:
        return None
    last = conn.execute(
        "SELECT sent_at FROM sms_log WHERE ds_id = ? AND is_demo = ? AND status IN "
        f"({','.join('?' * len(ACTIVE_STATUSES))}) ORDER BY id DESC LIMIT 1",
        (ds_id, is_demo, *ACTIVE_STATUSES),
    ).fetchone()
    if not last:
        return None
    until = _parse(last["sent_at"]) + cooldown
    return until if until > (now or _now()) else None


class ProviderNotConfigured(Exception):
    pass


def dispatch(conn: sqlite3.Connection, officer: dict, message: str, info: dict, lang: str,
             *, auto_event_key: str | None = None) -> dict:
    """Reserve a dispatch slot atomically, then send (or dry-run) to DS farmers."""
    ds_id = officer["ds_id"]
    is_demo = 1 if officer["is_demo"] else 0
    real = real_sms_allowed(officer["is_demo"])
    if real and not provider_configured():
        raise ProviderNotConfigured()

    now = _now()
    cooldown = timedelta(minutes=settings.sms_cooldown_min)
    previous_isolation = conn.isolation_level
    conn.isolation_level = None
    try:
        conn.execute("BEGIN IMMEDIATE")  # serialises concurrent dispatches
        try:
            until = cooldown_until(conn, ds_id, is_demo, now)
            if until is not None:
                conn.execute("ROLLBACK")
                raise CooldownActive(until)
            candidates = conn.execute(
                "SELECT phone, phone_verified_at, sms_consent_at, provenance FROM users "
                "WHERE role = 'farmer' AND ds_id = ? AND is_demo = ? ORDER BY id",
                (ds_id, is_demo),
            ).fetchall()
            # Jurisdiction and identity class are already enforced by the query.
            # Eligibility for REAL delivery is a further, per-recipient test.
            eligible: list[str] = []
            blocked: dict[str, int] = {}
            for candidate in candidates:
                allowed, reason = recipient_eligibility(candidate)
                if allowed:
                    eligible.append(candidate["phone"])
                elif reason is not None:
                    blocked[reason] = blocked.get(reason, 0) + 1
            # A dry run still reports the whole DS audience, so demo and testing
            # keep their current behaviour; only real traffic is narrowed.
            phones = eligible if real else [c["phone"] for c in candidates]
            status = "dispatching" if phones else "no_recipients"
            dispatch_id = conn.execute(
                "INSERT INTO sms_log (ds_id, officer_id, message, recipient_count, sent_at, lang, encoding, "
                "segments, status, dry_run, is_demo, message_hash, auto_event_key) "
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (ds_id, officer["user_id"], message, len(phones), _iso(now), lang, info["encoding"],
                 info["segments"], status, 0 if real else 1, is_demo,
                 hashlib.sha256(message.encode("utf-8")).hexdigest(),
                 # A dispatch that reached nobody must not consume the event.
                 auto_event_key if phones else None),
            ).lastrowid
            conn.execute("COMMIT")
        except CooldownActive:
            raise
        except Exception:
            conn.execute("ROLLBACK")
            raise
    finally:
        conn.isolation_level = previous_isolation

    sent = failed = 0
    if phones:
        if real:
            try:
                send = _provider_sender(info["encoding"])
            except Exception as exc:  # noqa: BLE001 - the dispatch row must still be closed
                logger.error("SMS provider client unavailable: %s", type(exc).__name__)
                send, failed = None, len(phones)
            for phone in phones if send is not None else ():
                # Defence in depth: the provider is never handed a placeholder or
                # non-canonical number even if the selection query changes.
                if is_synthetic_placeholder(phone) or not is_canonical(phone):
                    failed += 1
                    logger.error(
                        "Refused real SMS to an ineligible number in dispatch %s", dispatch_id
                    )
                    continue
                try:
                    send(phone, message)
                    sent += 1
                except Exception as exc:  # noqa: BLE001
                    failed += 1
                    # Only our own exception text is logged: others can quote the number.
                    reason = f"{type(exc).__name__} {exc}" if isinstance(exc, ProviderRejected) else type(exc).__name__
                    logger.warning("SMS send failed for dispatch %s: %s", dispatch_id, reason)
            status = "sent" if failed == 0 else ("partial" if sent else "failed")
        else:
            status = "dry_run"
            logger.info("SMS DRY RUN dispatch %s: %d recipient(s) in %s", dispatch_id, len(phones), ds_id)

    completed = _now()
    with conn:
        conn.execute(
            "UPDATE sms_log SET status = ?, sent_count = ?, failed_count = ?, completed_at = ? WHERE id = ?",
            (status, sent, failed, _iso(completed), dispatch_id),
        )

    applies_cooldown = status in ACTIVE_STATUSES
    return {
        "dispatch_id": dispatch_id,
        "ds_id": ds_id,
        "lang": lang,
        "message": message,
        "encoding": info["encoding"],
        "segments": info["segments"],
        "recipient_count": len(phones),
        "sent_count": sent,
        "failed_count": failed,
        # Transparency for the officer and for QA: how many of the DS audience
        # would be eligible if real delivery were authorised, and why the rest
        # would be excluded.
        "real_eligible_count": len(eligible),
        "real_ineligible_reasons": blocked,
        "real_send_authorized": real,
        "dry_run": not real,
        "status": status,
        "sent_at": _iso(now),
        "cooldown_until": _iso(now + cooldown) if applies_cooldown and cooldown.total_seconds() > 0 else None,
    }
