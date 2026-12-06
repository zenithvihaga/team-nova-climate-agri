from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import get_connection, init_schema
from .envelope import error, ok

app = FastAPI(title="Team Nova API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup() -> None:
    conn = get_connection()
    init_schema(conn)
    conn.close()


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
# Route stubs — bodies pending API schema expansion (docs/api_contract.md)
# ---------------------------------------------------------------------------

@app.post("/api/auth/officer-claim")
def officer_claim() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/auth/login")
def login() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.get("/api/weather/{ds_id}")
def weather(ds_id: str) -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/crop-plan")
def crop_plan() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/plant-doctor")
def plant_doctor() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/todo-complete")
def todo_complete() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/alerts/send")
def alerts_send() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.post("/api/damage-report")
def damage_report() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")


@app.get("/api/officer/dashboard")
def officer_dashboard() -> dict:
    return error("NOT_IMPLEMENTED", "Endpoint pending API schema definition")
