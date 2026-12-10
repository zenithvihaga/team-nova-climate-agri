"""Deterministic Impact Counter (CLAUDE.md Rule 4). Model-based estimates, not measurements."""

WATER_SAVED_L_PER_ACRE = 4000.0
FERTILIZER_SAVED_KG_PER_ACRE = 15.0
COST_SAVED_LKR_PER_ACRE = 4500.0
ENERGY_SAVED_KWH_PER_ACRE = 2.5
# round(15*3 + 2.5*0.5, 1) = round(46.25, 1) = 46.2
EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE = round(15 * 3 + 2.5 * 0.5, 1)

IMPACT_NOTE = "Estimates based on approved per-acre coefficients (not measured values)"
IMPACT_BASIS = "model_estimate"


def compute_impact(acres: float) -> dict:
    acres = max(float(acres), 0.0)
    return {
        "water_saved_l": round(acres * WATER_SAVED_L_PER_ACRE, 2),
        "fertilizer_saved_kg": round(acres * FERTILIZER_SAVED_KG_PER_ACRE, 2),
        "cost_saved_lkr": round(acres * COST_SAVED_LKR_PER_ACRE, 2),
        "energy_saved_kwh": round(acres * ENERGY_SAVED_KWH_PER_ACRE, 2),
        "emissions_avoided_kg_co2e": round(acres * EMISSIONS_AVOIDED_KG_CO2E_PER_ACRE, 2),
        "basis": IMPACT_BASIS,
        "note": IMPACT_NOTE,
    }
