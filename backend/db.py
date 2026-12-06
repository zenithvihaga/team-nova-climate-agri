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


MIGRATIONS: list[tuple[str, Callable[[sqlite3.Connection], None]]] = [
    ("002_todo_log_occurrences", _m002_todo_log_occurrences),
    ("003_users_demo_isolation", _m003_users_demo_isolation),
    ("004_officer_claims_scope", _m004_officer_claims_scope),
    ("005_officer_invites", _m005_officer_invites),
    ("006_damage_report_fields", _m006_damage_report_fields),
    ("007_sms_dispatch", _m007_sms_dispatch),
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
