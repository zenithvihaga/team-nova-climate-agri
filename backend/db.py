import sqlite3
from pathlib import Path
from .config import settings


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
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            ds_id        TEXT    NOT NULL,
            officer_id   INTEGER NOT NULL REFERENCES users(id),
            message      TEXT    NOT NULL,
            recipient_count INTEGER NOT NULL DEFAULT 0,
            sent_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS damage_reports (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            ds_id       TEXT    NOT NULL,
            description TEXT    NOT NULL,
            reported_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );

        CREATE TABLE IF NOT EXISTS todo_log (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            ds_id       TEXT    NOT NULL,
            action      TEXT    NOT NULL,
            acres       REAL    NOT NULL DEFAULT 0.0,
            completed_at TEXT   NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );
    """)
    conn.commit()
