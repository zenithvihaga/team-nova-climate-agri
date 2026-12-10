"""Pilot-scope constants shared across the backend."""

VALID_DS_IDS: frozenset[str] = frozenset({
    "KAL-BUL", "KAL-AGA", "KAL-PAL", "KAL-BER",
    "ANU-NUW", "ANU-KEK", "ANU-THA", "ANU-MED",
    "NUE-NUE", "NUE-WAL", "NUE-HAN", "NUE-KOT",
})

# Verbatim snapshot of lat/lon from data/ds_divisions.json (M4, meta.version 1.2,
# updated 2026-12-06, branch feature/data-qa-pitch). Used ONLY when the dataset
# file is missing or invalid, and always reported as coordinate_source
# "dataset_snapshot" so it is never mislabelled as a live dataset read.
DS_COORDS_SNAPSHOT_VERSION = "ds_divisions.json v1.2 (2026-12-06)"
DS_COORDS_SNAPSHOT: dict[str, tuple[float, float]] = {
    "KAL-BUL": (6.6525, 80.1776),
    "KAL-AGA": (6.5108, 80.1656),
    "KAL-PAL": (6.5088, 80.2749),
    "KAL-BER": (6.4935, 80.0058),
    "ANU-NUW": (8.4186, 80.3557),
    "ANU-KEK": (8.0672, 80.6153),
    "ANU-THA": (8.1509, 80.3176),
    "ANU-MED": (8.5786, 80.485),
    "NUE-NUE": (6.9708, 80.7832),
    "NUE-WAL": (7.0759, 80.8913),
    "NUE-HAN": (7.123, 80.7768),
    "NUE-KOT": (7.043, 80.6511),
}

# Verbatim crop_id list from data/crops.json (M4, meta.version 1.1, updated
# 2026-12-06, branch feature/data-qa-pitch). These are the 5 verified core crops
# that join to core_crops in ds_divisions.json.
#
# Used as the authoritative fallback when the dataset file is missing or invalid,
# so unsupported crop identifiers are ALWAYS rejected deterministically with 422
# instead of reaching nova_ai (which raises ValueError -> 503). Reported as
# catalog_source "constant_snapshot" so it is never mislabelled as a dataset read.
CORE_CROPS_SNAPSHOT_VERSION = "crops.json v1.1 (2026-12-06)"
CORE_CROP_IDS: frozenset[str] = frozenset({
    "paddy", "chilli", "tomato", "carrot", "potato",
})

# Sri Lanka bounding box used to reject corrupt dataset coordinates.
SL_LAT_RANGE = (5.8, 10.0)
SL_LON_RANGE = (79.4, 82.0)

# Largest SQLite integer. A bigger client-supplied id cannot name a row and would
# raise OverflowError inside the driver.
MAX_DB_ID = 2**63 - 1

# Risk colour bands from data/WORKSPACE.md (M4): green < 40, yellow 40-79, red >= 80.
RISK_YELLOW_MIN = 40
RISK_RED_MIN = 80


def risk_level_for(risk_pct: int | None) -> str | None:
    """Map a deterministic risk percentage to the approved colour band."""
    if risk_pct is None:
        return None
    if risk_pct >= RISK_RED_MIN:
        return "red"
    if risk_pct >= RISK_YELLOW_MIN:
        return "yellow"
    return "green"
