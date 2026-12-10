"""QA-005B migration regressions: no clamping, no dedup, atomic rollback, recovery, idempotency."""

import sqlite3

import pytest

from backend.tests._helpers import reload_backend

# Schema exactly as shipped in 582dfd7 (before the retired migration 001).
LEGACY_582 = """
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('farmer','officer')), ds_id TEXT NOT NULL, pw_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE officer_claims (id INTEGER PRIMARY KEY AUTOINCREMENT, ds_id TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  claimed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE sms_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ds_id TEXT NOT NULL,
  officer_id INTEGER NOT NULL REFERENCES users(id), message TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE damage_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
  ds_id TEXT NOT NULL, description TEXT NOT NULL,
  reported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE todo_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
  ds_id TEXT NOT NULL, action TEXT NOT NULL, acres REAL NOT NULL DEFAULT 0.0,
  completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
INSERT INTO users (id, phone, role, ds_id, pw_hash) VALUES (1,'+94771000001','farmer','KAL-BUL','x');
INSERT INTO users (id, phone, role, ds_id, pw_hash) VALUES (2,'+94771000002','officer','KAL-BUL','x');
INSERT INTO officer_claims (id, ds_id, user_id) VALUES (7, 'KAL-BUL', 2);
INSERT INTO todo_log (id, user_id, ds_id, action, acres, completed_at) VALUES
  (10, 1, 'KAL-BUL', 'clear_drainage', 1.0, '2026-12-01T00:00:00Z'),
  (11, 1, 'KAL-BUL', 'clear_drainage', 1.5, '2026-12-02T00:00:00Z'),
  (15, 1, 'KAL-BUL', 'mulch', -2.0, '2026-12-03T00:00:00Z');
INSERT INTO damage_reports (id, user_id, ds_id, description) VALUES (3, 1, 'KAL-BUL', 'flooded');
INSERT INTO sms_log (id, ds_id, officer_id, message, recipient_count) VALUES (4, 'KAL-BUL', 2, 'hi', 1);
"""

TODO_ROWS = [
    (10, 1, "KAL-BUL", "clear_drainage", 1.0, "2026-12-01T00:00:00Z"),
    (11, 1, "KAL-BUL", "clear_drainage", 1.5, "2026-12-02T00:00:00Z"),
    (15, 1, "KAL-BUL", "mulch", -2.0, "2026-12-03T00:00:00Z"),
]


def _make_legacy(path, extra_sql=""):
    conn = sqlite3.connect(path)
    conn.executescript(LEGACY_582 + extra_sql)
    conn.commit()
    conn.close()


def _todo_rows(path):
    conn = sqlite3.connect(path)
    rows = conn.execute(
        "SELECT id, user_id, ds_id, action, acres, completed_at FROM todo_log ORDER BY id"
    ).fetchall()
    conn.close()
    return rows


def _init(monkeypatch, tmp_path):
    reload_backend(monkeypatch, tmp_path)
    from backend.db import get_connection, init_schema

    conn = get_connection()
    try:
        init_schema(conn)
    finally:
        conn.close()


def _tables(path):
    conn = sqlite3.connect(path)
    names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    conn.close()
    return names


def test_legacy_duplicates_and_negative_acreage_preserved(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db)
    _init(monkeypatch, tmp_path)
    assert _todo_rows(db) == TODO_ROWS  # ids, duplicates and -2.0 untouched
    conn = sqlite3.connect(db)
    assert conn.execute("SELECT ds_id, user_id, is_demo FROM officer_claims WHERE id = 7").fetchone() == ("KAL-BUL", 2, 1)
    assert conn.execute("SELECT description, status FROM damage_reports WHERE id = 3").fetchone() == ("flooded", "pending")
    assert conn.execute("SELECT message, status FROM sms_log WHERE id = 4").fetchone() == ("hi", "legacy")
    conn.close()


def test_db_after_retired_migration_001_is_upgraded(tmp_path, monkeypatch):
    """A 487ce7c database with UNIQUE(user_id, action) loses that constraint safely."""
    db = tmp_path / "test.db"
    conn = sqlite3.connect(db)
    conn.executescript(LEGACY_582.split("INSERT INTO todo_log")[0].replace(
        "completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));\nINSERT INTO users",
        "completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), UNIQUE(user_id, action));\nINSERT INTO users",
    ))
    conn.execute("CREATE TABLE schema_migrations (name TEXT NOT NULL PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT 'x')")
    conn.execute("INSERT INTO schema_migrations (name) VALUES ('001_todo_log_constraints')")
    conn.execute("INSERT INTO todo_log (id, user_id, ds_id, action, acres) VALUES (20, 1, 'KAL-BUL', 'mulch', 1.0)")
    conn.commit()
    with pytest.raises(sqlite3.IntegrityError):  # precondition: legacy UNIQUE is present
        conn.execute("INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (1, 'KAL-BUL', 'mulch', 3.0)")
    conn.close()
    _init(monkeypatch, tmp_path)
    conn = sqlite3.connect(db)
    conn.execute("INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (1, 'KAL-BUL', 'mulch', 2.0)")
    conn.commit()
    assert conn.execute("SELECT COUNT(*) FROM todo_log WHERE action = 'mulch'").fetchone()[0] == 2
    conn.close()


def test_leftover_empty_todo_log_new_is_recovered(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db, "CREATE TABLE todo_log_new (id INTEGER PRIMARY KEY, user_id INTEGER, ds_id TEXT, "
                     "action TEXT, acres REAL, completed_at TEXT, UNIQUE(user_id, action));")
    _init(monkeypatch, tmp_path)
    assert "todo_log_new" not in _tables(db)
    assert _todo_rows(db) == TODO_ROWS


def test_nonempty_leftover_aborts_without_changes(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db, "CREATE TABLE todo_log_new (id INTEGER PRIMARY KEY, user_id INTEGER, ds_id TEXT, "
                     "action TEXT, acres REAL, completed_at TEXT);"
                     "INSERT INTO todo_log_new VALUES (99, 1, 'KAL-BUL', 'x', 1.0, 't');")
    reload_backend(monkeypatch, tmp_path)
    from backend.db import MigrationError, get_connection, init_schema

    conn = get_connection()
    with pytest.raises(MigrationError):
        init_schema(conn)
    conn.close()
    assert _todo_rows(db) == TODO_ROWS
    assert {"todo_log", "todo_log_new"} <= _tables(db)
    check = sqlite3.connect(db)
    assert check.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0] == 0
    check.close()


def test_failed_migration_rolls_back_completely(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db)
    reload_backend(monkeypatch, tmp_path)
    import backend.db as dbmod

    original = dbmod._m004_officer_claims_scope

    def exploding(conn):
        original(conn)  # performs the full rebuild, then fails
        raise RuntimeError("simulated crash")

    monkeypatch.setattr(dbmod, "MIGRATIONS", [
        (n, exploding if n == "004_officer_claims_scope" else f) for n, f in dbmod.MIGRATIONS
    ])
    conn = dbmod.get_connection()
    with pytest.raises(dbmod.MigrationError):
        dbmod.init_schema(conn)
    conn.close()

    check = sqlite3.connect(db)
    applied = {r[0] for r in check.execute("SELECT name FROM schema_migrations")}
    assert applied == {"002_todo_log_occurrences", "003_users_demo_isolation"}
    cols = {r[1] for r in check.execute("PRAGMA table_info(officer_claims)")}
    assert "is_demo" not in cols  # 004 fully rolled back
    assert "officer_claims_m004" not in _tables(db)
    assert check.execute("SELECT id, ds_id, user_id FROM officer_claims").fetchall() == [(7, "KAL-BUL", 2)]
    check.close()

    # Retrying with the real migration succeeds.
    monkeypatch.undo()
    _init(monkeypatch, tmp_path)
    assert _todo_rows(db) == TODO_ROWS


def test_migrations_are_idempotent(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db)
    _init(monkeypatch, tmp_path)
    schema_before = sqlite3.connect(db).execute("SELECT sql FROM sqlite_master ORDER BY name").fetchall()
    _init(monkeypatch, tmp_path)
    _init(monkeypatch, tmp_path)
    schema_after = sqlite3.connect(db).execute("SELECT sql FROM sqlite_master ORDER BY name").fetchall()
    assert schema_before == schema_after
    assert _todo_rows(db) == TODO_ROWS


def test_new_negative_acres_blocked_and_ids_continue(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db)
    _init(monkeypatch, tmp_path)
    conn = sqlite3.connect(db)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (1, 'KAL-BUL', 'x', -1)")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE todo_log SET acres = -5 WHERE id = 10")
    new_id = conn.execute(
        "INSERT INTO todo_log (user_id, ds_id, action, acres) VALUES (1, 'KAL-BUL', 'x', 1)"
    ).lastrowid
    conn.commit()
    assert new_id > 15
    conn.close()


def test_fresh_database_has_full_schema(tmp_path, monkeypatch):
    _init(monkeypatch, tmp_path)
    db = tmp_path / "test.db"
    assert {"users", "officer_claims", "officer_invites", "sms_log", "damage_reports",
            "todo_log", "schema_migrations"} <= _tables(db)
    conn = sqlite3.connect(db)
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    conn.close()


def test_dashboard_excludes_but_reports_invalid_legacy_acres(tmp_path, monkeypatch):
    db = tmp_path / "test.db"
    _make_legacy(db)
    reload_backend(monkeypatch, tmp_path, DEMO_MODE="1")
    from fastapi.testclient import TestClient

    import backend.main as main_mod
    from backend.tests._helpers import bearer

    with TestClient(main_mod.app) as c:
        data = c.get("/api/officer/dashboard", headers=bearer(2, "officer", "KAL-BUL")).json()["data"]
    assert data["total_acres_protected"] == 2.5
    assert data["excluded_invalid_tasks"] == 1
    assert len(data["completed_tasks"]) == 3
