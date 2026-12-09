import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from starlette.exceptions import HTTPException as StarletteHTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import auto_alerts
from .body_limit import BodySizeLimit
from .config import settings
from .db import get_connection, init_schema
from .deps import AuthException
from .envelope import error, ok
from .routes.ai_chat import router as ai_chat_router
from .routes.ai_features import router as ai_router
from .routes.alerts import router as alerts_router
from .routes.auth import router as auth_router
from .routes.demo import router as demo_router
from .routes.features import router as features_router
from .routes.officer import router as officer_router
from .routes.plots import router as plots_router
from .routes.rescue import router as rescue_router
from .routes.sms_inbound import router as sms_inbound_router
from .routes.todos import router as todos_router
from .routes.weather import router as weather_router

logger = logging.getLogger(__name__)


async def _auto_alert_loop() -> None:
    """One cycle per interval. Cycles never overlap and failures never stop it."""
    while True:
        try:
            result = await asyncio.to_thread(auto_alerts.run_cycle, send=True)
            logger.info("Automatic alert cycle %s: %d dispatch result(s)",
                        result["status"], len(result["dispatches"]))
        except Exception:  # noqa: BLE001
            logger.exception("Automatic alert cycle failed")
        await asyncio.sleep(settings.auto_alerts_interval_min * 60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    conn = get_connection()
    try:
        init_schema(conn)
    finally:
        conn.close()
    if settings.demo_mode:
        logger.warning("DEMO_MODE=1: demo identities are active; never use this mode in production")
    if not settings.sms_dry_run:
        logger.warning("SMS_DRY_RUN=0: real SMS may be sent for production officers")
    task = None
    if settings.auto_alerts_enabled:
        logger.warning("AUTO_ALERTS_ENABLED=1: automatic alert loop started")
        task = asyncio.create_task(_auto_alert_loop())
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task


app = FastAPI(
    title="Team Nova API",
    version="0.2.0",
    description=(
        "Climate, disaster and crop-protection backend. All responses use the locked "
        "envelope {status, data, error}. Use the Authorize button with the token from "
        "/api/auth/login or /api/auth/officer-claim."
    ),
    lifespan=lifespan,
)

# Added before CORS so that CORS stays outermost and a 413 is readable by the browser.
app.add_middleware(BodySizeLimit, max_upload_bytes=settings.max_upload_bytes)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)

app.include_router(auth_router)
app.include_router(weather_router)
app.include_router(features_router)
app.include_router(alerts_router)
app.include_router(ai_router)
app.include_router(ai_chat_router)
app.include_router(plots_router)
app.include_router(todos_router)
app.include_router(officer_router)
app.include_router(demo_router)
app.include_router(sms_inbound_router)
app.include_router(rescue_router)


@app.exception_handler(AuthException)
async def auth_exception_handler(request: Request, exc: AuthException) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
    return JSONResponse(status_code=exc.status_code, content=error(exc.error_code, exc.detail), headers=headers)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    if exc.status_code == 404:
        return JSONResponse(status_code=404, content=error("NOT_FOUND", "The requested resource was not found"))
    if exc.status_code == 405:
        return JSONResponse(status_code=405, content=error("METHOD_NOT_ALLOWED", "Method not allowed"))
    if isinstance(exc.detail, dict) and "code" in exc.detail:
        return JSONResponse(
            status_code=exc.status_code,
            content=error(exc.detail["code"], exc.detail.get("message", "")),
        )
    return JSONResponse(status_code=exc.status_code, content=error("HTTP_ERROR", str(exc.detail)))


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    fields = sorted({".".join(str(p) for p in e.get("loc", ())[1:]) or "body" for e in exc.errors()})
    message = "Request validation failed"
    if fields:
        message += ": " + ", ".join(fields[:5])
    return JSONResponse(status_code=422, content=error("VALIDATION_ERROR", message))


@app.exception_handler(Exception)
async def generic_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content=error("INTERNAL_ERROR", "An unexpected error occurred"))


@app.get("/health", tags=["health"])
def health() -> dict:
    return ok({
        "service": "nova-api",
        "status": "healthy",
        "sms_dry_run": settings.sms_dry_run,
        "demo_mode": settings.demo_mode,
        "ai_mode": settings.ai_mode,
    })
