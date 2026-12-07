"""Offline flood-simulation demo (WP-06).

The scenario is M4's data/flood_scenario.json. Its own trigger block says
automatic SMS is ``blocked_until_risk_formula_approved`` and the mode is
``officer_manual_send_per_ds``: in the demo each affected DS officer presses
Send, which goes through the ordinary POST /api/alerts/send path with its
jurisdiction filter, cooldown and dry run. This module therefore never sends,
schedules or queues a message.

What it does:

* validates the scenario strictly (a scenario not labelled demo data is
  refused, so invented numbers can never be run as if they were real);
* records one active simulation in demo_simulations -- the only state the
  demo owns and the only state reset touches;
* exposes simulated per-DS risk, labelled ``simulated``, for the officer
  dashboard overlay. The public weather endpoint never sees it.

SEPARATION GUARANTEES
---------------------
* Routes exist only in DEMO_MODE=1 and only for demo officer identities.
* Real SMS is impossible from a simulation under any configuration: the
  simulation does not call dispatch, and in DEMO_MODE=1 real_sms_allowed() is
  False for every officer anyway.
* Simulated risk never issues a creditable task. The scenario's farmer actions
  still reference the retired {action, acres} completion body, which the
  backend rejects (QA007-C09); the demo uses real, server-issued tasks.
"""

from __future__ import annotations

import dataclasses
import re
import sqlite3
from typing import Any

from . import risk
from .datasets import DatasetUnavailable, is_demo_dataset, load_json, meta_of
from .rescue_plans import load_plans
from .sms import SmsValidationError, validate_message

DATASET = "flood_scenario.json"
NOTICE = (
    "Simulated values for a demonstration. Not an observation, a forecast or a "
    "disaster warning."
)
DISPATCH_MODE = "officer_manual_send_per_ds"
_SCENARIO_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_]{2,63}$")
_LANGS = ("si", "ta", "en")


class SimulationUnavailable(Exception):
    """The scenario is missing, invalid, or not labelled as demo data."""


def _validated_dispatches(raw: Any, affected: set[str]) -> dict[str, dict]:
    if not isinstance(raw, list):
        raise SimulationUnavailable("officer_dispatches must be a list")
    prefills: dict[str, dict] = {}
    for index, item in enumerate(raw):
        where = f"officer_dispatches[{index}]"
        if not isinstance(item, dict) or not isinstance(item.get("request"), dict):
            raise SimulationUnavailable(f"{where} must carry a request object")
        ds_id = item.get("ds_id")
        if ds_id not in affected or ds_id in prefills:
            raise SimulationUnavailable(f"{where}.ds_id must be a unique affected DS")
        lang = item["request"].get("lang")
        if lang not in _LANGS:
            raise SimulationUnavailable(f"{where}.request.lang is invalid")
        try:
            message, info = validate_message(str(item["request"].get("message") or ""))
        except SmsValidationError as exc:
            raise SimulationUnavailable(f"{where}.request.message is not sendable: {exc}") from exc
        # officer_code and expected-recipient lists are deliberately not carried
        # forward: a claim code is a credential, and recipient lists are test data.
        prefills[ds_id] = {
            "message": message,
            "lang": lang,
            "encoding": info["encoding"],
            "segments": info["segments"],
        }
    return prefills


def load_scenario() -> dict:
    """Return the validated scenario. Raises SimulationUnavailable."""
    try:
        document = load_json(DATASET)
    except DatasetUnavailable as exc:
        raise SimulationUnavailable(str(exc)) from exc
    if not isinstance(document, dict):
        raise SimulationUnavailable("flood_scenario.json must be an object")
    if not is_demo_dataset(document):
        raise SimulationUnavailable("scenario is not labelled demo_data; refusing to simulate")

    scenario_id = document.get("scenario_id")
    if not isinstance(scenario_id, str) or not _SCENARIO_ID_RE.match(scenario_id):
        raise SimulationUnavailable("scenario_id is invalid")
    hazard = document.get("hazard")
    if hazard not in risk.HAZARDS:
        raise SimulationUnavailable("scenario hazard is not a known hazard")
    titles = {lang: document.get(f"title_{lang}") for lang in _LANGS}
    if any(not isinstance(t, str) or not t.strip() for t in titles.values()):
        raise SimulationUnavailable("scenario titles must exist in si, ta and en")

    affected_list = document.get("affected_ds_ids")
    if not isinstance(affected_list, list) or not affected_list:
        raise SimulationUnavailable("affected_ds_ids must be a non-empty list")
    affected = set(affected_list)
    if len(affected) != len(affected_list):
        raise SimulationUnavailable("affected_ds_ids contains duplicates")

    risks = _validated_risks(document.get("ds_risks"), scenario_id, affected)
    return {
        "scenario_id": scenario_id,
        "version": meta_of(document).get("version"),
        "hazard": hazard,
        "titles": titles,
        "affected_ds_ids": sorted(affected),
        "risks": risks,
        "prefills": _validated_dispatches(document.get("officer_dispatches"), affected),
    }


def _validated_risks(raw_risks: Any, scenario_id: str, affected: set[str]) -> dict[str, dict]:
    if not isinstance(raw_risks, list):
        raise SimulationUnavailable("ds_risks must be a list")
    risks: dict[str, dict] = {}
    for index, item in enumerate(raw_risks):
        where = f"ds_risks[{index}]"
        if not isinstance(item, dict) or item.get("ds_id") in risks:
            raise SimulationUnavailable(f"{where} is invalid or duplicated")
        try:
            assessment = risk.simulated(
                item.get("ds_id"), item.get("risk_pct"), item.get("eta_hours"),
                item.get("hazard"), scenario_id=scenario_id,
            )
        except risk.InvalidRiskValue as exc:
            raise SimulationUnavailable(f"{where}: {exc}") from exc
        # The recorded colour must agree with the approved bands; a scenario that
        # says "red" for 55 % would teach the audience the wrong thing.
        if item.get("risk_level") is not None and item["risk_level"] != assessment.risk_level:
            raise SimulationUnavailable(f"{where}.risk_level contradicts the approved bands")
        plan_id = item.get("rescue_plan_id")
        if plan_id is not None and not isinstance(plan_id, str):
            raise SimulationUnavailable(f"{where}.rescue_plan_id must be text")
        risks[assessment.ds_id] = {"values": item, "rescue_plan_id": plan_id}
    if set(risks) != affected:
        raise SimulationUnavailable("ds_risks must cover exactly the affected_ds_ids")
    return risks


def _rescue_plan_check(scenario: dict) -> dict:
    """Confirm referenced plans exist. Content is never returned (B-4)."""
    referenced = sorted({r["rescue_plan_id"] for r in scenario["risks"].values()
                         if r["rescue_plan_id"]})
    try:
        plans, review = load_plans()
    except DatasetUnavailable:
        return {"referenced": referenced, "status": "rescue_dataset_unavailable",
                "missing": None, "review_status": None, "publishable": False}
    known = {p["plan_id"] for p in plans}
    return {
        "referenced": referenced,
        "status": "checked",
        "missing": [p for p in referenced if p not in known],
        "review_status": review["review_status"],
        "publishable": review["publishable"],
    }


def assessments(scenario: dict, started_at: str | None) -> dict[str, risk.RiskAssessment]:
    """Simulated assessments, timestamped at the simulation start."""
    out = {}
    for ds_id, entry in scenario["risks"].items():
        v = entry["values"]
        a = risk.simulated(ds_id, v.get("risk_pct"), v.get("eta_hours"), v.get("hazard"),
                           scenario_id=scenario["scenario_id"])
        out[ds_id] = dataclasses.replace(a, assessed_at=started_at)
    return out


# ---------------------------------------------------------------------------
# Designated state (demo_simulations)
# ---------------------------------------------------------------------------

def active(conn: sqlite3.Connection) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM demo_simulations WHERE status = 'active'"
    ).fetchone()


def start(conn: sqlite3.Connection, officer_id: int, scenario: dict) -> tuple[sqlite3.Row, bool]:
    """Idempotent: returns (row, already_active). Safe under concurrent calls."""
    created = False
    try:
        with conn:
            existing = active(conn)
            if existing is not None:
                return existing, True
            conn.execute(
                "INSERT INTO demo_simulations (scenario_id, scenario_version, started_by) "
                "VALUES (?, ?, ?)",
                (scenario["scenario_id"], scenario["version"], officer_id),
            )
            created = True
    except sqlite3.IntegrityError:
        # Another request won the race between the read and the insert; the
        # partial unique index rejected this one, so return the winner's row.
        created = False
    row = active(conn)
    if row is None:  # pragma: no cover - only if a reset ran in between
        raise SimulationUnavailable("simulation ended while starting")
    return row, not created


def end(conn: sqlite3.Connection, officer_id: int) -> sqlite3.Row | None:
    """End the active simulation. Returns the ended row, or None if none was active."""
    with conn:
        row = active(conn)
        if row is None:
            return None
        conn.execute(
            "UPDATE demo_simulations SET status = 'ended', ended_by = ?, "
            "ended_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') "
            "WHERE id = ? AND status = 'active'",
            (officer_id, row["id"]),
        )
    return conn.execute("SELECT * FROM demo_simulations WHERE id = ?", (row["id"],)).fetchone()


def overlay(conn: sqlite3.Connection, *, officer_is_demo: bool) -> dict:
    """Simulated risk for the dashboard map, or {} when none applies.

    Production identities never see simulated values, and a stored simulation
    whose scenario no longer matches the dataset is ignored rather than shown
    with someone else's numbers.
    """
    if not officer_is_demo:
        return {}
    row = active(conn)
    if row is None:
        return {}
    try:
        scenario = load_scenario()
    except SimulationUnavailable:
        return {}
    if scenario["scenario_id"] != row["scenario_id"]:
        return {}
    return {
        "simulation_id": row["id"],
        "scenario_id": row["scenario_id"],
        "assessments": assessments(scenario, row["started_at"]),
    }


def view(scenario: dict, row: sqlite3.Row, officer_ds_id: str, *, already_active: bool) -> dict:
    sims = assessments(scenario, row["started_at"])
    own_affected = officer_ds_id in scenario["risks"]
    return {
        "simulation_id": row["id"],
        "status": row["status"],
        "already_active": already_active,
        "started_at": row["started_at"],
        "is_simulation": True,
        "notice": NOTICE,
        "scenario_id": scenario["scenario_id"],
        "titles": scenario["titles"],
        "hazard": scenario["hazard"],
        "affected_ds_ids": scenario["affected_ds_ids"],
        "ds_risks": [
            {**sims[ds].as_dict(), "rescue_plan_id": scenario["risks"][ds]["rescue_plan_id"]}
            for ds in scenario["affected_ds_ids"]
        ],
        "own_ds_affected": own_affected,
        # Prefilled text for this officer's own DS only; it is sent, if at all,
        # by the officer through POST /api/alerts/send like any other alert.
        "own_ds_prefilled_alert": scenario["prefills"].get(officer_ds_id) if own_affected else None,
        "dispatch_mode": DISPATCH_MODE,
        "automatic_dispatch": False,
        "real_sms_possible": False,
        "rescue_plans": _rescue_plan_check(scenario),
        "provenance": {
            "dataset": f"data/{DATASET}",
            "version": scenario["version"],
            "demo_data": True,
        },
    }
