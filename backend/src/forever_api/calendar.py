"""Wedding functions, their run-sheets, appointments and the calendar (#9).

Every function takes the caller and reaches only what access.py lets them
see. Something they can't see is None here, and 404 on the wire, before any
question of whether they may change it.
"""

from datetime import date, timedelta
from typing import Any

import asyncpg

from forever_api import activity
from forever_api.access import (
    Role,
    events_visible,
    function_in_scope,
    functions_labelled,
    functions_visible,
    households_visible,
    may_change_events,
    may_add_or_delete_functions,
    may_edit_function,
    may_edit_run_sheets,
    run_sheet_items_visible,
    tasks_visible,
)
from forever_api.ids import new_id
from forever_api.membership import Caller, require_functions, require_members
from forever_api.problems import Problem, forbidden
from forever_api.rows import insert_row, update_row
from forever_api.tasks import list_tasks, today

# Columns a caller may set, wire name -> column.
FUNCTION_FIELDS = {
    "name": "name",
    "subtitle": "subtitle",
    "date": "date",
    "time": "time",
    "timeNote": "time_note",
    "venue": "venue",
    "notes": "notes",
    "color": "color",
    "dressCode": "dress_code",
    "swatches": "swatches",
    "guestEvent": "guest_event",
}


def _function_select(role: Role) -> str:
    """Functions with readiness counted over the tasks the caller may see,
    heads invited and confirmed over the guests they may see, and whether the
    caller sees the whole function (`in_scope`) or only its label."""
    return f"""
SELECT f.*, r.done, r.total, coalesce(v.invited, 0) AS invited, coalesce(v.confirmed, 0) AS confirmed,
       ({function_in_scope(role)}) AS in_scope
  FROM functions f
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
      FROM tasks t WHERE t.function_id = f.id AND {tasks_visible(role)}
  ) r ON true
  LEFT JOIN LATERAL (
    SELECT sum(g.headcount) AS invited, sum(g.headcount) FILTER (WHERE x.value = 'yes') AS confirmed
      FROM rsvps x JOIN guests g ON g.id = x.guest_id JOIN households h ON h.id = g.household_id
     WHERE x.function_id = f.id AND {households_visible(role)}
  ) v ON true
"""


# Of a function the caller only lists (a coordinator's other guest functions),
# these and nothing more.
_LABEL_FIELDS = ("id", "name", "date", "time", "guestEvent", "invited", "confirmed", "status")


def _blank(value: Any) -> Any:
    return [] if isinstance(value, list) else 0 if isinstance(value, int) and not isinstance(value, bool) else None


def _function_json(row: asyncpg.Record) -> dict[str, Any]:
    full = _full_function_json(row)
    if row["in_scope"]:
        return full
    return {k: v if k in _LABEL_FIELDS else _blank(v) for k, v in full.items()}


def _full_function_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "subtitle": row["subtitle"],
        "date": row["date"].isoformat() if row["date"] is not None else None,
        "time": row["time"],
        "timeNote": row["time_note"],
        "venue": row["venue"],
        "notes": row["notes"],
        "color": row["color"],
        "dressCode": row["dress_code"],
        "swatches": list(row["swatches"]),
        "guestEvent": row["guest_event"],
        "invited": row["invited"],
        "confirmed": row["confirmed"],
        "readiness": (100 * row["done"]) // row["total"] if row["total"] else 0,
        "status": "done" if row["date"] is not None and row["date"] < today() else "upcoming",
    }


async def _visible_function(conn: asyncpg.Connection, caller: Caller, function_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"{_function_select(caller.role)} WHERE {functions_visible(caller.role)} AND f.id = $3",
        caller.workspace_id, caller.member_id, function_id,
    )


async def list_functions(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"{_function_select(caller.role)} WHERE {functions_labelled(caller.role)} ORDER BY f.date NULLS LAST, f.time NULLS LAST, f.id",
        caller.workspace_id, caller.member_id,
    )
    return [_function_json(r) for r in rows]


async def get_function(conn: asyncpg.Connection, caller: Caller, function_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(
        f"{_function_select(caller.role)} WHERE {functions_labelled(caller.role)} AND f.id = $3",
        caller.workspace_id, caller.member_id, function_id,
    )
    return _function_json(row) if row is not None else None


async def create_function(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_add_or_delete_functions(caller.role):
        raise forbidden()
    row = await insert_row(conn, "functions", FUNCTION_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
    made = await get_function(conn, caller, row["id"])
    assert made is not None
    return made


async def update_function(
    conn: asyncpg.Connection, caller: Caller, function_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    """None if the caller can't see the function."""
    async with conn.transaction():
        if await _visible_function(conn, caller, function_id) is None:
            return None
        if not may_edit_function(caller.role):
            raise forbidden()
        if fields:
            await update_row(conn, "functions", FUNCTION_FIELDS, function_id, fields)
    return await get_function(conn, caller, function_id)


async def delete_function(conn: asyncpg.Connection, caller: Caller, function_id: str) -> bool:
    """Its run-sheet goes with it (cascade); tasks and appointments lose the
    link (set null); coordinators' scopes drop it."""
    async with conn.transaction():
        if await _visible_function(conn, caller, function_id) is None:
            return False
        if not may_add_or_delete_functions(caller.role):
            raise forbidden()
        for table in ("members", "invites"):
            await conn.execute(
                f"UPDATE {table} SET scope_function_ids = array_remove(scope_function_ids, $2)"
                " WHERE workspace_id = $1 AND $2 = ANY(scope_function_ids)",
                caller.workspace_id, function_id,
            )
        await conn.execute("DELETE FROM functions WHERE id = $1", function_id)
    return True


# ── Run-sheets ───────────────────────────────────────────────────────────────

ITEM_FIELDS = {
    "time": "time",
    "segment": "segment",
    "note": "note",
    "ownerMemberId": "owner_member_id",
    "ownerLabel": "owner_label",
    "status": "status",
    "position": "position",
}

_ITEMS = "SELECT i.* FROM run_sheet_items i JOIN functions f ON f.id = i.function_id"
_ITEM_ORDER = "ORDER BY i.time NULLS LAST, i.position, i.created_at, i.id"


def _item_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"],
        "functionId": row["function_id"],
        "time": row["time"],
        "segment": row["segment"],
        "note": row["note"],
        "ownerMemberId": row["owner_member_id"],
        "ownerLabel": row["owner_label"],
        "status": row["status"],
        "position": row["position"],
    }


async def _require_owner(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> None:
    if fields.get("ownerMemberId") is not None:
        await require_members(conn, caller.workspace_id, [fields["ownerMemberId"]], "ownerMemberId")


async def list_run_sheet(conn: asyncpg.Connection, caller: Caller, function_id: str) -> list[dict[str, Any]] | None:
    """None if the caller can't see the function."""
    if await _visible_function(conn, caller, function_id) is None:
        return None
    rows = await conn.fetch(
        f"{_ITEMS} WHERE {run_sheet_items_visible(caller.role)} AND f.id = $3 {_ITEM_ORDER}",
        caller.workspace_id, caller.member_id, function_id,
    )
    return [_item_json(r) for r in rows]


async def add_run_sheet_item(
    conn: asyncpg.Connection, caller: Caller, function_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _visible_function(conn, caller, function_id) is None:
            return None
        if not may_edit_run_sheets(caller.role):
            raise forbidden()
        await _require_owner(conn, caller, fields)
        row = await insert_row(conn, "run_sheet_items", ITEM_FIELDS, {"id": new_id(), "function_id": function_id}, fields)
    return _item_json(row)


async def _visible_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"{_ITEMS} WHERE {run_sheet_items_visible(caller.role)} AND i.id = $3",
        caller.workspace_id, caller.member_id, item_id,
    )


async def update_run_sheet_item(
    conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    async with conn.transaction():
        found = await _visible_item(conn, caller, item_id)
        if found is None:
            return None
        if not may_edit_run_sheets(caller.role):
            raise forbidden()
        await _require_owner(conn, caller, fields)
        if not fields:
            return _item_json(found)
        row = await update_row(conn, "run_sheet_items", ITEM_FIELDS, item_id, fields)
    return _item_json(row)


async def delete_run_sheet_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> bool:
    async with conn.transaction():
        if await _visible_item(conn, caller, item_id) is None:
            return False
        if not may_edit_run_sheets(caller.role):
            raise forbidden()
        await conn.execute("DELETE FROM run_sheet_items WHERE id = $1", item_id)
    return True


# ── Appointments ─────────────────────────────────────────────────────────────

EVENT_FIELDS = {
    "title": "title",
    "date": "date",
    "time": "time",
    "timeNote": "time_note",
    "place": "place",
    "who": "who",
    "functionId": "function_id",
}


def _event_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "date": row["date"].isoformat(),
        "time": row["time"],
        "timeNote": row["time_note"],
        "place": row["place"],
        "who": list(row["who"]),
        "functionId": row["function_id"],
    }


async def _validated_event(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    """The fields with `who` de-duplicated; 400 if its function or members aren't this workspace's."""
    if fields.get("functionId") is not None:
        await require_functions(conn, caller.workspace_id, [fields["functionId"]])
    if "who" in fields:
        fields = {**fields, "who": list(dict.fromkeys(fields["who"]))}
        await require_members(conn, caller.workspace_id, fields["who"], "who")
    return fields


async def _visible_event(conn: asyncpg.Connection, caller: Caller, event_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"SELECT e.* FROM calendar_events e WHERE {events_visible(caller.role)} AND e.id = $3",
        caller.workspace_id, caller.member_id, event_id,
    )


async def create_event(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_change_events(caller.role):
        raise forbidden()
    async with conn.transaction():
        fields = await _validated_event(conn, caller, fields)
        row = await insert_row(conn, "calendar_events", EVENT_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
        await activity.record(conn, caller, "created", "event", row["id"], row["title"])
    return _event_json(row)


async def update_event(
    conn: asyncpg.Connection, caller: Caller, event_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    async with conn.transaction():
        found = await _visible_event(conn, caller, event_id)
        if found is None:
            return None
        if not may_change_events(caller.role):
            raise forbidden()
        if not fields:
            return _event_json(found)
        fields = await _validated_event(conn, caller, fields)
        row = await update_row(conn, "calendar_events", EVENT_FIELDS, event_id, fields)
    return _event_json(row)


async def delete_event(conn: asyncpg.Connection, caller: Caller, event_id: str) -> bool:
    async with conn.transaction():
        if await _visible_event(conn, caller, event_id) is None:
            return False
        if not may_change_events(caller.role):
            raise forbidden()
        await conn.execute("DELETE FROM calendar_events WHERE id = $1", event_id)
    return True


# ── The calendar ─────────────────────────────────────────────────────────────

MAX_CALENDAR_DAYS = 366


async def get_calendar(conn: asyncpg.Connection, caller: Caller, start: date, end: date) -> list[dict[str, Any]]:
    """Functions, appointments and dated tasks the caller may see, from
    `start` to `end` inclusive, by date then time (untimed last)."""
    if end < start or end - start > timedelta(days=MAX_CALENDAR_DAYS):
        raise Problem(400, "/problems/validation", f"to must be on or after from, at most {MAX_CALENDAR_DAYS} days later")
    return await calendar_entries(conn, caller, start, end)


async def calendar_entries(conn: asyncpg.Connection, caller: Caller, start: date, end: date) -> list[dict[str, Any]]:
    """get_calendar without its range limit, for the calendar feed (#22),
    whose window follows the wedding date."""
    args = (caller.workspace_id, caller.member_id, start, end)
    entries: list[dict[str, Any]] = []
    for f in await conn.fetch(
        f"SELECT f.* FROM functions f WHERE {functions_visible(caller.role)} AND f.date BETWEEN $3 AND $4", *args
    ):
        entries.append({
            "kind": "function", "id": f["id"], "title": f["name"], "date": f["date"].isoformat(),
            "time": f["time"], "timeNote": f["time_note"], "place": f["venue"], "who": [], "functionId": f["id"],
        })
    for e in await conn.fetch(
        f"SELECT e.* FROM calendar_events e WHERE {events_visible(caller.role)} AND e.date BETWEEN $3 AND $4", *args
    ):
        entries.append({"kind": "event", **_event_json(e)})
    for t in await list_tasks(conn, caller, due_between=(start, end)):
        entries.append({
            "kind": "task", "id": t["id"], "title": t["title"], "date": t["due"], "time": None,
            "timeNote": None, "place": None, "who": t["owners"], "functionId": t["functionId"],
        })
    kinds = {"event": 0, "function": 1, "task": 2}
    entries.sort(key=lambda x: (x["date"], x["time"] is None, x["time"] or "", kinds[x["kind"]], x["title"], x["id"]))
    return entries


async def forget_member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> None:
    """A removed member leaves every appointment's `who`. (Run-sheet owners
    clear by foreign key.)"""
    await conn.execute(
        "UPDATE calendar_events SET who = array_remove(who, $2) WHERE workspace_id = $1 AND $2 = ANY(who)",
        workspace_id, member_id,
    )
