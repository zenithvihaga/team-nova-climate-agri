"""Supply-demand crop balance and Zero-Waste Salvage matching (WP-03).

SOURCE AND STATUS
-----------------
Everything here is computed from M4's data/supply_demand.json. That file is
labelled demo data: cultivated acreage and demand are illustrative, and yields
are team assumptions (meta.yield_basis "assumption", yield_status "needs_check").
Every response therefore carries ``demo_data`` and the dataset's own
disclaimer, and nothing here is a production statistic.

* Supply and balance are arithmetic definitions from the dataset's
  meta.formulas: supply_kg = round(acres * yield), balance_kg = supply - demand.
* Ratified (DEV-012): surplus_pct = (supply - demand) / demand * 100, and salvage
  redirect is triggered strictly when surplus_pct > 20.
* The deficit side (-10 %) and the nearest-surplus matching rule are still only
  proposed by M4; outputs they influence stay ``proposed_pending_approval``.

SALVAGE ALLOCATION GUARANTEES
-----------------------------
* Same crop only; every quantity is in kilograms.
* Never more than a source's remaining surplus, never more than a sink's
  remaining deficit, and a kilogram of surplus is allocated at most once.
* Deterministic: candidate pairs are ordered by (crop, distance, deficit DS,
  surplus DS), so equal distances break ties by identifier, never by dict order.
* Distance is straight-line (haversine) between DS centroids from
  ds_divisions.json. It is NOT road or transport distance and says nothing about
  cost, feasibility or market price.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from fractions import Fraction
from typing import Any

from .catalog import valid_crops
from .constants import VALID_DS_IDS
from .datasets import DatasetUnavailable, is_demo_dataset, load_json, meta_of
from .weather_service import ds_catalog

DATASET = "supply_demand.json"
POLICY_STATUS = "proposed_pending_approval"
DISTANCE_BASIS = "straight_line_haversine_km_between_ds_centroids_not_road_distance"
# Exact fractions so a balance of exactly +20 % or -10 % classifies identically
# on every platform.
SURPLUS_TRIGGER = Fraction(1, 5)      # ratified: strictly greater than
DEFICIT_THRESHOLD = Fraction(1, 10)   # proposed by M4
EARTH_MEAN_RADIUS_KM = 6371.0088
MAX_QUANTITY = 10 ** 12  # far above any plausible pilot value; rejects corrupt data

SURPLUS, DEFICIT, BALANCED = "surplus", "deficit", "balanced"
UNDEFINED_ZERO_DEMAND = "undefined_zero_demand"


@dataclass(frozen=True)
class Entry:
    ds_id: str
    district: str | None
    crop_id: str
    cultivated_acres: float
    yield_kg_per_acre: float
    demand_kg: float
    dataset_supply_kg: float | None
    dataset_balance_kg: float | None
    dataset_status: str | None

    @property
    def supply_kg(self) -> int:
        return round(self.cultivated_acres * self.yield_kg_per_acre)

    @property
    def balance_kg(self) -> float:
        return self.supply_kg - self.demand_kg

    @property
    def status(self) -> str:
        return classify(self.balance_kg, self.demand_kg)


def _quantity(value: Any, field: str, where: str) -> float:
    # bool is excluded explicitly: True is not one acre.
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise DatasetUnavailable(f"{where}: {field} must be a number")
    if not math.isfinite(value) or value < 0 or value > MAX_QUANTITY:
        raise DatasetUnavailable(f"{where}: {field} must be finite and non-negative")
    return float(value)


def _optional_quantity(value: Any, field: str, where: str, *, signed: bool = False) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise DatasetUnavailable(f"{where}: {field} must be a finite number")
    if not signed and value < 0:
        raise DatasetUnavailable(f"{where}: {field} must be non-negative")
    return float(value)


def classify(balance_kg: float, demand_kg: float) -> str:
    """Surplus strictly above +20 %; deficit at or below -10 %."""
    if demand_kg == 0:
        # The ratio is undefined. Reported as such rather than guessed, and
        # excluded from salvage matching in both directions.
        return UNDEFINED_ZERO_DEMAND
    ratio = Fraction(balance_kg) / Fraction(demand_kg)
    if ratio > SURPLUS_TRIGGER:
        return SURPLUS
    if ratio <= -DEFICIT_THRESHOLD:
        return DEFICIT
    return BALANCED


def surplus_pct(balance_kg: float, demand_kg: float) -> float | None:
    """Reported value only; classification uses the exact fraction."""
    return None if demand_kg == 0 else round(balance_kg / demand_kg * 100, 2)


def parse_entries(document: Any, crops: frozenset[str]) -> list[Entry]:
    """Strictly validate the dataset. Any defect rejects the whole file."""
    if not isinstance(document, dict) or not isinstance(document.get("entries"), list):
        raise DatasetUnavailable("supply_demand.json must contain an entries list")
    if not document["entries"]:
        raise DatasetUnavailable("supply_demand.json has no entries")
    seen: set[tuple[str, str]] = set()
    entries: list[Entry] = []
    for index, raw in enumerate(document["entries"]):
        where = f"entries[{index}]"
        if not isinstance(raw, dict):
            raise DatasetUnavailable(f"{where} must be an object")
        ds_id, crop_id = raw.get("ds_id"), raw.get("crop_id")
        if ds_id not in VALID_DS_IDS:
            raise DatasetUnavailable(f"{where}: ds_id {ds_id!r} is not a pilot DS")
        if crop_id not in crops:
            raise DatasetUnavailable(f"{where}: crop_id {crop_id!r} is not in the crop catalog")
        if (ds_id, crop_id) in seen:
            raise DatasetUnavailable(f"{where}: duplicate entry for {ds_id}/{crop_id}")
        seen.add((ds_id, crop_id))
        # Units are carried by the key suffix (_kg, _kg_per_acre). An explicit
        # unit field that says otherwise means the arithmetic would mix units.
        if "unit" in raw and raw["unit"] != "kg":
            raise DatasetUnavailable(f"{where}: unit {raw['unit']!r} is not kg")
        status = raw.get("status")
        entries.append(Entry(
            ds_id=ds_id,
            district=raw.get("district") if isinstance(raw.get("district"), str) else None,
            crop_id=crop_id,
            cultivated_acres=_quantity(raw.get("cultivated_acres"), "cultivated_acres", where),
            yield_kg_per_acre=_quantity(raw.get("yield_kg_per_acre"), "yield_kg_per_acre", where),
            demand_kg=_quantity(raw.get("demand_kg"), "demand_kg", where),
            dataset_supply_kg=_optional_quantity(raw.get("supply_kg"), "supply_kg", where),
            dataset_balance_kg=_optional_quantity(
                raw.get("balance_kg"), "balance_kg", where, signed=True
            ),
            dataset_status=status if isinstance(status, str) else None,
        ))
    return entries


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_MEAN_RADIUS_KM * math.asin(math.sqrt(a))


def allocate(entries: list[Entry], coords: dict[str, dict]) -> dict:
    """Capacity-bounded nearest-surplus matching. Returns transfers and leftovers."""
    remaining_surplus = {(e.crop_id, e.ds_id): e.balance_kg for e in entries if e.status == SURPLUS}
    remaining_deficit = {(e.crop_id, e.ds_id): -e.balance_kg for e in entries if e.status == DEFICIT}

    pairs = []
    for crop_id, sink in remaining_deficit:
        for source_crop, source in remaining_surplus:
            if source_crop != crop_id or source == sink:
                continue
            km = haversine_km(
                coords[source]["lat"], coords[source]["lon"],
                coords[sink]["lat"], coords[sink]["lon"],
            )
            pairs.append((crop_id, km, sink, source))
    pairs.sort()

    transfers = []
    for crop_id, km, sink, source in pairs:
        need = remaining_deficit[(crop_id, sink)]
        available = remaining_surplus[(crop_id, source)]
        quantity = min(need, available)
        if quantity <= 0:
            continue
        remaining_deficit[(crop_id, sink)] = need - quantity
        remaining_surplus[(crop_id, source)] = available - quantity
        transfers.append({
            "crop_id": crop_id,
            "from_ds_id": source,
            "to_ds_id": sink,
            "qty_kg": _number(quantity),
            "straight_line_km": round(km, 1),
        })

    return {
        "transfers": transfers,
        "unmet_deficits": [
            {"crop_id": crop, "ds_id": ds, "qty_kg": _number(qty)}
            for (crop, ds), qty in sorted(remaining_deficit.items()) if qty > 0
        ],
        "unallocated_surplus": [
            {"crop_id": crop, "ds_id": ds, "qty_kg": _number(qty)}
            for (crop, ds), qty in sorted(remaining_surplus.items()) if qty > 0
        ],
    }


def _number(value: float) -> int | float:
    return int(value) if float(value).is_integer() else round(value, 2)


def _crop_totals(entries: list[Entry]) -> list[dict]:
    totals: dict[str, dict] = {}
    for e in entries:
        t = totals.setdefault(e.crop_id, {"supply_kg": 0.0, "demand_kg": 0.0})
        t["supply_kg"] += e.supply_kg
        t["demand_kg"] += e.demand_kg
    rows = []
    for crop_id in sorted(totals):
        supply, demand = totals[crop_id]["supply_kg"], totals[crop_id]["demand_kg"]
        rows.append({
            "crop_id": crop_id,
            "supply_kg": _number(supply),
            "demand_kg": _number(demand),
            "balance_kg": _number(supply - demand),
            "surplus_pct": surplus_pct(supply - demand, demand),
            "status": classify(supply - demand, demand),
        })
    return rows


def _suggestion_key(t: dict) -> tuple:
    return (t.get("crop_id"), t.get("from_ds_id"), t.get("to_ds_id"), t.get("qty_kg"))


def build_report(officer_ds_id: str) -> dict:
    """The officer view. Raises DatasetUnavailable when the dataset is unusable."""
    document = load_json(DATASET)
    crops, _ = valid_crops()
    entries = parse_entries(document, crops)
    coords, coordinate_source = ds_catalog()
    allocation = allocate(entries, coords)
    meta = meta_of(document)

    rows = []
    mismatches = 0
    for e in sorted(entries, key=lambda x: (x.ds_id, x.crop_id)):
        recorded_matches = (
            (e.dataset_supply_kg is None or e.dataset_supply_kg == e.supply_kg)
            and (e.dataset_balance_kg is None or e.dataset_balance_kg == e.balance_kg)
            and (e.dataset_status is None or e.dataset_status == e.status)
        )
        mismatches += 0 if recorded_matches else 1
        rows.append({
            "ds_id": e.ds_id,
            "district": e.district,
            "crop_id": e.crop_id,
            "cultivated_acres": _number(e.cultivated_acres),
            "yield_kg_per_acre": _number(e.yield_kg_per_acre),
            "supply_kg": _number(e.supply_kg),
            "demand_kg": _number(e.demand_kg),
            "balance_kg": _number(e.balance_kg),
            "surplus_pct": surplus_pct(e.balance_kg, e.demand_kg),
            "salvage_triggered": e.status == SURPLUS,
            "status": e.status,
            "dataset_status": e.dataset_status,
            "matches_dataset_record": recorded_matches,
            "in_jurisdiction": e.ds_id == officer_ds_id,
        })

    for transfer in allocation["transfers"]:
        transfer["involves_jurisdiction"] = officer_ds_id in (
            transfer["from_ds_id"], transfer["to_ds_id"]
        )

    raw_suggestions = document.get("transfer_suggestions")
    dataset_suggestions = raw_suggestions if isinstance(raw_suggestions, list) else None
    if dataset_suggestions is None:
        suggestions_match = None
    else:
        suggestions_match = (
            sorted(_suggestion_key(t) for t in dataset_suggestions if isinstance(t, dict))
            == sorted(_suggestion_key(t) for t in allocation["transfers"])
        )

    return {
        "officer_ds_id": officer_ds_id,
        "demo_data": is_demo_dataset(document),
        "entries": rows,
        "crop_totals": _crop_totals(entries),
        "salvage": {
            **allocation,
            "allocation_status": POLICY_STATUS,
            "matches_dataset_suggestions": suggestions_match,
        },
        "provenance": {
            "dataset": f"data/{DATASET}",
            "version": meta.get("version"),
            "season": meta.get("season"),
            "disclaimer": meta.get("disclaimer"),
            "yield_basis": meta.get("yield_basis"),
            "yield_status": meta.get("yield_status"),
            "basis": "demo_estimate",
            "classification_rule": "surplus if surplus_pct > 20, deficit if surplus_pct <= -10",
            "surplus_trigger_status": "approved",
            "classification_status": POLICY_STATUS,
            "distance_basis": DISTANCE_BASIS,
            "coordinate_source": coordinate_source,
            "dataset_record_mismatches": mismatches,
            "not_included": ["market_prices", "transport_cost", "road_distance",
                             "environmental_impact"],
        },
    }
