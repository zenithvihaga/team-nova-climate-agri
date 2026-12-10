"""Officer-only regional views that are not tied to one DS's private records."""

import logging

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from .. import crop_balance
from ..datasets import DatasetUnavailable
from ..deps import require_officer
from ..envelope import error, ok

logger = logging.getLogger(__name__)

router = APIRouter(tags=["officer"])


@router.get("/api/officer/supply-demand")
def supply_demand(officer: dict = Depends(require_officer)) -> JSONResponse:
    """Officer only. Crop balance and Zero-Waste Salvage matching (Document 00 section 5).

    Regional by nature -- salvage moves surplus between divisions -- so all 12 DS
    are returned. The data is aggregate demo data (no farmer records), and the
    officer's own DS is flagged with in_jurisdiction / involves_jurisdiction.
    The surplus trigger (strictly above 20 %) is ratified; the deficit threshold and
    the matching rule are proposals, labelled proposed_pending_approval.
    """
    try:
        report = crop_balance.build_report(officer["ds_id"])
    except DatasetUnavailable as exc:
        logger.warning("Supply-demand dataset unavailable: %s", exc)
        return JSONResponse(
            status_code=503,
            content=error(
                "SERVICE_UNAVAILABLE",
                "Supply-demand dataset is unavailable or failed validation",
            ),
        )
    return JSONResponse(status_code=200, content=ok(report))
