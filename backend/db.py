"""SQLite connection factory and transactional, idempotent schema migrations.

Migration rules (QA-005B):
- Every migration runs inside one explicit BEGIN IMMEDIATE transaction and is
  recorded in schema_migrations in that same transaction; any error rolls the
  whole migration back.
- Historical rows are never clamped, deleted or deduplicated. Row counts and
  ids are verified after every table rebuild.
- Leftover artifacts of the retired migration 001 (todo_log_new) are recovered
  without data loss, or the migration aborts with MigrationError.
"""

import logging
import sqlite3
from collections.abc import Callable
from pathlib import Path

from .config import settings

logger = logging.getLogger(__name__)


class MigrationError(RuntimeError):
    """Raised when a migration cannot be applied safely. Nothing is changed."""


def get_connection() -> sqlite3.Connection:
    Path(settings.db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(settings.db_path, check_same_thread=False, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=10000")
    return conn


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _table_exists(conn: sqlite3.Connection, name: str) -> bool:
    return conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
    ).fetchone() is not None


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


def _count(conn: sqlite3.Connection, table: str) -> int:
    return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


# ---------------------------------------------------------------------------
# Base schema (original 582dfd7 shapes; later migrations evolve them)
# ---------------------------------------------------------------------------

_BASE_TABLES = [
    """CREATE TABLE IF NOT EXISTS users (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        phone       TEXT    NOT NULL UNIQUE,
        role        TEXT    NOT NULL CHECK(role IN ('farmer', 'officer')),
        ds_id       TEXT    NOT NULL,
        pw_hash     TEXT    NOT NULL,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
    """CREATE TABLE IF NOT EXISTS officer_claims (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        ds_id       TEXT    NOT NULL UNIQUE,
        user_id     INTEGER NOT NULL REFERENCES users(id),
        claimed_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
    """CREATE TABLE IF NOT EXISTS sms_log (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        ds_id            TEXT    NOT NULL,
        officer_id       INTEGER NOT NULL REFERENCES users(id),
        message          TEXT    NOT NULL,
        recipient_count  INTEGER NOT NULL DEFAULT 0,
        sent_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
    """CREATE TABLE IF NOT EXISTS damage_reports (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id     INTEGER NOT NULL REFERENCES users(id),
        ds_id       TEXT    NOT NULL,
        description TEXT    NOT NULL,
        reported_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
    """CREATE TABLE IF NOT EXISTS todo_log (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id      INTEGER NOT NULL REFERENCES users(id),
        ds_id        TEXT    NOT NULL,
        action       TEXT    NOT NULL,
        acres        REAL    NOT NULL DEFAULT 0.0,
        completed_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
    """CREATE TABLE IF NOT EXISTS schema_migrations (
        name       TEXT NOT NULL PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )""",
]


# ---------------------------------------------------------------------------
# Migrations (each runs inside the caller's transaction)
# ---------------------------------------------------------------------------

def _m002_todo_log_occurrences(conn: sqlite3.Connection) -> None:
    """Allow recurring / multi-plot occurrences; enforce acres >= 0 for new rows only.

    Removes UNIQUE(user_id, action) and the table-level CHECK added by the retired
    migration 001, preserving every historical row (duplicates and negative
    acreage included) with its original id.
    """
    # Recover leftovers of the retired migration 001.
    if _table_exists(conn, "todo_log_new"):
        if not _table_exists(conn, "todo_log"):
            logger.warning("Migration 002: restoring todo_log from leftover todo_log_new")
            conn.execute("ALTER TABLE todo_log_new RENAME TO todo_log")
        elif _count(conn, "todo_log_new") == 0:
            logger.warning("Migration 002: dropping empty leftover table todo_log_new")
            conn.execute("DROP TABLE todo_log_new")
        else:
            raise MigrationError(
                "Both todo_log and a non-empty todo_log_new exist; manual review required"
            )

    if not _table_exists(conn, "todo_log"):
        raise MigrationError("todo_log table is missing")

    before_count = _count(conn, "todo_log")
    before_ids = [r[0] for r in conn.execute("SELECT id FROM todo_log ORDER BY id")]
    negatives = conn.execute("SELECT COUNT(*) FROM todo_log WHERE acres < 0").fetchone()[0]
    if negatives:
        logger.warning(
            "Migration 002: %d historical todo_log row(s) have acres < 0; preserved "
            "unchanged and excluded from impact totals",
            negatives,
        )

    conn.execute("DROP TABLE IF EXISTS todo_log_m002")
    conn.execute(
        """CREATE TABLE todo_log_m002 (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL REFERENCES users(id),
            ds_id           TEXT    NOT NULL,
            action          TEXT    NOT NULL,
            acres           REAL    NOT NULL DEFAULT 0.0,
            completed_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            idempotency_key TEXT
        )"""
    )
    conn.execute(
        "INSERT INTO todo_log_m002 (id, user_id, ds_id, action, acres, completed_at) "
        "SELECT id, user_id, ds_id, action, acres, completed_at FROM todo_log"
    )
    after_ids = [r[0] for r in conn.execute("SELECT id FROM todo_log_m002 ORDER BY id")]
    if after_ids != before_ids or len(after_ids) != before_count:
        raise MigrationError("todo_log copy verification failed")

    conn.execute("DROP TABLE todo_log")
    conn.execute("ALTER TABLE todo_log_m002 RENAME TO todo_log")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_todo_log_user ON todo_log(user_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_todo_log_ds ON todo_log(ds_id)")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_todo_log_idempotency "
        "ON todo_log(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL"
    )
    conn.execute(
        """CREATE TRIGGER IF NOT EXISTS trg_todo_log_acres_insert
           BEFORE INSERT ON todo_log
           WHEN NEW.acres IS NULL OR NEW.acres < 0
           BEGIN SELECT RAISE(ABORT, 'todo_log.acres must be >= 0'); END"""
    )
    conn.execute(
        """CREATE TRIGGER IF NOT EXISTS trg_todo_log_acres_update
           BEFORE UPDATE OF acres ON todo_log
           WHEN NEW.acres IS NULL OR NEW.acres < 0
           BEGIN SELECT RAISE(ABORT, 'todo_log.acres must be >= 0'); END"""
    )


def _m003_users_demo_isolation(conn: sqlite3.Connection) -> None:
    """Flag identities as demo or production.

    Every account that exists before this migration was created through public,
    predictable claim codes or manual inserts, so it is marked demo
    (provenance 'legacy_unverified'). Demo identities are rejected whenever
    DEMO_MODE is not 1, so they can never silently gain production privileges.
    """
    cols = _columns(conn, "users")
    if "is_demo" not in cols:
        # DEFAULT 1 is fail-safe: an insert that forgets the flag stays demo.
        conn.execute("ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 1")
    if "provenance" not in cols:
        conn.execute(
            "ALTER TABLE users ADD COLUMN provenance TEXT NOT NULL DEFAULT 'legacy_unverified'"
        )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_users_ds_role ON users(ds_id, role, is_demo)")


def _m004_officer_claims_scope(conn: sqlite3.Connection) -> None:
    """Scope the one-officer-per-DS rule to demo vs production identities."""
    before_ids = [r[0] for r in conn.execute("SELECT id FROM officer_claims ORDER BY id")]
    conn.execute("DROP TABLE IF EXISTS officer_claims_m004")
    conn.execute(
        """CREATE TABLE officer_claims_m004 (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            ds_id       TEXT    NOT NULL,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            claimed_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            is_demo     INTEGER NOT NULL DEFAULT 1,
            UNIQUE(ds_id, is_demo)
        )"""
    )
    # Legacy claims came from public codes: they are demo claims.
    conn.execute(
        "INSERT INTO officer_claims_m004 (id, ds_id, user_id, claimed_at, is_demo) "
        "SELECT id, ds_id, user_id, claimed_at, 1 FROM officer_claims"
    )
    after_ids = [r[0] for r in conn.execute("SELECT id FROM officer_claims_m004 ORDER BY id")]
    if after_ids != before_ids:
        raise MigrationError("officer_claims copy verification failed")
    conn.execute("DROP TABLE officer_claims")
    conn.execute("ALTER TABLE officer_claims_m004 RENAME TO officer_claims")


def _m005_officer_invites(conn: sqlite3.Connection) -> None:
    conn.execute(
        """CREATE TABLE IF NOT EXISTS officer_invites (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            ds_id        TEXT    NOT NULL,
            code_hash    TEXT    NOT NULL UNIQUE,
            created_at   TEXT    NOT NULL,
            expires_at   TEXT    NOT NULL,
            consumed_at  TEXT,
            consumed_by  INTEGER REFERENCES users(id)
        )"""
    )


def _m006_damage_report_fields(conn: sqlite3.Connection) -> None:
    cols = _columns(conn, "damage_reports")
    additions = {
        "crop_id": "TEXT",
        "acres_affected": "REAL",
        "gn_name": "TEXT",
        "status": "TEXT NOT NULL DEFAULT 'pending'",
    }
    for name, decl in additions.items():
        if name not in cols:
            conn.execute(f"ALTER TABLE damage_reports ADD COLUMN {name} {decl}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_damage_reports_ds ON damage_reports(ds_id)")


def _m007_sms_dispatch(conn: sqlite3.Connection) -> None:
    cols = _columns(conn, "sms_log")
    additions = {
        "lang": "TEXT",
        "encoding": "TEXT",
        "segments": "INTEGER",
        "status": "TEXT NOT NULL DEFAULT 'legacy'",
        "dry_run": "INTEGER NOT NULL DEFAULT 1",
        "is_demo": "INTEGER NOT NULL DEFAULT 1",
        "sent_count": "INTEGER NOT NULL DEFAULT 0",
        "failed_count": "INTEGER NOT NULL DEFAULT 0",
        "message_hash": "TEXT",
        "completed_at": "TEXT",
    }
    for name, decl in additions.items():
        if name not in cols:
            conn.execute(f"ALTER TABLE sms_log ADD COLUMN {name} {decl}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_sms_log_ds_sent ON sms_log(ds_id, is_demo, sent_at)")


def _m008_plots(conn: sqlite3.Connection) -> None:
    """Multi-plot support: a farmer may hold several named plots.

    ds_id is denormalised from the owning user at insert time so DS-scoped queries
    (officer dashboard, SMS targeting) stay single-table; it is always written from
    the verified account, never from a request body.
    """
    conn.execute(
        """CREATE TABLE IF NOT EXISTS plots (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users(id),
            name       TEXT    NOT NULL,
            crop_id    TEXT    NOT NULL,
            acres      REAL    NOT NULL,
            ds_id      TEXT    NOT NULL,
            created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        )"""
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_plots_user ON plots(user_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_plots_ds ON plots(ds_id)")
    # One plot name per farmer: a repeated POST is a conflict, not a silent duplicate.
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_plots_user_name ON plots(user_id, name)"
    )
    # Acreage must be strictly positive and finite; enforced in the DB as well as
    # the API so no code path can record an impossible plot size.
    conn.execute(
        """CREATE TRIGGER IF NOT EXISTS trg_plots_acres_insert
           BEFORE INSERT ON plots
           WHEN NEW.acres IS NULL OR NEW.acres <= 0 OR NEW.acres > 1000
           BEGIN SELECT RAISE(ABORT, 'plots.acres must be > 0 and <= 1000'); END"""
    )
    conn.execute(
        """CREATE TRIGGER IF NOT EXISTS trg_plots_acres_update
           BEFORE UPDATE OF acres ON plots
           WHEN NEW.acres IS NULL OR NEW.acres <= 0 OR NEW.acres > 1000
           BEGIN SELECT RAISE(ABORT, 'plots.acres must be > 0 and <= 1000'); END"""
    )


def _m011_damage_report_location_photo(conn: sqlite3.Connection) -> None:
    """SOS fields: optional location and verified photo metadata.

    Only photo METADATA is stored. Image bytes are validated and discarded, in
    keeping with the existing upload posture (uploads.py: images are never
    stored). Persisting damage photos needs an approved retention and privacy
    policy, which does not exist yet.

    assessment_status tracks AI triage honestly: 'not_requested' until an approved
    M1 triage interface exists, so an unavailable assessment is never presented as
    a completed one.
    """
    cols = _columns(conn, "damage_reports")
    additions = {
        "lat": "REAL",
        "lon": "REAL",
        "photo_sha256": "TEXT",
        "photo_mime": "TEXT",
        "photo_bytes": "INTEGER",
        "assessment_status": "TEXT NOT NULL DEFAULT 'not_requested'",
    }
    for name, decl in additions.items():
        if name not in cols:
            conn.execute(f"ALTER TABLE damage_reports ADD COLUMN {name} {decl}")
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_damage_reports_user ON damage_reports(user_id)"
    )


def _m010_users_name(conn: sqlite3.Connection) -> None:
    """Optional display name, captured at farmer registration.

    Nullable: every pre-existing account keeps NULL and officer views fall back to
    the phone number. Additive only; no endpoint requires it.
    """
    if "name" not in _columns(conn, "users"):
        conn.execute("ALTER TABLE users ADD COLUMN name TEXT")


def _m009_todo_log_plot(conn: sqlite3.Connection) -> None:
    """Link completed tasks to a plot. Historical rows keep plot_id NULL."""
    if "plot_id" not in _columns(conn, "todo_log"):
        conn.execute("ALTER TABLE todo_log ADD COLUMN plot_id INTEGER REFERENCES plots(id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_todo_log_plot ON todo_log(plot_id)")


def _m012_issued_tasks(conn: sqlite3.Connection) -> None:
    """Server-issued task identity (QA-007 P0-A, coordination QA007-C01).

    Before this migration POST /api/todo-complete accepted a client-supplied
    action and acreage after checking only plot ownership, so an independent
    probe credited 1,998 acres of impact on a one-acre plot. Impact credit now
    requires a row in this table, which only the backend creates, from the
    deterministic rule set in todo_rules.py.

    UNIQUE(user_id, plot_id, action) is deliberately unconditional, not scoped to
    open rows: no approved repeat window exists, so the same action on the same
    plot is issuable exactly once and the credit a plot can ever earn is bounded
    by (approved actions x plot acreage). Re-issuing after completion needs the
    repeat policy requested in QA007-C01.

    todo_log keeps every historical row untouched; new rows carry
    issued_task_id, and the partial unique index makes a second credit for one
    issued task impossible even under concurrent submissions.
    """
    conn.execute(
        """CREATE TABLE IF NOT EXISTS issued_tasks (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL REFERENCES users(id),
            plot_id         INTEGER NOT NULL REFERENCES plots(id),
            ds_id           TEXT    NOT NULL,
            action          TEXT    NOT NULL,
            ruleset_version TEXT    NOT NULL,
            issued_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            status          TEXT    NOT NULL DEFAULT 'open'
                            CHECK(status IN ('open', 'completed')),
            completed_at    TEXT
        )"""
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_issued_tasks_user ON issued_tasks(user_id)")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_issued_tasks_identity "
        "ON issued_tasks(user_id, plot_id, action)"
    )
    if "issued_task_id" not in _columns(conn, "todo_log"):
        conn.execute(
            "ALTER TABLE todo_log ADD COLUMN issued_task_id INTEGER REFERENCES issued_tasks(id)"
        )
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_todo_log_issued_task "
        "ON todo_log(issued_task_id) WHERE issued_task_id IS NOT NULL"
    )


def _m013_users_sms_eligibility(conn: sqlite3.Connection) -> None:
    """Verified ownership and SMS consent state (QA-007 P1-E, QA007-C05).

    Both columns are nullable and stay NULL for every existing and newly
    registered account: no approved verification or consent-capture flow exists,
    so nobody is eligible for real delivery and the real-send path selects no
    recipient. That is the intended fail-closed state, not an oversight.
    """
    cols = _columns(conn, "users")
    for name in ("phone_verified_at", "sms_consent_at"):
        if name not in cols:
            conn.execute(f"ALTER TABLE users ADD COLUMN {name} TEXT")


def _m014_canonical_phones(conn: sqlite3.Connection) -> None:
    """Rewrite stored phone numbers to canonical +947XXXXXXXX (QA-007 P1-D).

    Conflict-aware and non-destructive: a row is rewritten only when its
    canonical form is free. Accounts are never merged, deleted or reassigned,
    and a number that is not a valid Sri Lankan mobile (a fixed line or foreign
    number accepted by the old 9-15 digit regex) is left exactly as it is so the
    record stays auditable. Both cases are logged for the operator.
    """
    from .phone import is_canonical, try_normalize

    rows = conn.execute("SELECT id, phone FROM users ORDER BY id").fetchall()
    taken = {r["phone"] for r in rows}
    rewritten = unparseable = conflicts = 0
    for row in rows:
        current = row["phone"]
        if is_canonical(current):
            continue
        canonical = try_normalize(current)
        if canonical is None:
            unparseable += 1
            logger.warning(
                "Migration 014: user %s phone is not a valid Sri Lankan mobile; "
                "left unchanged for manual review",
                row["id"],
            )
            continue
        if canonical in taken:
            conflicts += 1
            logger.warning(
                "Migration 014: user %s would canonicalise onto an existing "
                "number; left unchanged (no account merged)",
                row["id"],
            )
            continue
        conn.execute("UPDATE users SET phone = ? WHERE id = ?", (canonical, row["id"]))
        taken.discard(current)
        taken.add(canonical)
        rewritten += 1
    if rewritten or unparseable or conflicts:
        logger.info(
            "Migration 014: %d phone(s) canonicalised, %d unparseable, %d conflicting",
            rewritten, unparseable, conflicts,
        )


def _m015_demo_simulations(conn: sqlite3.Connection) -> None:
    """Designated state for the flood-simulation demo (WP-06).

    This table is the ONLY thing POST /api/demo/reset may change, and it changes
    rows here only by ending them: users, todo_log, issued_tasks, damage_reports
    and sms_log are never touched by the simulation, so resetting a demo cannot
    erase an account, an impact credit, a damage report or dispatch history.

    At most one simulation is active at a time; the partial unique index makes a
    second concurrent start impossible rather than merely unlikely.
    """
    conn.execute(
        """CREATE TABLE IF NOT EXISTS demo_simulations (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            scenario_id      TEXT    NOT NULL,
            scenario_version TEXT,
            started_by       INTEGER NOT NULL REFERENCES users(id),
            started_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            status           TEXT    NOT NULL DEFAULT 'active'
                             CHECK(status IN ('active', 'ended')),
            ended_by         INTEGER REFERENCES users(id),
            ended_at         TEXT
        )"""
    )
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_demo_simulations_active "
        "ON demo_simulations(status) WHERE status = 'active'"
    )


def _m016_damage_report_triage(conn: sqlite3.Connection) -> None:
    """AI triage result columns. Nullable: existing reports stay 'not_requested'."""
    cols = _columns(conn, "damage_reports")
    additions = {
        "triage_urgency": "TEXT CHECK(triage_urgency IN ('HIGH', 'MEDIUM', 'LOW'))",
        "triage_reason": "TEXT",
        "triage_priority_score": "INTEGER",
        "triaged_at": "TEXT",
    }
    for name, decl in additions.items():
        if name not in cols:
            conn.execute(f"ALTER TABLE damage_reports ADD COLUMN {name} {decl}")


def _m017_sms_replies(conn: sqlite3.Connection) -> None:
    """Inbound SMS replies. UNIQUE(message_sid) makes provider retries and replays inert.

    The message body and phone number are not stored: only which farmer replied
    and with which code.
    """
    conn.execute(
        """CREATE TABLE IF NOT EXISTS sms_replies (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            message_sid      TEXT    NOT NULL UNIQUE,
            user_id          INTEGER NOT NULL REFERENCES users(id),
            ds_id            TEXT    NOT NULL,
            is_demo          INTEGER NOT NULL,
            reply_code       TEXT    NOT NULL CHECK(reply_code IN ('1', '2', 'other')),
            dispatch_id      INTEGER REFERENCES sms_log(id),
            damage_report_id INTEGER REFERENCES damage_reports(id),
            received_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        )"""
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_sms_replies_ds ON sms_replies(ds_id, is_demo)")


def _m018_daily_tasks_and_alert_state(conn: sqlite3.Connection) -> None:
    """One impact credit per (user, plot, action, UTC date), and alert bookkeeping.

    Nothing is deleted or rewritten except the new columns. The once-ever unique
    index on issued_tasks is replaced by a per-day one. A completed historical
    task is dated by its completion, so it also blocks a second credit that day.
    todo_log rows from before server-issued tasks keep credit_date NULL.
    """
    if "task_date" not in _columns(conn, "issued_tasks"):
        conn.execute("ALTER TABLE issued_tasks ADD COLUMN task_date TEXT")
    conn.execute(
        "UPDATE issued_tasks SET task_date = substr(COALESCE(completed_at, issued_at), 1, 10) "
        "WHERE task_date IS NULL"
    )
    # No occurrence may exist without a date, whichever code path inserts it.
    conn.execute(
        """CREATE TRIGGER IF NOT EXISTS trg_issued_tasks_date
           AFTER INSERT ON issued_tasks WHEN NEW.task_date IS NULL
           BEGIN UPDATE issued_tasks SET task_date = substr(NEW.issued_at, 1, 10)
                 WHERE id = NEW.id; END"""
    )
    conn.execute("DROP INDEX IF EXISTS uq_issued_tasks_identity")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_issued_tasks_daily "
        "ON issued_tasks(user_id, plot_id, action, task_date)"
    )
    if "credit_date" not in _columns(conn, "todo_log"):
        conn.execute("ALTER TABLE todo_log ADD COLUMN credit_date TEXT")
    conn.execute(
        "UPDATE todo_log SET credit_date = substr(completed_at, 1, 10) "
        "WHERE issued_task_id IS NOT NULL AND credit_date IS NULL"
    )
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_todo_log_daily_credit "
        "ON todo_log(user_id, plot_id, action, credit_date) WHERE credit_date IS NOT NULL"
    )
    if "auto_event_key" not in _columns(conn, "sms_log"):
        conn.execute("ALTER TABLE sms_log ADD COLUMN auto_event_key TEXT")
    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_log_auto_event "
        "ON sms_log(auto_event_key) WHERE auto_event_key IS NOT NULL"
    )
    if "verification_evidence" not in _columns(conn, "users"):
        conn.execute("ALTER TABLE users ADD COLUMN verification_evidence TEXT")
    # Past-years rainfall never changes, so a restart need not download it again.
    conn.execute(
        "CREATE TABLE IF NOT EXISTS weather_archive "
        "(cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL)"
    )


MIGRATIONS: list[tuple[str, Callable[[sqlite3.Connection], None]]] = [
    ("002_todo_log_occurrences", _m002_todo_log_occurrences),
    ("003_users_demo_isolation", _m003_users_demo_isolation),
    ("004_officer_claims_scope", _m004_officer_claims_scope),
    ("005_officer_invites", _m005_officer_invites),
    ("006_damage_report_fields", _m006_damage_report_fields),
    ("007_sms_dispatch", _m007_sms_dispatch),
    ("008_plots", _m008_plots),
    ("009_todo_log_plot", _m009_todo_log_plot),
    ("010_users_name", _m010_users_name),
    ("011_damage_report_location_photo", _m011_damage_report_location_photo),
    ("012_issued_tasks", _m012_issued_tasks),
    ("013_users_sms_eligibility", _m013_users_sms_eligibility),
    ("014_canonical_phones", _m014_canonical_phones),
    ("015_demo_simulations", _m015_demo_simulations),
    ("016_damage_report_triage", _m016_damage_report_triage),
    ("017_sms_replies", _m017_sms_replies),
    ("018_daily_tasks_and_alert_state", _m018_daily_tasks_and_alert_state),
]


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

def init_schema(conn: sqlite3.Connection) -> None:
    """Create base tables if needed, then apply pending migrations atomically."""
    previous_isolation = conn.isolation_level
    conn.isolation_level = None  # explicit transaction control
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            for ddl in _BASE_TABLES:
                conn.execute(ddl)
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise

        for name, func in MIGRATIONS:
            conn.execute("BEGIN IMMEDIATE")
            try:
                already = conn.execute(
                    "SELECT 1 FROM schema_migrations WHERE name = ?", (name,)
                ).fetchone()
                if already:
                    conn.execute("COMMIT")
                    continue
                func(conn)
                violations = conn.execute("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise MigrationError(
                        f"Migration {name} left {len(violations)} foreign key violation(s)"
                    )
                conn.execute("INSERT INTO schema_migrations (name) VALUES (?)", (name,))
                conn.execute("COMMIT")
                logger.info("DB migration %s applied", name)
            except Exception as exc:
                conn.execute("ROLLBACK")
                logger.error("DB migration %s failed and was rolled back: %s", name, exc)
                if isinstance(exc, MigrationError):
                    raise
                raise MigrationError(f"Migration {name} failed: {exc}") from exc
    finally:
        conn.isolation_level = previous_isolation
