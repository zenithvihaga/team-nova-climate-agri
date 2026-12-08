from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..constants import VALID_DS_IDS
from ..envelope import error, ok
from ..weather_service import WeatherUnavailableError, build_weather_payload

router = APIRouter(tags=["weather"])


def _payload_or_error(ds_id: str, *, include_history: bool) -> dict | JSONResponse:
    if ds_id not in VALID_DS_IDS:
        return JSONResponse(
            status_code=404,
            content=error("NOT_FOUND", "ds_id is not in the pilot scope"),
        )
    try:
        return build_weather_payload(ds_id, include_history=include_history)
    except WeatherUnavailableError:
        return JSONResponse(
            status_code=503,
            content=error(
                "SERVICE_UNAVAILABLE",
                "Weather provider unavailable and no cached or fallback data exists",
            ),
        )


@router.get("/api/weather/{ds_id}")
def get_weather(ds_id: str) -> JSONResponse:
    """Public. Live/cached/stale/fallback weather, 72h hourly, history and spray window.

    risk_pct / hazard / eta_hours come from the deterministic prototype rule set and
    are null when risk_status is 'stale' or 'unavailable'.
    """
    payload = _payload_or_error(ds_id, include_history=True)
    if isinstance(payload, JSONResponse):
        return payload
    return JSONResponse(status_code=200, content=ok(payload))


@router.get("/api/weather/{ds_id}/spray-window")
def get_spray_window(ds_id: str) -> JSONResponse:
    """Public. Only the deterministic 48h spray window and its provenance.

    Listed in Document 00 section 5. It is a projection of the same re-anchored
    forecast GET /api/weather/{ds_id} serves, without the 10-year history call,
    so the two can never disagree about the window.
    """
    payload = _payload_or_error(ds_id, include_history=False)
    if isinstance(payload, JSONResponse):
        return payload
    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": payload["ds_id"],
            "source": payload["source"],
            "data_age_s": payload["data_age_s"],
            "timezone": payload["timezone"],
            "forecast_coverage_hours": payload["forecast_coverage_hours"],
            "spray_window_48h": payload["spray_window_48h"],
        }),
    )
