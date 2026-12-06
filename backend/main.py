from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import get_connection, init_schema
from .envelope import error, ok
from .routes.auth import router as auth_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    conn = get_connection()
    init_schema(conn)
    conn.close()
    yield


app = FastAPI(title="Team Nova API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content=error("VALIDATION_ERROR", "Request validation failed"),
    )


@app.exception_handler(404)
async def not_found_handler(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content=error("NOT_FOUND", "The requested resource was not found"),
    )


@app.exception_handler(405)
async def method_not_allowed_handler(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=405,
        content=error("METHOD_NOT_ALLOWED", "Method not allowed"),
    )


@app.exception_handler(Exception)
async def generic_handler(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content=error("INTERNAL_ERROR", "An unexpected error occurred"),
    )


@app.get("/health")
def health() -> dict:
    return ok({"service": "nova-api", "status": "healthy"})


# ---------------------------------------------------------------------------
# Route stubs — HTTP 501 until API schema expansion is complete
# ---------------------------------------------------------------------------

def _not_implemented() -> JSONResponse:
    return JSONResponse(
        status_code=501,
        content=error("NOT_IMPLEMENTED", "Endpoint pending API schema definition"),
    )


@app.get("/api/weather/{ds_id}")
def weather(ds_id: str) -> JSONResponse:
    return _not_implemented()


@app.post("/api/crop-plan")
def crop_plan() -> JSONResponse:
    return _not_implemented()


@app.post("/api/plant-doctor")
def plant_doctor() -> JSONResponse:
    return _not_implemented()


@app.post("/api/todo-complete")
def todo_complete() -> JSONResponse:
    return _not_implemented()


@app.post("/api/alerts/send")
def alerts_send() -> JSONResponse:
    return _not_implemented()


@app.post("/api/damage-report")
def damage_report() -> JSONResponse:
    return _not_implemented()


@app.get("/api/officer/dashboard")
def officer_dashboard() -> JSONResponse:
    return _not_implemented()
