"""Habits (#15): the owner's alone, ticked per day. A habit's cadence decides
what counts: a daily habit is kept on a day with a tick, a weekly one in a
(Monday-first) week with one, a monthly one in a month with one. The streak
is the run of kept periods up to the last one, plus the current period once
it's kept. Every habit counts, as numbers, in the other partner's status;
they read the Visible ones in full (ADR 0006).
"""

from datetime import date, timedelta
from typing import Any, Literal

import asyncpg

from forever_api.access import OWN, PARTNER_VISIBLE
from forever_api.db import ist_today as _today
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, not_found
from forever_api.rows import insert_row, update_row

Cadence = Literal["daily", "weekly", "monthly"]
HABIT_FIELDS = {"title": "title", "cadence": "cadence", "startDate": "start_date", "visibility": "visibility"}


def period(cadence: str, d: date) -> date:
    """The first day of the period `d` falls in."""
    if cadence == "weekly":
        return d - timedelta(days=d.weekday())
    if cadence == "monthly":
        return d.replace(day=1)
    return d


def _previous(cadence: str, p: date) -> date:
    return period(cadence, p - timedelta(days=1))


def streak(cadence: str, done: set[date], today: date) -> int:
    kept = {period(cadence, d) for d in done}
    p = period(cadence, today)
    if p not in kept:
        p = _previous(cadence, p)
    count = 0
    while p in kept:
        count += 1
        p = _previous(cadence, p)
    return count


async def _shape(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    logs: dict[str, set[date]] = {r["id"]: set() for r in rows}
    for log in await conn.fetch("SELECT * FROM habit_logs WHERE habit_id = ANY($1::text[])", list(logs)):
        logs[log["habit_id"]].add(log["date"])
    today = await _today(conn)
    return [{
        "id": r["id"], "owner": r["owner_id"], "title": r["title"], "cadence": r["cadence"],
        "startDate": r["start_date"].isoformat(), "visibility": r["visibility"],
        "streak": streak(r["cadence"], logs[r["id"]], today),
        "history": [{"date": d.isoformat(), "done": True} for d in sorted(logs[r["id"]])],
    } for r in rows]


async def list_habits(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"SELECT * FROM habits WHERE {OWN} ORDER BY created_at, id", caller.workspace_id, caller.member_id)
    return await _shape(conn, list(rows))


async def partner_habits(conn: asyncpg.Connection, workspace_id: str, partner_id: str) -> list[dict[str, Any]]:
    """The other partner's Visible habits with history, to read only."""
    rows = await conn.fetch(f"SELECT * FROM habits WHERE {PARTNER_VISIBLE} ORDER BY created_at, id", workspace_id, partner_id)
    return await _shape(conn, list(rows))


async def _habit(conn: asyncpg.Connection, caller: Caller, habit_id: str, lock: bool = False) -> asyncpg.Record | None:
    return await conn.fetchrow(f"SELECT * FROM habits WHERE {OWN} AND id = $3" + (" FOR UPDATE" if lock else ""),
                               caller.workspace_id, caller.member_id, habit_id)


async def create_habit(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    fields = {"startDate": await _today(conn), **fields}
    row = await insert_row(conn, "habits", HABIT_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id, "owner_id": caller.member_id}, fields)
    return (await _shape(conn, [row]))[0]


async def update_habit(conn: asyncpg.Connection, caller: Caller, habit_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        row = await _habit(conn, caller, habit_id, lock=True)
        if row is None:
            return None
        if fields:
            row = await update_row(conn, "habits", HABIT_FIELDS, habit_id, fields)
    return (await _shape(conn, [row]))[0]


async def delete_habit(conn: asyncpg.Connection, caller: Caller, habit_id: str) -> bool:
    gone = await conn.fetchval(f"DELETE FROM habits WHERE {OWN} AND id = $3 RETURNING id", caller.workspace_id, caller.member_id, habit_id)
    return gone is not None


async def log_habit(conn: asyncpg.Connection, caller: Caller, habit_id: str, d: date, done: bool) -> dict[str, Any]:
    async with conn.transaction():
        row = await _habit(conn, caller, habit_id, lock=True)
        if row is None:
            raise not_found()
        if d > await _today(conn) or d < row["start_date"]:
            raise Problem(400, "/problems/validation", "Tick only days from the habit's start up to today")
        if done:
            await conn.execute("INSERT INTO habit_logs (habit_id, date) VALUES ($1, $2) ON CONFLICT DO NOTHING", habit_id, d)
        else:
            await conn.execute("DELETE FROM habit_logs WHERE habit_id = $1 AND date = $2", habit_id, d)
    return (await _shape(conn, [row]))[0]


async def status(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> dict[str, int] | None:
    """Habits (Visible and Private) kept in their current period / total; null when there are none."""
    rows = await conn.fetch(f"SELECT * FROM habits WHERE {OWN}", workspace_id, member_id)
    if not rows:
        return None
    today = await _today(conn)
    earliest = min(period(r["cadence"], today) for r in rows)
    ticked: dict[str, set[date]] = {}
    for log in await conn.fetch("SELECT * FROM habit_logs WHERE habit_id = ANY($1::text[]) AND date BETWEEN $2 AND $3",
                                [r["id"] for r in rows], earliest, today):
        ticked.setdefault(log["habit_id"], set()).add(log["date"])
    kept = sum(1 for r in rows if any(d >= period(r["cadence"], today) for d in ticked.get(r["id"], ())))
    return {"doneToday": kept, "total": len(rows)}
