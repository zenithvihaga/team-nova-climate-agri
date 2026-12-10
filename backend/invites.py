"""Cryptographically random, single-use, expiring, DS-bound officer invitations.

PROPOSAL pending team approval (changes the locked officer-claim code format).
Consumption through POST /api/auth/officer-claim is only enabled when
OFFICER_INVITES_ENABLED=1. Only the SHA-256 hash of a code is stored; the
plaintext is shown once to the administrator who issues it.
"""

import hashlib
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

from .constants import VALID_DS_IDS

INVITE_PREFIX = "NOVA-INV-"
INVITE_RE = re.compile(r"^NOVA-INV-[A-Za-z0-9_-]{32,64}$")
DEFAULT_TTL_HOURS = 48
MAX_TTL_HOURS = 24 * 14


def _now() -> datetime:
    return datetime.now(tz=timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def hash_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def looks_like_invite(code: str) -> bool:
    return bool(INVITE_RE.match(code))


def issue_invite(conn: sqlite3.Connection, ds_id: str, ttl_hours: int = DEFAULT_TTL_HOURS) -> dict:
    """Create an invitation and return its one-time plaintext code."""
    if ds_id not in VALID_DS_IDS:
        raise ValueError("ds_id is not in the pilot scope")
    if not 1 <= ttl_hours <= MAX_TTL_HOURS:
        raise ValueError(f"ttl_hours must be between 1 and {MAX_TTL_HOURS}")
    code = INVITE_PREFIX + secrets.token_urlsafe(32)
    now = _now()
    expires = now + timedelta(hours=ttl_hours)
    with conn:
        conn.execute(
            "INSERT INTO officer_invites (ds_id, code_hash, created_at, expires_at) "
            "VALUES (?, ?, ?, ?)",
            (ds_id, hash_code(code), _iso(now), _iso(expires)),
        )
    return {"code": code, "ds_id": ds_id, "expires_at": _iso(expires)}


def consume_invite(conn: sqlite3.Connection, code: str, user_id: int) -> str | None:
    """Atomically consume an unexpired, unused invite. Must run inside a transaction.

    Returns the DS bound to the invite, or None if the code is unknown, expired or
    already used. The conditional UPDATE makes double consumption impossible.
    """
    code_hash = hash_code(code)
    now = _iso(_now())
    cur = conn.execute(
        "UPDATE officer_invites SET consumed_at = ?, consumed_by = ? "
        "WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?",
        (now, user_id, code_hash, now),
    )
    if cur.rowcount != 1:
        return None
    row = conn.execute(
        "SELECT ds_id FROM officer_invites WHERE code_hash = ?", (code_hash,)
    ).fetchone()
    return row["ds_id"] if row else None


def peek_invite_ds(conn: sqlite3.Connection, code: str) -> str | None:
    """Return the DS of a currently valid invite without consuming it."""
    row = conn.execute(
        "SELECT ds_id FROM officer_invites "
        "WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?",
        (hash_code(code), _iso(_now())),
    ).fetchone()
    return row["ds_id"] if row else None
