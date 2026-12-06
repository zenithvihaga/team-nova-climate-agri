"""SMS encoding, segmentation, cooldown and dispatch.

Real SMS is sent ONLY when every condition holds:
  SMS_DRY_RUN=0, DEMO_MODE!=1, the officer is a production identity, and all
  Twilio credentials are configured. Otherwise the dispatch is a dry run that
  records counts but contacts no provider.
"""

from __future__ import annotations

import hashlib
import logging
import math
import re
import sqlite3
from datetime import datetime, timedelta, timezone

from .config import settings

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


def real_sms_allowed(officer_is_demo: bool) -> bool:
    return (not settings.sms_dry_run) and (not settings.demo_mode) and (not officer_is_demo)


def _twilio_client_factory():  # pragma: no cover - replaced in tests, never used in dry run
    from twilio.rest import Client

    return Client(settings.twilio_account_sid, settings.twilio_auth_token)


class CooldownActive(Exception):
    def __init__(self, until: datetime) -> None:
        super().__init__("cooldown active")
        self.until = until


class ProviderNotConfigured(Exception):
    pass


def dispatch(conn: sqlite3.Connection, officer: dict, message: str, info: dict, lang: str) -> dict:
    """Reserve a dispatch slot atomically, then send (or dry-run) to DS farmers."""
    ds_id = officer["ds_id"]
    is_demo = 1 if officer["is_demo"] else 0
    real = real_sms_allowed(officer["is_demo"])
    if real and not (settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from_number):
        raise ProviderNotConfigured()

    now = _now()
    cooldown = timedelta(minutes=settings.sms_cooldown_min)
    previous_isolation = conn.isolation_level
    conn.isolation_level = None
    try:
        conn.execute("BEGIN IMMEDIATE")  # serialises concurrent dispatches
        try:
            last = conn.execute(
                "SELECT sent_at FROM sms_log WHERE ds_id = ? AND is_demo = ? AND status IN "
                f"({','.join('?' * len(ACTIVE_STATUSES))}) ORDER BY id DESC LIMIT 1",
                (ds_id, is_demo, *ACTIVE_STATUSES),
            ).fetchone()
            if last and cooldown.total_seconds() > 0:
                until = _parse(last["sent_at"]) + cooldown
                if until > now:
                    conn.execute("ROLLBACK")
                    raise CooldownActive(until)
            phones = [
                r["phone"]
                for r in conn.execute(
                    "SELECT phone FROM users WHERE role = 'farmer' AND ds_id = ? AND is_demo = ? ORDER BY id",
                    (ds_id, is_demo),
                ).fetchall()
            ]
            status = "dispatching" if phones else "no_recipients"
            dispatch_id = conn.execute(
                "INSERT INTO sms_log (ds_id, officer_id, message, recipient_count, sent_at, lang, encoding, "
                "segments, status, dry_run, is_demo, message_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                (ds_id, officer["user_id"], message, len(phones), _iso(now), lang, info["encoding"],
                 info["segments"], status, 0 if real else 1, is_demo,
                 hashlib.sha256(message.encode("utf-8")).hexdigest()),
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
            client = _twilio_client_factory()
            for phone in phones:
                try:
                    client.messages.create(to=phone, from_=settings.twilio_from_number, body=message)
                    sent += 1
                except Exception as exc:  # noqa: BLE001
                    failed += 1
                    logger.warning("SMS send failed for dispatch %s: %s", dispatch_id, type(exc).__name__)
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
        "dry_run": not real,
        "status": status,
        "sent_at": _iso(now),
        "cooldown_until": _iso(now + cooldown) if applies_cooldown and cooldown.total_seconds() > 0 else None,
    }
