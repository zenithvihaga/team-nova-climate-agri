"""POST /api/sms/inbound -- two-way SMS replies (Twilio-compatible webhook).

Authentication is the provider signature (X-Twilio-Signature) over the configured
public URL and the form fields. Without TWILIO_AUTH_TOKEN and SMS_INBOUND_URL the
route is disabled.

Replies: "1" = action done, "2" = damage SOS.
* "1" is recorded as an acknowledgement. It credits NO impact: a reply names no
  issued task, and impact credit requires one.
* "2" opens a damage report with no details for the officer to follow up, at most
  one per farmer per 24 hours.

The farmer, DS and identity class come from the stored account that owns the
sending number, never from the request. Unknown numbers are acknowledged and
ignored, so the response reveals nothing about who is registered.

Note: Twilio lists two-way SMS as not supported for Sri Lanka, so with Twilio
this is exercised by signed test requests, not by real handsets.
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from twilio.request_validator import RequestValidator

from ..config import settings
from ..db import get_connection
from ..deps import identity_allowed
from ..envelope import error
from ..phone import try_normalize
from ..sms import inbound_configured

logger = logging.getLogger(__name__)

router = APIRouter(tags=["alerts"])

EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'
CORRELATION_WINDOW = timedelta(hours=72)
SOS_WINDOW = timedelta(hours=24)
SOS_DESCRIPTION = "Farmer replied 2 (damage) by SMS. No details were given; contact the farmer."


def _ack() -> Response:
    return Response(content=EMPTY_TWIML, media_type="application/xml")


def _since(window: timedelta) -> str:
    return (datetime.now(tz=timezone.utc) - window).strftime("%Y-%m-%dT%H:%M:%SZ")


def _record_reply(message_sid: str, phone: str, code: str) -> None:
    """Store one reply and its effect atomically. A repeated MessageSid does nothing."""
    conn = get_connection()
    try:
        conn.isolation_level = None
        conn.execute("BEGIN IMMEDIATE")  # serialises provider retries
        try:
            _apply_reply(conn, message_sid, phone, code)
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise
    finally:
        conn.close()


def _apply_reply(conn: sqlite3.Connection, message_sid: str, phone: str, code: str) -> None:
    if conn.execute("SELECT 1 FROM sms_replies WHERE message_sid = ?", (message_sid,)).fetchone():
        return
    farmer = conn.execute(
        "SELECT id, ds_id, is_demo FROM users WHERE phone = ? AND role = 'farmer'", (phone,)
    ).fetchone()
    if farmer is None or not identity_allowed(farmer["is_demo"]):
        logger.info("SMS reply from an unregistered number ignored")
        return

    # Demo farmers only ever "receive" dry runs; a production farmer can only be
    # replying to a message that was really sent.
    statuses = ("sent", "partial", "dry_run") if farmer["is_demo"] else ("sent", "partial")
    dispatch = conn.execute(
        "SELECT id FROM sms_log WHERE ds_id = ? AND is_demo = ? AND sent_at >= ? AND status IN "
        f"({','.join('?' * len(statuses))}) ORDER BY id DESC LIMIT 1",
        (farmer["ds_id"], farmer["is_demo"], _since(CORRELATION_WINDOW), *statuses),
    ).fetchone()

    report_id = None
    if code == "2":
        recent = conn.execute(
            "SELECT 1 FROM sms_replies WHERE user_id = ? AND damage_report_id IS NOT NULL "
            "AND received_at >= ?",
            (farmer["id"], _since(SOS_WINDOW)),
        ).fetchone()
        if recent is None:
            report_id = conn.execute(
                "INSERT INTO damage_reports (user_id, ds_id, description) VALUES (?, ?, ?)",
                (farmer["id"], farmer["ds_id"], SOS_DESCRIPTION),
            ).lastrowid

    conn.execute(
        "INSERT INTO sms_replies (message_sid, user_id, ds_id, is_demo, reply_code, "
        "dispatch_id, damage_report_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (message_sid, farmer["id"], farmer["ds_id"], farmer["is_demo"], code,
         dispatch["id"] if dispatch else None, report_id),
    )


@router.post("/api/sms/inbound")
async def sms_inbound(request: Request) -> Response:
    if not inbound_configured():
        return JSONResponse(
            status_code=503,
            content=error("SERVICE_UNAVAILABLE", "Inbound SMS is not configured"),
        )
    params = {key: str(value) for key, value in (await request.form()).items()}
    signature = request.headers.get("x-twilio-signature", "")
    validator = RequestValidator(settings.twilio_auth_token)
    if not signature or not validator.validate(settings.sms_inbound_url, params, signature):
        return JSONResponse(
            status_code=401, content=error("UNAUTHORIZED", "Invalid webhook signature")
        )

    message_sid = params.get("MessageSid", "").strip()
    if not 0 < len(message_sid) <= 64:
        return JSONResponse(
            status_code=422, content=error("VALIDATION_ERROR", "MessageSid is required")
        )
    phone = try_normalize(params.get("From", ""))
    if phone is None:
        return _ack()
    body = params.get("Body", "").strip()
    code = body if body in ("1", "2") else "other"
    await run_in_threadpool(_record_reply, message_sid, phone, code)
    return _ack()
