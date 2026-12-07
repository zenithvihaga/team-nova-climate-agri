"""Server-issued task identity and authoritative completion (QA-007 P0-A).

The defect this module closes
-----------------------------
``POST /api/todo-complete`` used to take the action name and the acreage from the
request body and only check that the referenced plot belonged to the caller. An
independent probe therefore completed two invented actions at 999 acres each on a
one-acre plot and was credited 1,998 acres / 92,307.6 kg CO2e.

The rule now
------------
Impact credit exists only for a task the backend itself issued:

* ``issue`` is called from the deterministic rule set (``todo_rules.py``) while
  serving ``GET /api/todos/{plot_id}``. The client cannot create a task.
* ``complete`` derives the action from the issued row and the acreage from the
  ``plots`` record, inside the same transaction. Nothing creditable comes from
  the request body.
* Completion is a conditional ``UPDATE ... WHERE status = 'open'``, so two
  concurrent submissions produce exactly one credited row; the loser is reported
  as already completed.
* ``UNIQUE(issued_task_id)`` on ``todo_log`` is the database-level backstop: a
  second credit for one issued task cannot be written by any code path.

Deliberate limitation: there is no approved repeat window, so each
(farmer, plot, action) is issuable once and the credit a plot can ever earn is
bounded by (approved actions x plot acreage). Recurring eligibility is
coordination item QA007-C01.
"""

from __future__ import annotations

import sqlite3

from . import todo_rules

#: Reported when a completion is refused because no repeat policy is approved.
REPEAT_POLICY_STATUS = "repeat_policy_pending_approval"


class TaskNotFound(Exception):
    """No such task for this farmer. Reported as 404 so ids cannot be probed."""


class TaskNotIssuable(Exception):
    """The action is not in the approved rule set, so no task may be issued."""


def issue(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    plot_id: int,
    ds_id: str,
    action: str,
) -> sqlite3.Row:
    """Return the issued task row for one approved action, creating it if needed.

    Idempotent: calling ``GET /api/todos/{plot_id}`` repeatedly re-reads the same
    row instead of minting a new creditable task each time.
    """
    if action not in todo_rules.APPROVED_ACTIONS:
        raise TaskNotIssuable(action)
    conn.execute(
        "INSERT OR IGNORE INTO issued_tasks "
        "(user_id, plot_id, ds_id, action, ruleset_version) VALUES (?, ?, ?, ?, ?)",
        (user_id, plot_id, ds_id, action, todo_rules.RULESET_VERSION),
    )
    row = conn.execute(
        "SELECT * FROM issued_tasks WHERE user_id = ? AND plot_id = ? AND action = ?",
        (user_id, plot_id, action),
    ).fetchone()
    if row is None:  # pragma: no cover - the INSERT above guarantees a row
        raise TaskNotFound(plot_id)
    return row


def load(conn: sqlite3.Connection, *, user_id: int, task_id: int) -> sqlite3.Row:
    """Return an issued task together with its plot's authoritative acreage.

    Ownership is part of the WHERE clause, so another farmer's task id is
    indistinguishable from a non-existent one.
    """
    row = conn.execute(
        "SELECT t.*, p.acres AS plot_acres, p.name AS plot_name, p.crop_id AS plot_crop_id "
        "FROM issued_tasks t JOIN plots p ON p.id = t.plot_id "
        "WHERE t.id = ? AND t.user_id = ?",
        (task_id, user_id),
    ).fetchone()
    if row is None:
        raise TaskNotFound(task_id)
    return row


def complete(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    task_id: int,
    idempotency_key: str | None = None,
) -> tuple[sqlite3.Row, bool]:
    """Credit one issued task exactly once. Returns (todo_log row, newly_credited).

    The caller must hold no open transaction: this function opens its own, so the
    status change and the credited row are committed together or not at all.
    """
    task = load(conn, user_id=user_id, task_id=task_id)
    if task["action"] not in todo_rules.APPROVED_ACTIONS:
        # Defensive: an action retired from the rule set stops being creditable
        # rather than silently keeping its old benefit.
        raise TaskNotIssuable(task["action"])

    newly_credited = False
    with conn:
        changed = conn.execute(
            "UPDATE issued_tasks SET status = 'completed', "
            "completed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') "
            "WHERE id = ? AND user_id = ? AND status = 'open'",
            (task_id, user_id),
        ).rowcount
        if changed == 1:
            conn.execute(
                "INSERT INTO todo_log "
                "(user_id, ds_id, action, acres, idempotency_key, plot_id, issued_task_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    user_id,
                    task["ds_id"],
                    task["action"],
                    # Authoritative acreage: the plot record, never the request.
                    float(task["plot_acres"]),
                    idempotency_key,
                    task["plot_id"],
                    task_id,
                ),
            )
            newly_credited = True

    row = conn.execute(
        "SELECT * FROM todo_log WHERE issued_task_id = ?", (task_id,)
    ).fetchone()
    if row is None:  # pragma: no cover - completed status always has a credited row
        raise TaskNotFound(task_id)
    return row, newly_credited
