"""Administrative CLI. Run from the repository root with the backend venv:

    backend\\.venv\\Scripts\\python.exe -m backend.manage init-db
    backend\\.venv\\Scripts\\python.exe -m backend.manage seed-demo
    backend\\.venv\\Scripts\\python.exe -m backend.manage issue-invite --ds KAL-BUL --hours 48

seed-demo refuses to run unless DEMO_MODE=1. All seeded identities are demo
(is_demo=1) with synthetic +9470000000x phones; they stop working when
DEMO_MODE is not 1.
"""

import argparse
import json
import math
import secrets
import sys
from pathlib import Path

from .catalog import valid_crops
from .config import settings
from .constants import VALID_DS_IDS
from .db import get_connection, init_schema
from .invites import issue_invite
from .phone import is_synthetic_placeholder, try_normalize
from .security import hash_password
from .sms import recipient_eligibility

DEMO_PASSWORD = "NovaDemo#2026"

# Built-in fallback used only when data/sample_farmers.json is absent.
#
# Phone 02 is KAL-AGA, not KAL-BUL as it was before. The authority is M4's own
# dataset: sample_farmers.json meta states "backend/manage.py DEMO_FARMERS seeds
# +94700000002 into KAL-BUL, but here farmer 2 (phone 02) is in KAL-AGA. M2 must
# align DEMO_FARMERS (or seed from this file)." The dataset owner's instruction
# resolves the QA007-C04 mapping question; the backend follows it and never
# rewrites an existing account's DS.
DEMO_FARMERS = [
    ("+94700000001", "KAL-BUL"),
    ("+94700000002", "KAL-AGA"),
    ("+94700000003", "KAL-AGA"),
    ("+94700000004", "ANU-THA"),
]

# Synthetic plots per demo farmer phone, used with the fallback list above.
# crop_id values are the approved core crops from data/crops.json v1.1.
DEMO_PLOTS = {
    "+94700000001": [("Lower paddy field", "paddy", 2.0), ("Home garden", "chilli", 0.5)],
    "+94700000002": [("Riverside plot", "paddy", 1.25)],
    "+94700000003": [("Upper terrace", "tomato", 0.75)],
    "+94700000004": [("Tank-fed field", "paddy", 3.5), ("Vegetable strip", "carrot", 1.0)],
}

MAX_SEED_ACRES = 1000.0


def load_demo_farmers() -> tuple[list[dict], str]:
    """Return ([{phone, ds_id, plots}], source) from M4's dataset when present.

    data/sample_farmers.json (M4) is the authoritative demo roster. Every record
    is validated before use: canonical mobile number, pilot DS division, approved
    crop_id, finite positive acreage. An invalid record is skipped, never
    repaired, and the fallback roster is used only if the file is missing or
    unreadable.
    """
    path = Path(settings.nova_data_dir) / "sample_farmers.json"
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        records = raw["farmers"] if isinstance(raw, dict) else raw
        if not isinstance(records, list) or not records:
            raise ValueError("sample_farmers.json contains no farmers")
    except Exception as exc:  # noqa: BLE001 - any unreadable dataset falls back
        print(f"sample_farmers.json unavailable ({exc}); using built-in demo roster")
        return (
            [
                {
                    "phone": phone,
                    "ds_id": ds_id,
                    "plots": [
                        {"name": n, "crop_id": c, "acres": a}
                        for n, c, a in DEMO_PLOTS.get(phone, [])
                    ],
                }
                for phone, ds_id in DEMO_FARMERS
            ],
            "builtin_fallback",
        )

    crop_ids, _crop_source = valid_crops()
    farmers: list[dict] = []
    for record in records:
        if not isinstance(record, dict):
            continue
        canonical = try_normalize(record.get("phone"))
        ds_id = str(record.get("ds_id", "")).strip().upper()
        if canonical is None or ds_id not in VALID_DS_IDS:
            print(f"  skipped dataset record {record.get('farmer_id')!r}: invalid phone or ds_id")
            continue
        plots = []
        for index, plot in enumerate(record.get("plots") or [], start=1):
            if not isinstance(plot, dict):
                continue
            crop_id = str(plot.get("crop", "")).strip().lower()
            acres = plot.get("acres")
            if crop_id not in crop_ids:
                print(f"  skipped plot for {canonical}: unsupported crop {crop_id!r}")
                continue
            if not isinstance(acres, (int, float)) or isinstance(acres, bool):
                continue
            if not math.isfinite(acres) or not 0 < acres <= MAX_SEED_ACRES:
                print(f"  skipped plot for {canonical}: acreage {acres!r} out of range")
                continue
            name = str(plot.get("plot_id") or f"plot_{index}").strip()
            plots.append({"name": name, "crop_id": crop_id, "acres": float(acres)})
        farmers.append({"phone": canonical, "ds_id": ds_id, "plots": plots})
    if not farmers:
        raise SystemExit("sample_farmers.json held no usable records; nothing seeded")
    return farmers, "data/sample_farmers.json"


def cmd_init_db(_args: argparse.Namespace) -> int:
    conn = get_connection()
    try:
        init_schema(conn)
        applied = [r[0] for r in conn.execute("SELECT name FROM schema_migrations ORDER BY name")]
    finally:
        conn.close()
    print(f"Database ready at {settings.db_path}")
    print("Applied migrations: " + ", ".join(applied))
    return 0


def cmd_seed_demo(_args: argparse.Namespace) -> int:
    """Seed the approved demo roster idempotently and conflict-aware.

    Three safety rules, all from QA-007 P1-E / QA007-C04, where a probe showed the
    previous version attaching a demo plot to a pre-existing PRODUCTION account
    that happened to hold the same phone number:

    * an existing account that is not a demo identity is never touched, and never
      receives a seeded plot;
    * an existing demo account whose ds_id differs from the dataset keeps its own
      ds_id and is skipped -- jurisdiction is never reassigned here;
    * every conflict is reported, so the operator decides rather than the script.

    Re-running creates nothing new: users are matched on canonical phone and plots
    on UNIQUE(user_id, name).
    """
    if not settings.demo_mode:
        print("Refusing to seed: DEMO_MODE must be 1 for demo identities.", file=sys.stderr)
        return 2
    farmers, source = load_demo_farmers()
    print(f"Demo roster source: {source} ({len(farmers)} farmer record(s))")

    conn = get_connection()
    created = plots_created = 0
    conflicts: list[str] = []
    try:
        init_schema(conn)
        pw_hash = hash_password(DEMO_PASSWORD)
        with conn:
            for farmer in farmers:
                phone, ds_id = farmer["phone"], farmer["ds_id"]
                existing = conn.execute(
                    "SELECT id, ds_id, is_demo FROM users WHERE phone = ?", (phone,)
                ).fetchone()
                if existing is None:
                    user_id = conn.execute(
                        "INSERT INTO users (phone, role, ds_id, pw_hash, is_demo, provenance) "
                        "VALUES (?, 'farmer', ?, ?, 1, 'demo_seed')",
                        (phone, ds_id, pw_hash),
                    ).lastrowid
                    created += 1
                    plot_ds = ds_id
                elif not existing["is_demo"]:
                    conflicts.append(
                        f"{phone}: already held by a PRODUCTION account "
                        f"(user {existing['id']}); left untouched, no plot seeded"
                    )
                    continue
                elif existing["ds_id"] != ds_id:
                    conflicts.append(
                        f"{phone}: dataset says {ds_id}, existing demo account says "
                        f"{existing['ds_id']}; DS not reassigned, no plot seeded"
                    )
                    continue
                else:
                    user_id = existing["id"]
                    plot_ds = existing["ds_id"]

                for plot in farmer["plots"]:
                    plots_created += conn.execute(
                        "INSERT OR IGNORE INTO plots (user_id, name, crop_id, acres, ds_id) "
                        "VALUES (?, ?, ?, ?, ?)",
                        (user_id, plot["name"], plot["crop_id"], plot["acres"], plot_ds),
                    ).rowcount
    finally:
        conn.close()

    print(f"Demo farmers created: {created} (existing phones left unchanged)")
    print(f"Demo plots created:   {plots_created} (existing plots left unchanged)")
    if conflicts:
        print(f"Conflicts requiring a decision ({len(conflicts)}):")
        for line in conflicts:
            print(f"  ! {line}")
    print(f"Demo password for every seeded farmer: {DEMO_PASSWORD}")
    print("Demo officers: claim via POST /api/auth/officer-claim with AGRI-{DISTRICT}-{DS}-2026.")
    return 0


def cmd_issue_invite(args: argparse.Namespace) -> int:
    conn = get_connection()
    try:
        init_schema(conn)
        invite = issue_invite(conn, args.ds, args.hours)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    finally:
        conn.close()
    print("One-time officer invitation (shown once; deliver privately):")
    print(f"  code:       {invite['code']}")
    print(f"  ds_id:      {invite['ds_id']}")
    print(f"  expires_at: {invite['expires_at']}")
    if not settings.officer_invites_enabled:
        print("Note: OFFICER_INVITES_ENABLED is not 1, so the API will not accept it yet.")
    return 0


TEST_RECIPIENT = "test_recipient"
# Approved controlled-test audience: two phones in Kalutara, one in Anuradhapura.
TEST_RECIPIENT_LIMITS = {"KAL": 2, "ANU": 1}


def _masked(phone: str) -> str:
    return f"{phone[:5]}*****{phone[-2:]}"


def cmd_enroll_test_recipient(args: argparse.Namespace) -> int:
    """Record one consenting person as an SMS test recipient (production identity).

    This is the operator's attestation that the owner of the number is taking part
    in the test and agreed to receive it. It sends nothing: delivery still needs
    every real-send gate. An existing account of any other kind is never changed,
    and a recipient's DS is never reassigned.
    """
    if not args.confirm_consent:
        print("Refusing: pass --confirm-consent only after the number's owner agreed.", file=sys.stderr)
        return 2
    evidence = (args.evidence or "").strip()
    if len(evidence) < 10:
        print("Refusing: pass --evidence describing how ownership of the number was verified.",
              file=sys.stderr)
        return 2
    phone = try_normalize(args.phone)
    ds_id = args.ds.strip().upper()
    if phone is None or is_synthetic_placeholder(phone):
        print("Refusing: not a real Sri Lankan mobile number.", file=sys.stderr)
        return 2
    if ds_id not in VALID_DS_IDS:
        print(f"Refusing: {ds_id} is not a pilot DS division.", file=sys.stderr)
        return 2

    conn = get_connection()
    try:
        init_schema(conn)
        with conn:
            district = ds_id.split("-")[0]
            enrolled = conn.execute(
                "SELECT COUNT(*) FROM users WHERE provenance = ? AND sms_consent_at IS NOT NULL "
                "AND substr(ds_id, 1, 3) = ? AND phone != ?",
                (TEST_RECIPIENT, district, phone),
            ).fetchone()[0]
            if enrolled >= TEST_RECIPIENT_LIMITS.get(district, 0):
                print(
                    f"Refusing: the approved test audience allows "
                    f"{TEST_RECIPIENT_LIMITS.get(district, 0)} recipient(s) in {district}.",
                    file=sys.stderr,
                )
                return 2
            existing = conn.execute(
                "SELECT id, role, ds_id, is_demo, provenance FROM users WHERE phone = ?", (phone,)
            ).fetchone()
            if existing is None:
                conn.execute(
                    "INSERT INTO users (phone, role, ds_id, pw_hash, is_demo, provenance, name) "
                    "VALUES (?, 'farmer', ?, ?, 0, ?, ?)",
                    (phone, ds_id, hash_password(secrets.token_urlsafe(32)), TEST_RECIPIENT, args.name),
                )
            elif (existing["role"], existing["is_demo"], existing["provenance"], existing["ds_id"]) != (
                "farmer", 0, TEST_RECIPIENT, ds_id,
            ):
                print(
                    f"Refusing: {_masked(phone)} already belongs to another account "
                    f"(user {existing['id']}, {existing['ds_id']}); left unchanged.",
                    file=sys.stderr,
                )
                return 2
            conn.execute(
                "UPDATE users SET phone_verified_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), "
                "sms_consent_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), "
                "verification_evidence = ? WHERE phone = ?",
                (evidence[:300], phone),
            )
    finally:
        conn.close()
    print(f"Test recipient {_masked(phone)} enrolled in {ds_id}. No message was sent.")
    return 0


def cmd_revoke_test_recipients(_args: argparse.Namespace) -> int:
    """Withdraw consent from every test recipient. Other accounts are untouched."""
    conn = get_connection()
    try:
        init_schema(conn)
        with conn:
            revoked = conn.execute(
                "UPDATE users SET sms_consent_at = NULL WHERE provenance = ? "
                "AND sms_consent_at IS NOT NULL",
                (TEST_RECIPIENT,),
            ).rowcount
    finally:
        conn.close()
    print(f"Consent withdrawn for {revoked} test recipient(s).")
    return 0


def cmd_preview_recipients(args: argparse.Namespace) -> int:
    """Show who a production officer's alert for one DS would reach. Sends nothing."""
    ds_id = args.ds.strip().upper()
    if ds_id not in VALID_DS_IDS:
        print(f"{ds_id} is not a pilot DS division.", file=sys.stderr)
        return 2
    conn = get_connection()
    try:
        init_schema(conn)
        rows = conn.execute(
            "SELECT phone, phone_verified_at, sms_consent_at, provenance FROM users "
            "WHERE role = 'farmer' AND ds_id = ? AND is_demo = 0 ORDER BY id",
            (ds_id,),
        ).fetchall()
    finally:
        conn.close()
    eligible = 0
    for row in rows:
        allowed, reason = recipient_eligibility(row)
        eligible += allowed
        print(f"  {_masked(row['phone'])}  {'ELIGIBLE' if allowed else 'excluded: ' + str(reason)}")
    print(f"{ds_id}: {eligible} of {len(rows)} production farmer(s) eligible for a real message.")
    configured = bool(
        settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from_number
    )
    print(
        f"Gates: SMS_DRY_RUN={int(settings.sms_dry_run)} "
        f"SMS_REAL_SEND_APPROVED={int(settings.sms_real_send_approved)} "
        f"DEMO_MODE={int(settings.demo_mode)} twilio_configured={int(configured)}"
    )
    return 0


def cmd_auto_alert_cycle(args: argparse.Namespace) -> int:
    """One automatic-alert cycle. Without --send it only reports decisions."""
    from . import auto_alerts

    conn = get_connection()
    try:
        init_schema(conn)
    finally:
        conn.close()
    print(json.dumps(auto_alerts.run_cycle(send=args.send), indent=2))
    return 0


def cmd_warm_weather(_args: argparse.Namespace) -> int:
    """Store the ten-year rainfall baseline of every DS, for risk without the archive.

    Risk needs this baseline. Once stored in the database it is not downloaded
    again, so offline (fallback weather) risk can still be computed. Reads public
    Open-Meteo data only, one division at a time.
    """
    from . import weather_service

    conn = get_connection()
    try:
        init_schema(conn)
    finally:
        conn.close()
    missing = []
    for ds_id in sorted(VALID_DS_IDS):
        history, _ = weather_service.get_history(ds_id, None)
        stored = history is not None and history.get("monthly_avg_rain_mm") is not None
        print(f"  {ds_id}: {'baseline stored' if stored else 'UNAVAILABLE'}")
        if not stored:
            missing.append(ds_id)
    print(f"{len(VALID_DS_IDS) - len(missing)} of {len(VALID_DS_IDS)} baselines in {settings.db_path}")
    return 1 if missing else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="backend.manage")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("init-db", help="Create tables and apply migrations").set_defaults(func=cmd_init_db)
    sub.add_parser("seed-demo", help="Create synthetic demo farmers (DEMO_MODE=1 only)").set_defaults(
        func=cmd_seed_demo
    )
    p_inv = sub.add_parser("issue-invite", help="Issue a single-use DS-bound officer invitation")
    p_inv.add_argument("--ds", required=True)
    p_inv.add_argument("--hours", type=int, default=48)
    p_inv.set_defaults(func=cmd_issue_invite)
    p_enr = sub.add_parser("enroll-test-recipient", help="Record a consenting SMS test recipient")
    p_enr.add_argument("--phone", required=True)
    p_enr.add_argument("--ds", required=True)
    p_enr.add_argument("--name", default=None)
    p_enr.add_argument("--confirm-consent", action="store_true")
    p_enr.add_argument("--evidence", default=None, help="How ownership was verified")
    p_enr.set_defaults(func=cmd_enroll_test_recipient)
    sub.add_parser("revoke-test-recipients", help="Withdraw all test recipients' consent").set_defaults(
        func=cmd_revoke_test_recipients
    )
    p_pre = sub.add_parser("preview-recipients", help="List who a real DS alert would reach")
    p_pre.add_argument("--ds", required=True)
    p_pre.set_defaults(func=cmd_preview_recipients)
    sub.add_parser("warm-weather", help="Store all ten-year rainfall baselines").set_defaults(
        func=cmd_warm_weather
    )
    p_auto = sub.add_parser("auto-alert-cycle", help="Evaluate automatic alerts once")
    p_auto.add_argument("--send", action="store_true",
                        help="Dispatch eligible alerts (dry run unless every SMS gate is open)")
    p_auto.set_defaults(func=cmd_auto_alert_cycle)
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
