"""Administrative CLI. Run from the repository root with the backend venv:

    backend\\.venv\\Scripts\\python.exe -m backend.manage init-db
    backend\\.venv\\Scripts\\python.exe -m backend.manage seed-demo
    backend\\.venv\\Scripts\\python.exe -m backend.manage issue-invite --ds KAL-BUL --hours 48

seed-demo refuses to run unless DEMO_MODE=1. All seeded identities are demo
(is_demo=1) with synthetic +9470000000x phones; they stop working when
DEMO_MODE is not 1.
"""

import argparse
import sys

from .config import settings
from .db import get_connection, init_schema
from .invites import issue_invite
from .security import hash_password

DEMO_PASSWORD = "NovaDemo#2026"

# Synthetic farmers only (no real personal data). Two DS in Kalutara for
# cross-DS isolation checks, one in Anuradhapura.
DEMO_FARMERS = [
    ("+94700000001", "KAL-BUL"),
    ("+94700000002", "KAL-BUL"),
    ("+94700000003", "KAL-AGA"),
    ("+94700000004", "ANU-THA"),
]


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
    if not settings.demo_mode:
        print("Refusing to seed: DEMO_MODE must be 1 for demo identities.", file=sys.stderr)
        return 2
    conn = get_connection()
    try:
        init_schema(conn)
        pw_hash = hash_password(DEMO_PASSWORD)
        created = 0
        with conn:
            for phone, ds_id in DEMO_FARMERS:
                cur = conn.execute(
                    "INSERT OR IGNORE INTO users (phone, role, ds_id, pw_hash, is_demo, provenance) "
                    "VALUES (?, 'farmer', ?, ?, 1, 'demo_seed')",
                    (phone, ds_id, pw_hash),
                )
                created += cur.rowcount
    finally:
        conn.close()
    print(f"Demo farmers created: {created} (existing phones left unchanged)")
    for phone, ds_id in DEMO_FARMERS:
        print(f"  farmer {phone}  ds_id={ds_id}  password={DEMO_PASSWORD}")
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
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
