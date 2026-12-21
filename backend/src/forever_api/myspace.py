"""My space: goals, and the status the other partner may see (#7, #15).

Rules: docs/superpowers/specs/2026-12-09-partner-status-design.md.
- Every function here acts on the caller's own goals, plus the couple's shared
  goals, except the two below. No function changes another member's goal.
- `partner_goals` returns the other partner's Visible goals, read-only, and
  `goals_status` numbers over all their own goals, Private ones included
  (ADR 0006).
"""

import json
from datetime import date
from typing import Any, Literal, NamedTuple

import asyncpg

from forever_api import challenge, grooming, habits
from forever_api.access import OWN_OR_SHARED, PARTNER_VISIBLE
from forever_api.ids import new_id
from forever_api.membership import Caller

Period = Literal["date", "week", "month"]
Visibility = Literal["visible", "private"]

# Columns a caller may set, wire name -> column.
GOAL_FIELDS = {
    "title": "title",
    "period": "period",
    "startDate": "start_date",
    "targetDate": "target_date",
    "current": "current",
    "target": "target",
    "unit": "unit",
    "shared": "shared",
    "visibility": "visibility",
    "milestones": "milestones",
}

_MINE = OWN_OR_SHARED


def _date(value: date | None) -> str | None:
    return value.isoformat() if value is not None else None


def _goal_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"],
        "owner": None if row["shared"] else row["owner_id"],
        "shared": row["shared"],
        "visibility": row["visibility"],
        "title": row["title"],
        "period": row["period"],
        "startDate": _date(row["start_date"]),
        "targetDate": _date(row["target_date"]),
        "current": row["current"],
        "target": row["target"],
        "unit": row["unit"],
        "milestones": json.loads(row["milestones"]),
    }


def _column_value(field: str, value: Any) -> Any:
    if field == "milestones":
        return json.dumps(value)
    return value


async def list_goals(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT * FROM goals WHERE {_MINE} ORDER BY created_at, id", caller.workspace_id, caller.member_id
    )
    return [_goal_json(r) for r in rows]


async def partner_goals(conn: asyncpg.Connection, workspace_id: str, partner_id: str) -> list[dict[str, Any]]:
    """The other partner's own Visible goals (not shared ones), to read only."""
    rows = await conn.fetch(
        f"SELECT * FROM goals WHERE {PARTNER_VISIBLE} AND NOT shared ORDER BY created_at, id", workspace_id, partner_id
    )
    return [_goal_json(r) for r in rows]


async def create_goal(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    columns = ["id", "workspace_id", "owner_id"] + [GOAL_FIELDS[f] for f in fields]
    values = [new_id(), caller.workspace_id, caller.member_id] + [_column_value(f, v) for f, v in fields.items()]
    placeholders = ", ".join(f"${i}" for i in range(1, len(values) + 1))
    row = await conn.fetchrow(
        f"INSERT INTO goals ({', '.join(columns)}) VALUES ({placeholders}) RETURNING *", *values
    )
    if row is None:
        raise LookupError("insert returned no row")
    return _goal_json(row)


async def update_goal(
    conn: asyncpg.Connection, caller: Caller, goal_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    """None if the caller has no such goal (the partner's own goals included).

    Unsharing a couple goal makes it the caller's own: it leaves the other
    partner's list, and never lands in their My space."""
    sets = [f"{GOAL_FIELDS[f]} = ${i}" for i, f in enumerate(fields, start=4)]
    if fields.get("shared") is False:
        sets.append("owner_id = $2")
    row = await conn.fetchrow(
        f"UPDATE goals SET {', '.join(sets + ['updated_at = now()'])}"
        f" WHERE id = $3 AND {_MINE} RETURNING *",
        caller.workspace_id, caller.member_id, goal_id, *[_column_value(f, v) for f, v in fields.items()],
    )
    return _goal_json(row) if row is not None else None


async def delete_goal(conn: asyncpg.Connection, caller: Caller, goal_id: str) -> bool:
    deleted = await conn.fetchval(
        f"DELETE FROM goals WHERE id = $3 AND {_MINE} RETURNING id",
        caller.workspace_id, caller.member_id, goal_id,
    )
    return deleted is not None


# ── Status for the other partner ─────────────────────────────────────────────

class Progress(NamedTuple):
    done: bool
    share: float  # 0..1


def _goal_progress(current: float, target: float | None, milestones: list[dict[str, Any]]) -> Progress:
    """One goal, by the design's rules: a set target decides; without one,
    milestones do; with neither, nothing is done yet."""
    if target is not None:
        done = current >= target
        return Progress(done, min(current / target, 1.0) if target > 0 else float(done))
    if milestones:
        finished = sum(1 for m in milestones if m.get("done"))
        return Progress(finished == len(milestones), finished / len(milestones))
    return Progress(False, 0.0)


async def goals_status(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> dict[str, Any] | None:
    """Numbers only, over all the member's own goals, Visible and Private;
    None if there are none. Reads no text columns, so none can leak."""
    rows = await conn.fetch(
        "SELECT current, target, milestones FROM goals"
        " WHERE workspace_id = $1 AND owner_id = $2 AND NOT shared",
        workspace_id, member_id,
    )
    if not rows:
        return None
    measured = [_goal_progress(r["current"], r["target"], json.loads(r["milestones"])) for r in rows]
    return {
        "done": sum(1 for p in measured if p.done),
        "total": len(measured),
        "progress": round(sum(p.share for p in measured) / len(measured), 2),
    }


async def partner_status(conn: asyncpg.Connection, workspace_id: str, partner_id: str, viewer_id: str) -> dict[str, Any]:
    """PartnerStatus for the other partner: numbers only, never a title, note,
    log or photo. The viewer's own challenge is read only for the joint streak."""
    return {
        "memberId": partner_id,
        "challenge": await challenge.status(conn, workspace_id, partner_id, viewer_id),
        "goals": await goals_status(conn, workspace_id, partner_id),
        "habits": await habits.status(conn, workspace_id, partner_id),
        "grooming": await grooming.status(conn, workspace_id, partner_id),
    }


async def forget_member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> None:
    """A member is being removed: their own My space goes with them; shared
    couple goals stay. Call inside the removal's transaction."""
    await conn.execute(
        "DELETE FROM goals WHERE workspace_id = $1 AND owner_id = $2 AND NOT shared", workspace_id, member_id
    )
    # The rest of My space (challenge, with its rules, days and weekly photos;
    # grooming; habits; journal) goes with them too. Partners can't be removed
    # today and nobody else has a My space, so this only keeps the rule whole.
    # If partners ever become removable, their weekly photos' bytes must also
    # be deleted from storage after the removal commits.
    for table in ("challenges", "grooming_items", "habits", "journal_entries"):
        await conn.execute(f"DELETE FROM {table} WHERE workspace_id = $1 AND owner_id = $2", workspace_id, member_id)
