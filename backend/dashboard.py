"""Officer dashboard aggregation (WP-04).

The route in routes/features.py stays the only HTTP entry point; this module
holds the queries and aggregation so they can be tested without HTTP.

Key names for the additive sections -- ds_markers, relief_queue,
impact_totals, sms_stats -- follow M4's Document 00 fixture
data/mock/dashboard.json, so the frontend can bind to real data without a
rename. Values are real or explicitly null; nothing is filled in to look like
the fixture.

JURISDICTION
------------
Farmer-level records (relief queue, completed tasks, SMS history) are always
restricted to the officer's verified ds_id AND identity class (demo vs
production). The 12-DS map carries only public geography and risk for other
divisions; counts for another DS are null, not shown.

UNKNOWN STAYS UNKNOWN
---------------------
A marker's risk is null unless risk_status is "computed"; "stale" and
"unavailable" are never shown as zero or green. A demo officer may additionally
see a ``simulated_risk`` block during an active simulation -- a separate key,
never written into the live risk fields.

Not included: ``crop_balance`` (M4's two files define it differently --
QA009-C13) and ``claim_slip_data`` (served per report by
GET /api/damage-report/{id}).
"""

from __future__ import annotations

import sqlite3

from . import flood_simulation, risk
from .impact import compute_impact
from .sms import cooldown_until, inbound_configured
from .weather_service import ds_catalog

QUEUE_ORDER = "high_then_unassessed_then_medium_then_low"


def ds_markers(conn: sqlite3.Connection, officer: dict) -> dict:
    """The 12-DS map plus an aggregate risk summary."""
    catalog, coordinate_source = ds_catalog()
    is_demo = 1 if officer["is_demo"] else 0
    assessments = risk.assess_all()
    simulation = flood_simulation.overlay(conn, officer_is_demo=bool(officer["is_demo"]))
    simulated = simulation.get("assessments", {})
    own = officer["ds_id"]
    own_farmers = conn.execute(
        "SELECT COUNT(*) FROM users WHERE role = 'farmer' AND ds_id = ? AND is_demo = ?",
        (own, is_demo),
    ).fetchone()[0]

    markers = []
    for ds_id in sorted(catalog):
        entry = catalog[ds_id]
        in_jurisdiction = ds_id == own
        sim = simulated.get(ds_id)
        markers.append({
            "ds_id": ds_id,
            "district": entry.get("district"),
            "name_si": entry.get("name_si"),
            "name_ta": entry.get("name_ta"),
            "name_en": entry.get("name_en"),
            "lat": entry["lat"],
            "lon": entry["lon"],
            **assessments[ds_id].as_fields(),
            "in_jurisdiction": in_jurisdiction,
            # Aggregate counts only for the officer's own DS.
            "registered_farmers": own_farmers if in_jurisdiction else None,
            "officer_claimed": True if in_jurisdiction else None,
            "last_updated": assessments[ds_id].assessed_at,
            "simulated_risk": sim.as_dict() if sim is not None else None,
        })
    return {
        "ds_markers": markers,
        "risk_summary": risk.summarize(assessments),
        "simulation": (
            {"simulation_id": simulation["simulation_id"],
             "scenario_id": simulation["scenario_id"],
             "summary": risk.summarize(list(simulated.values()))}
            if simulation else None
        ),
        "map_coordinate_source": coordinate_source,
    }


def relief_queue(conn: sqlite3.Connection, officer: dict) -> list[dict]:
    """Own-DS damage reports awaiting relief, in suggested review order.

    HIGH first, then reports nobody has assessed (pending, unavailable or never
    requested) so they cannot sink under assessed low-urgency ones, then MEDIUM
    and LOW. Higher priority_score first within a level, then oldest first.
    Triage is AI decision support. Photos are never stored (uploads.py), so
    photo_path is null.
    """
    is_demo = 1 if officer["is_demo"] else 0
    rows = conn.execute(
        "SELECT d.id, d.description, d.crop_id, d.acres_affected, d.gn_name, d.lat, d.lon, "
        "d.status, d.assessment_status, d.photo_sha256, d.reported_at, u.name AS farmer_name, "
        "d.triage_urgency, d.triage_reason, d.triage_priority_score "
        "FROM damage_reports d JOIN users u ON u.id = d.user_id "
        "WHERE d.ds_id = ? AND u.is_demo = ? "
        "ORDER BY CASE d.triage_urgency WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 2 "
        "WHEN 'LOW' THEN 3 ELSE 1 END, "
        "COALESCE(d.triage_priority_score, 0) DESC, d.reported_at ASC, d.id ASC",
        (officer["ds_id"], is_demo),
    ).fetchall()
    return [
        {
            "report_id": r["id"],
            "farmer_name": r["farmer_name"],
            "ds_id": officer["ds_id"],
            "gn_name": r["gn_name"],
            "lat": r["lat"],
            "lon": r["lon"],
            "crop_id": r["crop_id"],
            "acres_affected": r["acres_affected"],
            "description": r["description"],
            "status": r["status"],
            "assessment_status": r["assessment_status"],
            "triage_priority": r["triage_urgency"],
            "triage_reason": r["triage_reason"],
            "priority_score": r["triage_priority_score"],
            "has_photo": r["photo_sha256"] is not None,
            "photo_path": None,
            "created_at": r["reported_at"],
        }
        for r in rows
    ]


def impact_totals(completed: list[dict]) -> dict:
    """Deterministic totals over valid completions (CLAUDE.md Rule 4).

    The same per-acre coefficients as total_impact, under the fixture's key
    names, plus counts the fixture expects.
    """
    valid = [t for t in completed if t["acres"] is not None and t["acres"] >= 0]
    acres = round(sum(t["acres"] for t in valid), 2)
    impact = compute_impact(acres)
    return {
        "actions_completed": len(valid),
        "farmers_protected": len({t["user_id"] for t in valid}),
        "acres_protected": acres,
        "water_l": impact["water_saved_l"],
        "fertilizer_kg": impact["fertilizer_saved_kg"],
        "money_rs": impact["cost_saved_lkr"],
        "energy_kwh": impact["energy_saved_kwh"],
        "co2e_kg": impact["emissions_avoided_kg_co2e"],
        "basis": impact["basis"],
        "label": impact["note"],
    }


def sms_replies(conn: sqlite3.Connection, officer: dict) -> list[dict]:
    """Latest inbound replies from the officer's own DS and identity class."""
    rows = conn.execute(
        "SELECT r.reply_code, r.dispatch_id, r.damage_report_id, r.received_at, "
        "r.user_id, u.name AS farmer_name "
        "FROM sms_replies r JOIN users u ON u.id = r.user_id "
        "WHERE r.ds_id = ? AND r.is_demo = ? ORDER BY r.id DESC LIMIT 20",
        (officer["ds_id"], 1 if officer["is_demo"] else 0),
    ).fetchall()
    return [dict(r) for r in rows]


def sms_stats(conn: sqlite3.Connection, officer: dict) -> dict:
    """Own-DS dispatch statistics. Unavailable figures are null, not zero.

    Delivery receipts are not integrated, so the delivered count is null. Reply
    counts are null unless the inbound webhook is configured.
    """
    is_demo = 1 if officer["is_demo"] else 0
    row = conn.execute(
        "SELECT COUNT(*) AS dispatches, COALESCE(SUM(recipient_count), 0) AS recipients, "
        "COALESCE(SUM(sent_count), 0) AS sent, COALESCE(SUM(failed_count), 0) AS failed, "
        "COALESCE(SUM(CASE WHEN dry_run = 1 THEN 1 ELSE 0 END), 0) AS dry_runs "
        "FROM sms_log WHERE ds_id = ? AND is_demo = ?",
        (officer["ds_id"], is_demo),
    ).fetchone()
    until = cooldown_until(conn, officer["ds_id"], is_demo)
    inbound = inbound_configured()
    replies = conn.execute(
        "SELECT COUNT(*) AS total, "
        "COALESCE(SUM(reply_code = '1'), 0) AS ones, COALESCE(SUM(reply_code = '2'), 0) AS twos "
        "FROM sms_replies WHERE ds_id = ? AND is_demo = ?",
        (officer["ds_id"], is_demo),
    ).fetchone()
    return {
        "total_dispatches": row["dispatches"],
        "dry_run_dispatches": row["dry_runs"],
        "total_recipients": row["recipients"],
        "total_sent": row["sent"],
        "total_failed": row["failed"],
        "total_delivered": None,
        "total_replies": replies["total"] if inbound else None,
        "reply_1_confirmed": replies["ones"] if inbound else None,
        "reply_2_damage_sos": replies["twos"] if inbound else None,
        "delivery_receipts_status": "not_integrated",
        "two_way_status": "webhook_configured" if inbound else "not_enabled",
        # Ratified (DEV-012): replies are a labelled simulation; no handset can
        # reply to a Sri Lankan Twilio sender.
        "two_way_mode": "labelled_simulation",
        # Same timestamp format as POST /api/alerts/send's cooldown_until.
        "active_cooldowns": (
            [{"ds_id": officer["ds_id"],
              "cooldown_until": until.strftime("%Y-%m-%dT%H:%M:%S.%fZ")}]
            if until else []
        ),
    }
