from typing import Any


def ok(data: Any) -> dict:
    return {"status": "ok", "data": data, "error": None}


def error(code: str, message: str) -> dict:
    return {"status": "error", "data": None, "error": {"code": code, "message": message}}
