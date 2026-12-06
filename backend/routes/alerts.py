from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..db import get_connection
from ..deps import require_officer
from ..envelope import error, ok
from ..sms import CooldownActive, ProviderNotConfigured, SmsValidationError, dispatch, validate_message

router = APIRouter(tags=["alerts"])


class AlertSendRequest(BaseModel):
    message: str = Field(
        max_length=640,
        description="Officer-written alert text. Max SMS_MAX_SEGMENTS real segments; no raw 'mm'.",
        examples=["Heavy rain expected tonight. Clear field drains and delay fertilizer."],
    )
    lang: Literal["si", "ta", "en"] = "si"


@router.post("/api/alerts/send")
def send_alert(body: AlertSendRequest, officer: dict = Depends(require_officer)) -> JSONResponse:
    """Officer only. Sends to farmers of the officer's verified ds_id (never a body ds_id).

    Dry-run unless SMS_DRY_RUN=0, DEMO_MODE!=1 and the officer is a production identity.
    Risk-driven automatic alerts are blocked until the risk formula is approved.
    """
    try:
        message, info = validate_message(body.message)
    except SmsValidationError as exc:
        return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", str(exc)))

    conn = get_connection()
    try:
        result = dispatch(conn, officer, message, info, body.lang)
    except CooldownActive as exc:
        return JSONResponse(
            status_code=429,
            content=error(
                "SMS_COOLDOWN",
                f"An alert was already sent to this DS division. Next dispatch allowed after "
                f"{exc.until.strftime('%Y-%m-%dT%H:%M:%SZ')}",
            ),
        )
    except ProviderNotConfigured:
        return JSONResponse(
            status_code=503,
            content=error("SERVICE_UNAVAILABLE", "SMS provider is not configured"),
        )
    finally:
        conn.close()
    return JSONResponse(status_code=200, content=ok(result))
