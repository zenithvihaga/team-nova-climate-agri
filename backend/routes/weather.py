from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..constants import VALID_DS_IDS
from ..envelope import error, ok
from ..weather_service import WeatherUnavailableError, build_weather_payload

router = APIRouter(tags=["weather"])


@router.get("/api/weather/{ds_id}")
def get_weather(ds_id: str) -> JSONResponse:
    """Public. Live/cached/stale/fallback weather, 72h hourly, history and spray window.

    risk_pct / hazard / eta_hours are always null until a deterministic formula is approved.
    """
    if ds_id not in VALID_DS_IDS:
        return JSONResponse(
            status_code=404,
            content=error("NOT_FOUND", "ds_id is not in the pilot scope"),
        )
    try:
        payload = build_weather_payload(ds_id)
    except WeatherUnavailableError:
        return JSONResponse(
            status_code=503,
            content=error(
                "SERVICE_UNAVAILABLE",
                "Weather provider unavailable and no cached or fallback data exists",
            ),
        )
    return JSONResponse(status_code=200, content=ok(payload))
