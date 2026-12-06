import logging
import sqlite3
from pathlib import Path

from .config import settings

logger = logging.getLogger(__name__)


def get_connection() -> sqlite3.Connection:
    Path(settings.db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(settings.db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            phone       TEXT    NOT NULL UNIQUE,
            role        TEXT    NOT NULL CHECK(role IN ('farmer', 'officer')),
            ds_id       TEXT    NOT NULL,
            pw_hash     TEXT    NOT NULL,
            created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS officer_claims (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            ds_id       TEXT    NOT NULL UNIQUE,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            claimed_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS sms_log (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            ds_id            TEXT    NOT NULL,
            officer_id       INTEGER NOT NULL REFERENCES users(id),
            message          TEXT    NOT NULL,
            recipient_count  INTEGER NOT NULL DEFAULT 0,
            sent_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS damage_reports (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            ds_id       TEXT    NOT NULL,
            description TEXT    NOT NULL,
            reported_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS todo_log (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id      INTEGER NOT NULL REFERENCES users(id),
            ds_id        TEXT    NOT NULL,
            action       TEXT    NOT NULL,
            acres        REAL    NOT NULL DEFAULT 0.0 CHECK(acres >= 0.0),
            completed_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            UNIQUE(user_id, action)
        );

        CREATE TABLE IF NOT EXISTS schema_migrations (
            name       TEXT NOT NULL PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );
    """)
    conn.commit()
    _apply_migrations(conn)


def _apply_migrations(conn: sqlite3.Connection) -> None:
    applied = {row[0] for row in conn.execute("SELECT name FROM schema_migrations")}

    if "001_todo_log_constraints" not in applied:
        # Count rows that would violate the new CHECK constraint
        invalid_count: int = conn.execute(
            "SELECT COUNT(*) FROM todo_log WHERE acres < 0.0"
        ).fetchone()[0]
        if invalid_count > 0:
            logger.warning(
                "DB migration 001: found %d todo_log row(s) with acres < 0 — clamping to 0.0",
                invalid_count,
            )
            conn.execute("UPDATE todo_log SET acres = 0.0 WHERE acres < 0.0")
            conn.commit()

        conn.executescript("""
            CREATE TABLE todo_log_new (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id      INTEGER NOT NULL REFERENCES users(id),
                ds_id        TEXT    NOT NULL,
                action       TEXT    NOT NULL,
                acres        REAL    NOT NULL DEFAULT 0.0 CHECK(acres >= 0.0),
                completed_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
                UNIQUE(user_id, action)
            );
            INSERT INTO todo_log_new SELECT * FROM todo_log;
            DROP TABLE todo_log;
            ALTER TABLE todo_log_new RENAME TO todo_log;
        """)
        conn.execute(
            "INSERT INTO schema_migrations (name) VALUES ('001_todo_log_constraints')"
        )
        conn.commit()
        logger.info("DB migration 001_todo_log_constraints applied")
