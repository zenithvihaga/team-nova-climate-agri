"""GET /api/plots and POST /api/plots (Farmer JWT).

A farmer may hold several named plots. Ownership is enforced on every read and
write: queries are always filtered by the user_id from the verified token, and
ds_id is written from the verified account record, never from the request body
(CLAUDE.md Rule 3).
"""

import math
import re
import sqlite3
import unicodedata

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from ..catalog import valid_crops
from ..db import get_connection
from ..deps import require_farmer
from ..envelope import error, ok

router = APIRouter(tags=["plots"])

MAX_NAME_LENGTH = 60
_NAME_PUNCTUATION = frozenset(" _-.,()/")
# Sinhala and Tamil vowel signs are combining marks, which are not alphanumeric.
_INDIC_BLOCKS = (("\u0b80", "\u0bff"), ("\u0d80", "\u0dff"))  # Tamil, Sinhala
# Zero-width (non-)joiners are valid only after a virama, e.g. in Sinhala conjuncts.
_VIRAMAS = frozenset("\u0bcd\u0dca")
_JOINERS = frozenset("\u200c\u200d")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
MAX_ACRES = 1000.0
MAX_PLOTS_PER_FARMER = 50


def _is_indic_mark(ch: str) -> bool:
    return len(ch) == 1 and unicodedata.category(ch) in ("Mn", "Mc") and any(
        low <= ch <= high for low, high in _INDIC_BLOCKS
    )


def _name_supported(name: str) -> bool:
    """Letters, numbers and basic punctuation, plus Sinhala/Tamil marks in place."""
    previous = ""
    for ch in name:
        if ch.isalnum() or ch in _NAME_PUNCTUATION:
            pass
        elif _is_indic_mark(ch):
            # A mark needs a base: never first, never after punctuation.
            if not (previous.isalnum() or _is_indic_mark(previous) or previous in _JOINERS):
                return False
        elif ch in _JOINERS:
            if previous not in _VIRAMAS:
                return False
        else:
            return False
        previous = ch
    return True


class PlotCreateRequest(BaseModel):
    name: str = Field(max_length=MAX_NAME_LENGTH, examples=["Lower paddy field"])
    crop_id: str = Field(max_length=32, examples=["paddy"])
    acres: float = Field(examples=[1.5])

    @field_validator("name")
    @classmethod
    def name_valid(cls, v: str) -> str:
        # NFC so that two spellings of one vowel sign cannot create duplicate plots.
        v = unicodedata.normalize("NFC", _CONTROL_RE.sub("", v)).strip()
        if not v:
            raise ValueError("name must not be blank")
        if len(v) > MAX_NAME_LENGTH or not _name_supported(v):
            raise ValueError("name contains unsupported characters")
        return v

    @field_validator("crop_id")
    @classmethod
    def crop_supported(cls, v: str) -> str:
        v = v.strip().lower()
        ids, _source = valid_crops()
        if v not in ids:
            raise ValueError(f"unsupported crop identifier: {v!r}")
        return v

    @field_validator("acres")
    @classmethod
    def acres_positive_finite(cls, v: float) -> float:
        # Reject NaN and infinity explicitly: both slip past a plain range check.
        if not math.isfinite(v):
            raise ValueError("acres must be a finite number")
        if not 0 < v <= MAX_ACRES:
            raise ValueError(f"acres must be > 0 and <= {MAX_ACRES}")
        return v


def _plot_to_dict(row: sqlite3.Row) -> dict:
    return {
        "plot_id": row["id"],
        "name": row["name"],
        "crop_id": row["crop_id"],
        "acres": row["acres"],
        "ds_id": row["ds_id"],
        "created_at": row["created_at"],
    }


@router.get("/api/plots")
def list_plots(user: dict = Depends(require_farmer)) -> JSONResponse:
    """Return only the authenticated farmer's own plots."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM plots WHERE user_id = ? ORDER BY id",
            (user["user_id"],),
        ).fetchall()
    finally:
        conn.close()
    plots = [_plot_to_dict(r) for r in rows]
    return JSONResponse(
        status_code=200,
        content=ok({
            "ds_id": user["ds_id"],
            "plots": plots,
            "plot_count": len(plots),
            "total_acres": round(sum(p["acres"] for p in plots), 2),
        }),
    )


@router.post("/api/plots", status_code=201)
def create_plot(
    body: PlotCreateRequest,
    user: dict = Depends(require_farmer),
) -> JSONResponse:
    """Create one plot owned by the authenticated farmer."""
    conn = get_connection()
    try:
        try:
            with conn:
                # The limit is checked by the insert itself, so parallel requests
                # cannot pass a separate count and exceed it together.
                inserted = conn.execute(
                    "INSERT INTO plots (user_id, name, crop_id, acres, ds_id) "
                    "SELECT ?, ?, ?, ?, ? "
                    "WHERE (SELECT COUNT(*) FROM plots WHERE user_id = ?) < ?",
                    (user["user_id"], body.name, body.crop_id, body.acres, user["ds_id"],
                     user["user_id"], MAX_PLOTS_PER_FARMER),
                )
        except sqlite3.IntegrityError:
            return JSONResponse(
                status_code=409,
                content=error("BAD_REQUEST", "a plot with this name already exists"),
            )
        if inserted.rowcount != 1:
            return JSONResponse(
                status_code=422,
                content=error(
                    "VALIDATION_ERROR",
                    f"a farmer may hold at most {MAX_PLOTS_PER_FARMER} plots",
                ),
            )
        row = conn.execute("SELECT * FROM plots WHERE id = ?", (inserted.lastrowid,)).fetchone()
    finally:
        conn.close()
    return JSONResponse(status_code=201, content=ok(_plot_to_dict(row)))
