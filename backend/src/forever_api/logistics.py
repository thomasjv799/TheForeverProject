"""Guest logistics (#12): hotels, pickups, reception seating and check-in.

Rooms and pickups live on guests (guests.py sets them through GuestInput);
this module serves the views across guests: hotel occupancy, the pickup
list, tables with their fill, and the check-in desk. Seating and check-in
work on households. Access: docs/access.md, Hotels/pickups/seating and
Check-in; the rules are in access.py.
"""

from typing import Any

import asyncpg

from forever_api.access import (
    households_anywhere,
    households_visible,
    may_change_hotels_and_tables,
    may_change_logistics,
    may_check_in,
)
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden, not_found
from forever_api.rows import insert_row, update_row
from forever_api.guests import pickup_json

HOTEL_FIELDS = {"name": "name", "totalRooms": "total_rooms", "rooms": "rooms", "distance": "distance"}
TABLE_FIELDS = {"number": "number", "label": "label", "capacity": "capacity"}
PICKUP_ASSIGNMENT_FIELDS = {"car": "car", "driver": "driver", "status": "status"}


def _check_may_change_hotels_and_tables(caller: Caller) -> None:
    """Coordinators read hotels and tables; partners change them."""
    if not may_change_hotels_and_tables(caller.role):
        raise forbidden()


# ── Hotels ───────────────────────────────────────────────────────────────────

_HOTELS = """
SELECT x.*, (SELECT count(DISTINCT a.room) FROM accommodations a WHERE a.hotel_id = x.id AND a.room IS NOT NULL) AS occupied
  FROM hotels x WHERE x.workspace_id = $1"""


def _hotel_json(row: asyncpg.Record) -> dict[str, Any]:
    out = {"id": row["id"], "name": row["name"], "totalRooms": row["total_rooms"], "rooms": list(row["rooms"]), "occupied": row["occupied"]}
    if row["distance"] is not None:
        out["distance"] = row["distance"]
    return out


async def list_hotels(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    return [_hotel_json(r) for r in await conn.fetch(f"{_HOTELS} ORDER BY x.name, x.id", caller.workspace_id)]


async def _hotel(conn: asyncpg.Connection, caller: Caller, hotel_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(f"{_HOTELS} AND x.id = $2", caller.workspace_id, hotel_id)
    return _hotel_json(row) if row is not None else None


async def create_hotel(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    _check_may_change_hotels_and_tables(caller)
    made = await insert_row(conn, "hotels", HOTEL_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
    hotel = await _hotel(conn, caller, made["id"])
    assert hotel is not None
    return hotel


async def update_hotel(conn: asyncpg.Connection, caller: Caller, hotel_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _hotel(conn, caller, hotel_id) is None:
            return None
        _check_may_change_hotels_and_tables(caller)
        await update_row(conn, "hotels", HOTEL_FIELDS, hotel_id, fields)
        return await _hotel(conn, caller, hotel_id)


async def delete_hotel(conn: asyncpg.Connection, caller: Caller, hotel_id: str) -> bool:
    """Guests staying there still need a room: their hotel and room clear."""
    async with conn.transaction():
        if await _hotel(conn, caller, hotel_id) is None:
            return False
        _check_may_change_hotels_and_tables(caller)
        await conn.execute("UPDATE accommodations SET room = NULL WHERE hotel_id = $1", hotel_id)
        await conn.execute("DELETE FROM hotels WHERE id = $1", hotel_id)
    return True


# ── Pickups ──────────────────────────────────────────────────────────────────

def _pickups_sql(caller: Caller) -> str:
    return f"""
SELECT p.*, g.name AS guest_name
  FROM pickups p JOIN guests g ON g.id = p.guest_id JOIN households h ON h.id = g.household_id
 WHERE {households_visible(caller.role)}"""


def _pickup_assignment_json(row: asyncpg.Record) -> dict[str, Any]:
    out: dict[str, Any] = {"guestId": row["guest_id"], "guestName": row["guest_name"], "pickup": pickup_json(row), "status": row["status"]}
    for wire in ("car", "driver"):
        if row[wire] is not None:
            out[wire] = row[wire]
    return out


async def list_pickups(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"{_pickups_sql(caller)} ORDER BY p.date NULLS LAST, p.time NULLS LAST, g.name, g.id",
        caller.workspace_id, caller.member_id,
    )
    return [_pickup_assignment_json(r) for r in rows]


async def update_pickup(conn: asyncpg.Connection, caller: Caller, guest_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """None if the caller can't see the guest; 409 if the guest needs no pickup."""
    async with conn.transaction():
        seen = await conn.fetchval(
            f"SELECT g.id FROM guests g JOIN households h ON h.id = g.household_id WHERE {households_visible(caller.role)} AND g.id = $3",
            caller.workspace_id, caller.member_id, guest_id,
        )
        if seen is None:
            return None
        if not may_change_logistics(caller.role):
            raise forbidden()
        if await conn.fetchval("SELECT 1 FROM pickups WHERE guest_id = $1", guest_id) is None:
            raise Problem(409, "/problems/no-pickup", "This guest doesn't need a pickup")
        if fields:
            sets = [f"{PICKUP_ASSIGNMENT_FIELDS[f]} = ${i}" for i, f in enumerate(fields, start=2)]
            await conn.execute(f"UPDATE pickups SET {', '.join(sets)} WHERE guest_id = $1", guest_id, *fields.values())
        row = await conn.fetchrow(f"{_pickups_sql(caller)} AND p.guest_id = $3", caller.workspace_id, caller.member_id, guest_id)
        assert row is not None
        return _pickup_assignment_json(row)


# ── Tables and seating ───────────────────────────────────────────────────────
# A table's fill counts every household at it, not only the caller's: capacity
# is physical, so a coordinator sees how full it really is.

def _tables_sql(caller: Caller) -> str:
    """$1 workspace, $2 member. The fill counts everyone; the household ids
    are only the ones the caller sees."""
    return f"""
SELECT t.*,
       coalesce((SELECT sum(g.headcount) FROM households h JOIN guests g ON g.household_id = h.id WHERE h.table_id = t.id), 0) AS seated,
       coalesce((SELECT array_agg(h.id ORDER BY h.name, h.id) FROM households h
                  WHERE h.table_id = t.id AND {households_visible(caller.role)}), '{{}}') AS household_ids
  FROM seating_tables t WHERE t.workspace_id = $1"""


def _table_json(row: asyncpg.Record) -> dict[str, Any]:
    out = {"id": row["id"], "number": row["number"], "capacity": row["capacity"], "seated": row["seated"], "householdIds": list(row["household_ids"])}
    if row["label"] is not None:
        out["label"] = row["label"]
    return out


async def list_tables(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    return [_table_json(r) for r in await conn.fetch(f"{_tables_sql(caller)} ORDER BY t.number", caller.workspace_id, caller.member_id)]


async def _table(conn: asyncpg.Connection, caller: Caller, table_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(f"{_tables_sql(caller)} AND t.id = $3", caller.workspace_id, caller.member_id, table_id)


def _number_taken() -> Problem:
    return Problem(409, "/problems/table-number-taken", "There is already a table with that number")


async def create_table(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    _check_may_change_hotels_and_tables(caller)
    try:
        async with conn.transaction():
            made = await insert_row(conn, "seating_tables", TABLE_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
    except asyncpg.UniqueViolationError as e:
        raise _number_taken() from e
    row = await _table(conn, caller, made["id"])
    assert row is not None
    return _table_json(row)


def _over_capacity(capacity: int, seated: int, needed: int) -> Problem:
    return Problem(409, "/problems/over-capacity", f"The table seats {capacity}; {seated} are seated and this needs {needed}",
                   capacity=capacity, seated=seated, needed=needed)


async def update_table(conn: asyncpg.Connection, caller: Caller, table_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    try:
        async with conn.transaction():
            row = await conn.fetchrow(f"{_tables_sql(caller)} AND t.id = $3 FOR UPDATE OF t", caller.workspace_id, caller.member_id, table_id)
            if row is None:
                return None
            _check_may_change_hotels_and_tables(caller)
            if fields.get("capacity", row["capacity"]) < row["seated"]:
                raise _over_capacity(fields["capacity"], row["seated"], 0)
            await update_row(conn, "seating_tables", TABLE_FIELDS, table_id, fields)
    except asyncpg.UniqueViolationError as e:
        raise _number_taken() from e
    changed = await _table(conn, caller, table_id)
    assert changed is not None
    return _table_json(changed)


async def delete_table(conn: asyncpg.Connection, caller: Caller, table_id: str) -> bool:
    """Its households become unseated (foreign key, set null)."""
    async with conn.transaction():
        if await _table(conn, caller, table_id) is None:
            return False
        _check_may_change_hotels_and_tables(caller)
        await conn.execute("DELETE FROM seating_tables WHERE id = $1", table_id)
    return True


async def seat_household(conn: asyncpg.Connection, caller: Caller, household_id: str, table_id: str | None) -> dict[str, Any] | None:
    """Seat a household the caller sees, or unseat it (returns {}). The table
    is locked while its fill is checked, so two seatings can't both squeeze in."""
    async with conn.transaction():
        home = await conn.fetchrow(
            f"SELECT h.*, coalesce((SELECT sum(g.headcount) FROM guests g WHERE g.household_id = h.id), 0) AS headcount"
            f" FROM households h WHERE {households_visible(caller.role)} AND h.id = $3",
            caller.workspace_id, caller.member_id, household_id,
        )
        if home is None:
            return None
        if not may_change_logistics(caller.role):
            raise forbidden()
        if table_id is None:
            await conn.execute("UPDATE households SET table_id = NULL WHERE id = $1", household_id)
            return {}
        if await conn.fetchval("SELECT 1 FROM seating_tables WHERE workspace_id = $1 AND id = $2 FOR UPDATE", caller.workspace_id, table_id) is None:
            raise Problem(400, "/problems/validation", "tableId must be one of this wedding's tables")
        row = await _table(conn, caller, table_id)
        assert row is not None
        already = home["headcount"] if home["table_id"] == table_id else 0
        if row["seated"] - already + home["headcount"] > row["capacity"]:
            raise _over_capacity(row["capacity"], row["seated"] - already, home["headcount"])
        await conn.execute("UPDATE households SET table_id = $2 WHERE id = $1", household_id, table_id)
    changed = await _table(conn, caller, table_id)
    assert changed is not None
    return _table_json(changed)


# ── Check-in ─────────────────────────────────────────────────────────────────
# A household is expected at a guest function when any of its guests said
# yes; its headcount there is those guests' heads.

async def _guest_function(conn: asyncpg.Connection, caller: Caller, function_id: str) -> None:
    if await conn.fetchval("SELECT 1 FROM functions WHERE workspace_id = $1 AND id = $2 AND guest_event", caller.workspace_id, function_id) is None:
        raise not_found()


_EXPECTED = """
SELECT h.id, h.name, h.side, h.table_id, sum(g.headcount) AS headcount,
       c.arrived, c.arrived_headcount
  FROM households h
  JOIN guests g ON g.household_id = h.id
  JOIN rsvps r ON r.guest_id = g.id AND r.function_id = $3 AND r.value = 'yes'
  LEFT JOIN checkins c ON c.function_id = $3 AND c.household_id = h.id
 WHERE {visible}
 GROUP BY h.id, h.name, h.side, h.table_id, c.arrived, c.arrived_headcount"""


def _arrived_heads(row: asyncpg.Record) -> int:
    if not row["arrived"]:
        return 0
    return row["arrived_headcount"] if row["arrived_headcount"] is not None else row["headcount"]


async def checkin_status(conn: asyncpg.Connection, caller: Caller, function_id: str) -> dict[str, Any]:
    await _guest_function(conn, caller, function_id)
    everyone = await conn.fetch(_EXPECTED.format(visible=households_anywhere()), caller.workspace_id, caller.member_id, function_id)
    mine = await conn.fetch(_EXPECTED.format(visible=households_visible(caller.role)) + " ORDER BY h.name, h.id", caller.workspace_id, caller.member_id, function_id)
    households = []
    for r in mine:
        h: dict[str, Any] = {
            "householdId": r["id"], "name": r["name"], "side": r["side"], "headcount": r["headcount"],
            "arrived": bool(r["arrived"]), "tableId": r["table_id"],
        }
        if r["arrived_headcount"] is not None:
            h["arrivedHeadcount"] = r["arrived_headcount"]
        households.append(h)
    return {
        "functionId": function_id,
        "expected": sum(r["headcount"] for r in everyone),
        "arrived": sum(_arrived_heads(r) for r in everyone),
        "households": households,
    }


async def set_arrived(
    conn: asyncpg.Connection, caller: Caller, function_id: str, household_id: str, arrived: bool, headcount: int | None,
) -> dict[str, Any]:
    async with conn.transaction():
        await _guest_function(conn, caller, function_id)
        seen = await conn.fetchval(
            f"SELECT h.id FROM households h WHERE {households_visible(caller.role)} AND h.id = $3",
            caller.workspace_id, caller.member_id, household_id,
        )
        if seen is None:
            raise not_found()
        if not may_check_in(caller.role):
            raise forbidden()
        expected = await conn.fetchval(
            "SELECT 1 FROM guests g JOIN rsvps r ON r.guest_id = g.id"
            " WHERE g.household_id = $1 AND r.function_id = $2 AND r.value = 'yes' LIMIT 1",
            household_id, function_id,
        )
        if expected is None:
            raise Problem(409, "/problems/not-expected", "No one in this household said yes to this function")
        await conn.execute(
            "INSERT INTO checkins (function_id, household_id, arrived, arrived_headcount, checked_in_by, at)"
            " VALUES ($1, $2, $3, $4, $5, now())"
            " ON CONFLICT (function_id, household_id) DO UPDATE SET arrived = excluded.arrived,"
            " arrived_headcount = excluded.arrived_headcount, checked_in_by = excluded.checked_in_by, at = now()",
            function_id, household_id, arrived, headcount if arrived else None, caller.member_id,
        )
    return await checkin_status(conn, caller, function_id)
