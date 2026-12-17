"""Households, guests and RSVPs (#11), with the server-computed summary.

A guest is one invitation line (a person or a couple, with a headcount) in a
household; its side is the household's. An RSVP row per guest function means
invited; no row means not invited. Who sees what is access.households_visible:
every read and write here goes through it, and writes are checked again
afterwards so a coordinator can't move anything off their sides.
"""

import csv
import io
import json
import re
from collections import defaultdict
from datetime import timedelta
from typing import Any

import asyncpg

from forever_api import activity
from forever_api.access import households_visible, may_change_guests, sides_managed
from forever_api.ids import ist, new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden, not_found
from forever_api.rows import insert_row, update_row

HOUSEHOLD_FIELDS = {"name": "name", "side": "side", "city": "city"}
GUEST_FIELDS = {
    "name": "name", "householdId": "household_id", "headcount": "headcount", "relation": "relation",
    "parish": "parish", "city": "city", "phone": "phone", "tags": "tags", "diet": "diet",
    "allergies": "allergies", "notes": "notes",
}
SIDES = ("bride", "groom", "friends")
ANSWERS = ("yes", "no", "maybe", "pending")

def _guests_sql(caller: Caller) -> str:
    return f"""
SELECT g.*, h.name AS household_name, h.side
  FROM guests g JOIN households h ON h.id = g.household_id
 WHERE {households_visible(caller.role)}"""


async def _rsvps(conn: asyncpg.Connection, guest_ids: list[str]) -> dict[str, dict[str, str]]:
    by_guest: dict[str, dict[str, str]] = defaultdict(dict)
    for r in await conn.fetch("SELECT * FROM rsvps WHERE guest_id = ANY($1::text[])", guest_ids):
        by_guest[r["guest_id"]][r["function_id"]] = r["value"]
    return by_guest


def _present(row: asyncpg.Record | None, fields: dict[str, str]) -> dict[str, Any]:
    """{needed: false} without a row; with one, needed and the fields it has."""
    if row is None:
        return {"needed": False}
    out: dict[str, Any] = {"needed": True}
    for wire, column in fields.items():
        value = row[column]
        if value is not None:
            out[wire] = value.isoformat() if hasattr(value, "isoformat") else value
    return out


STAY_FIELDS = {"hotelId": "hotel_id", "room": "room", "checkIn": "check_in", "checkOut": "check_out"}
PICKUP_FIELDS = {"mode": "mode", "number": "number", "date": "date", "time": "time", "at": "at"}


def pickup_json(row: asyncpg.Record | None) -> dict[str, Any]:
    return _present(row, PICKUP_FIELDS)


def _guest_json(row: asyncpg.Record, rsvp: dict[str, str], stay: asyncpg.Record | None, pickup: asyncpg.Record | None) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row["id"],
        "name": row["name"],
        "householdId": row["household_id"],
        "household": row["household_name"],
        "side": row["side"],
        "headcount": row["headcount"],
        "tags": list(row["tags"]),
        "rsvp": rsvp,
        "accommodation": _present(stay, STAY_FIELDS),
        "pickup": pickup_json(pickup),
    }
    for wire in ("relation", "parish", "city", "phone", "diet", "allergies", "notes"):
        if row[wire] is not None:
            out[wire] = row[wire]
    return out


async def _guests_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    ids = [r["id"] for r in rows]
    rsvps = await _rsvps(conn, ids)
    stays = {r["guest_id"]: r for r in await conn.fetch("SELECT * FROM accommodations WHERE guest_id = ANY($1::text[])", ids)}
    pickups = {r["guest_id"]: r for r in await conn.fetch("SELECT * FROM pickups WHERE guest_id = ANY($1::text[])", ids)}
    return [_guest_json(r, rsvps.get(r["id"], {}), stays.get(r["id"]), pickups.get(r["id"])) for r in rows]


def _household_rsvp(guest_ids: list[str], rsvps: dict[str, dict[str, str]]) -> dict[str, str]:
    """Each function's common answer across the household, or `mixed` (a guest
    not invited counts as a different answer)."""
    functions = {f for g in guest_ids for f in rsvps.get(g, {})}
    out = {}
    for f in functions:
        answers = {rsvps.get(g, {}).get(f) for g in guest_ids}
        out[f] = answers.pop() if len(answers) == 1 else "mixed"
    return out


async def _households_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    ids = [r["id"] for r in rows]
    members: dict[str, list[asyncpg.Record]] = defaultdict(list)
    for g in await conn.fetch("SELECT id, household_id, headcount FROM guests WHERE household_id = ANY($1::text[]) ORDER BY created_at, id", ids):
        members[g["household_id"]].append(g)
    rsvps = await _rsvps(conn, [g["id"] for gs in members.values() for g in gs])
    out = []
    for r in rows:
        guest_ids = [g["id"] for g in members[r["id"]]]
        home: dict[str, Any] = {
            "id": r["id"],
            "name": r["name"],
            "side": r["side"],
            "headcount": sum(g["headcount"] for g in members[r["id"]]),
            "guestIds": guest_ids,
            "tableId": r["table_id"],
            "rsvp": _household_rsvp(guest_ids, rsvps),
        }
        if r["city"] is not None:
            home["city"] = r["city"]
        out.append(home)
    return out


# ── Households ───────────────────────────────────────────────────────────────

async def _household(conn: asyncpg.Connection, caller: Caller, household_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"SELECT h.* FROM households h WHERE {households_visible(caller.role)} AND h.id = $3",
        caller.workspace_id, caller.member_id, household_id,
    )


async def _household_json(conn: asyncpg.Connection, caller: Caller, household_id: str) -> dict[str, Any]:
    row = await _household(conn, caller, household_id)
    assert row is not None
    return (await _households_json(conn, [row]))[0]


async def list_households(conn: asyncpg.Connection, caller: Caller, side: str | None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT h.* FROM households h WHERE {households_visible(caller.role)}"
        " AND ($3::text IS NULL OR h.side = $3) ORDER BY h.name, h.id",
        caller.workspace_id, caller.member_id, side,
    )
    return await _households_json(conn, list(rows))


async def _check_household_written(conn: asyncpg.Connection, caller: Caller, household_id: str) -> None:
    """A coordinator's write must leave the household on their sides."""
    if await _household(conn, caller, household_id) is None:
        raise forbidden()


async def create_household(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_change_guests(caller.role):
        raise forbidden()
    async with conn.transaction():
        made = await insert_row(conn, "households", HOUSEHOLD_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
        await _check_household_written(conn, caller, made["id"])
    return await _household_json(conn, caller, made["id"])


async def update_household(conn: asyncpg.Connection, caller: Caller, household_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _household(conn, caller, household_id) is None:
            return None
        if not may_change_guests(caller.role):
            raise forbidden()
        await update_row(conn, "households", HOUSEHOLD_FIELDS, household_id, fields)
        await _check_household_written(conn, caller, household_id)
    return await _household_json(conn, caller, household_id)


async def delete_household(conn: asyncpg.Connection, caller: Caller, household_id: str) -> bool:
    async with conn.transaction():
        if await _household(conn, caller, household_id) is None:
            return False
        if not may_change_guests(caller.role):
            raise forbidden()
        await conn.execute("DELETE FROM households WHERE id = $1", household_id)
    return True


# ── RSVPs ────────────────────────────────────────────────────────────────────

async def _guest_functions(conn: asyncpg.Connection, workspace_id: str, ids: list[str]) -> set[str]:
    rows = await conn.fetch(
        "SELECT id FROM functions WHERE workspace_id = $1 AND guest_event AND id = ANY($2::text[])", workspace_id, ids,
    )
    return {r["id"] for r in rows}


async def _check_rsvp_map(conn: asyncpg.Connection, workspace_id: str, rsvp: dict[str, str]) -> None:
    unknown = set(rsvp) - await _guest_functions(conn, workspace_id, list(rsvp))
    if unknown:
        raise Problem(400, "/problems/validation", "RSVPs are only for this wedding's guest functions")


async def _replace_rsvps(conn: asyncpg.Connection, guest_id: str, rsvp: dict[str, str]) -> None:
    await conn.execute("DELETE FROM rsvps WHERE guest_id = $1", guest_id)
    await conn.executemany(
        "INSERT INTO rsvps (guest_id, function_id, value) VALUES ($1, $2, $3)",
        [(guest_id, f, v) for f, v in rsvp.items()],
    )


async def _rsvp_function(conn: asyncpg.Connection, workspace_id: str, function_id: str) -> None:
    """404 for a function not in this workspace; 409 for one that takes no RSVPs."""
    guest_event = await conn.fetchval("SELECT guest_event FROM functions WHERE workspace_id = $1 AND id = $2", workspace_id, function_id)
    if guest_event is None:
        raise not_found()
    if not guest_event:
        raise Problem(409, "/problems/not-a-guest-function", "This function takes no RSVPs")


async def set_household_rsvp(conn: asyncpg.Connection, caller: Caller, household_id: str, function_id: str, value: str) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _household(conn, caller, household_id) is None:
            return None
        if not may_change_guests(caller.role):
            raise forbidden()
        await _rsvp_function(conn, caller.workspace_id, function_id)
        household = await _household(conn, caller, household_id)
        assert household is not None
        await activity.record(conn, caller, "answered", "household", household_id, household["name"], "rsvp", None, value)
        await conn.execute(
            "INSERT INTO rsvps (guest_id, function_id, value) SELECT id, $2, $3 FROM guests WHERE household_id = $1"
            " ON CONFLICT (guest_id, function_id) DO UPDATE SET value = excluded.value",
            household_id, function_id, value,
        )
    return await _household_json(conn, caller, household_id)


async def set_rsvp(conn: asyncpg.Connection, caller: Caller, guest_id: str, function_id: str, value: str) -> dict[str, Any] | None:
    async with conn.transaction():
        guest = await _guest(conn, caller, guest_id)
        if guest is None:
            return None
        if not may_change_guests(caller.role):
            raise forbidden()
        await _rsvp_function(conn, caller.workspace_id, function_id)
        before = await conn.fetchval("SELECT value FROM rsvps WHERE guest_id = $1 AND function_id = $2", guest_id, function_id)
        await activity.record(conn, caller, "answered", "guest", guest_id, guest["name"], "rsvp", before, value)
        await conn.execute(
            "INSERT INTO rsvps (guest_id, function_id, value) VALUES ($1, $2, $3)"
            " ON CONFLICT (guest_id, function_id) DO UPDATE SET value = excluded.value",
            guest_id, function_id, value,
        )
    return await get_guest(conn, caller, guest_id)


# ── Guests ───────────────────────────────────────────────────────────────────

async def _guest(conn: asyncpg.Connection, caller: Caller, guest_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(f"{_guests_sql(caller)} AND g.id = $3", caller.workspace_id, caller.member_id, guest_id)


async def get_guest(conn: asyncpg.Connection, caller: Caller, guest_id: str) -> dict[str, Any] | None:
    row = await _guest(conn, caller, guest_id)
    return (await _guests_json(conn, [row]))[0] if row is not None else None


async def list_guests(
    conn: asyncpg.Connection, caller: Caller, *,
    side: str | None = None, function_id: str | None = None, rsvp: str | None = None,
    tag: str | None = None, q: str | None = None,
) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"""{_guests_sql(caller)}
   AND ($3::text IS NULL OR h.side = $3)
   AND ($4::text IS NULL OR EXISTS (SELECT 1 FROM rsvps r WHERE r.guest_id = g.id AND r.function_id = $4))
   AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM rsvps r WHERE r.guest_id = g.id AND r.value = $5
                                    AND ($4::text IS NULL OR r.function_id = $4)))
   AND ($6::text IS NULL OR $6 = ANY(g.tags))
   AND ($7::text IS NULL OR concat_ws(' ', g.name, h.name, g.city, h.city, g.relation) ILIKE '%' || $7 || '%')
 ORDER BY h.name, g.created_at, g.id""",
        caller.workspace_id, caller.member_id, side, function_id, rsvp, tag, q,
    )
    return await _guests_json(conn, list(rows))


async def _require_household(conn: asyncpg.Connection, caller: Caller, household_id: str) -> None:
    if await _household(conn, caller, household_id) is None:
        raise Problem(400, "/problems/validation", "householdId must be a household you can see")


async def create_guest(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_change_guests(caller.role):
        raise forbidden()
    rsvp = fields.pop("rsvp", None) or {}
    stay, pickup = fields.pop("accommodation", None), fields.pop("pickup", None)
    async with conn.transaction():
        await _require_household(conn, caller, fields["householdId"])
        await _check_rsvp_map(conn, caller.workspace_id, rsvp)
        made = await insert_row(conn, "guests", GUEST_FIELDS, {"id": new_id()}, fields)
        await _replace_rsvps(conn, made["id"], rsvp)
        await _set_stay_and_pickup(conn, caller, made["id"], stay, pickup)
        await _check_table_fits(conn, fields["householdId"])
        await activity.record(conn, caller, "created", "guest", made["id"], fields["name"])
    made_guest = await get_guest(conn, caller, made["id"])
    assert made_guest is not None
    return made_guest


async def update_guest(conn: asyncpg.Connection, caller: Caller, guest_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    rsvp = fields.pop("rsvp", None)
    stay, pickup = fields.pop("accommodation", None), fields.pop("pickup", None)
    async with conn.transaction():
        if await _guest(conn, caller, guest_id) is None:
            return None
        if not may_change_guests(caller.role):
            raise forbidden()
        await _set_stay_and_pickup(conn, caller, guest_id, stay, pickup)
        if "householdId" in fields:
            await _require_household(conn, caller, fields["householdId"])
        if rsvp is not None:
            await _check_rsvp_map(conn, caller.workspace_id, rsvp)
            await _replace_rsvps(conn, guest_id, rsvp)
        await update_row(conn, "guests", GUEST_FIELDS, guest_id, fields)
        if "headcount" in fields or "householdId" in fields:
            await _check_table_fits(conn, str(await conn.fetchval("SELECT household_id FROM guests WHERE id = $1", guest_id)))
    return await get_guest(conn, caller, guest_id)


async def _check_table_fits(conn: asyncpg.Connection, household_id: str) -> None:
    """A seated household that grows past its table is refused, as seating it would be."""
    row = await conn.fetchrow(
        "SELECT t.capacity FROM seating_tables t JOIN households h ON h.table_id = t.id WHERE h.id = $1 FOR UPDATE OF t",
        household_id,
    )
    if row is None:
        return
    seated = await conn.fetchval(
        "SELECT coalesce(sum(g.headcount), 0) FROM guests g JOIN households h ON h.id = g.household_id"
        " WHERE h.table_id = (SELECT table_id FROM households WHERE id = $1)",
        household_id,
    )
    if seated > row["capacity"]:
        raise Problem(409, "/problems/over-capacity", f"The household's table seats {row['capacity']}; this makes {seated}",
                      capacity=row["capacity"], seated=seated, needed=0)


async def _set_stay_and_pickup(
    conn: asyncpg.Connection, caller: Caller, guest_id: str, stay: dict[str, Any] | None, pickup: dict[str, Any] | None,
) -> None:
    """`needed: false` removes the row; `needed: true` replaces it with what was
    sent. A pickup keeps its car, driver and status."""
    if stay is not None:
        await conn.execute("DELETE FROM accommodations WHERE guest_id = $1", guest_id)
        if stay.pop("needed"):
            await _check_stay(conn, caller, stay)
            await insert_row(conn, "accommodations", STAY_FIELDS, {"guest_id": guest_id}, stay)
    if pickup is not None:
        if not pickup.pop("needed"):
            await conn.execute("DELETE FROM pickups WHERE guest_id = $1", guest_id)
            return
        if "mode" not in pickup:
            raise Problem(400, "/problems/validation", "A pickup needs a mode")
        details = {PICKUP_FIELDS[k]: pickup.get(k) for k in PICKUP_FIELDS}
        await conn.execute(
            f"INSERT INTO pickups (guest_id, {', '.join(details)}) VALUES ($1, {', '.join(f'${i}' for i in range(2, len(details) + 2))})"
            f" ON CONFLICT (guest_id) DO UPDATE SET {', '.join(f'{c} = excluded.{c}' for c in details)}",
            guest_id, *details.values(),
        )


async def _check_stay(conn: asyncpg.Connection, caller: Caller, stay: dict[str, Any]) -> None:
    def bad(message: str) -> Problem:
        return Problem(400, "/problems/validation", message)
    if stay.get("checkIn") and stay.get("checkOut") and stay["checkOut"] < stay["checkIn"]:
        raise bad("checkOut can't be before checkIn")
    if stay.get("hotelId") is None:
        if stay.get("room"):
            raise bad("A room needs a hotel")
        return
    rooms = await conn.fetchval("SELECT rooms FROM hotels WHERE workspace_id = $1 AND id = $2", caller.workspace_id, stay["hotelId"])
    if rooms is None:
        raise bad("hotelId must be one of this wedding's hotels")
    if stay.get("room") and rooms and stay["room"] not in rooms:
        raise bad(f"Room {stay['room']} isn't in that hotel's block")


async def delete_guest(conn: asyncpg.Connection, caller: Caller, guest_id: str) -> bool:
    async with conn.transaction():
        if await _guest(conn, caller, guest_id) is None:
            return False
        if not may_change_guests(caller.role):
            raise forbidden()
        await conn.execute("DELETE FROM guests WHERE id = $1", guest_id)
    return True


# ── Summary ──────────────────────────────────────────────────────────────────

def _overall(answers: list[str]) -> str:
    """A guest's answer across the functions they're invited to: confirmed if
    yes to any, declined if no to all, pending otherwise."""
    if "yes" in answers:
        return "confirmed"
    if answers and all(a == "no" for a in answers):
        return "declined"
    return "pending"


async def summary(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    """Heads, over the guests the caller sees who are invited to something."""
    rows = await conn.fetch(
        f"""SELECT g.id, g.headcount, h.side, array_agg(r.function_id) AS functions, array_agg(r.value) AS answers,
                   EXISTS (SELECT 1 FROM accommodations a WHERE a.guest_id = g.id) AS away
              FROM guests g JOIN households h ON h.id = g.household_id
              JOIN rsvps r ON r.guest_id = g.id
             WHERE {households_visible(caller.role)}
             GROUP BY g.id, g.headcount, h.side""",
        caller.workspace_id, caller.member_id,
    )
    out: dict[str, Any] = {
        "invited": 0, "confirmed": 0, "declined": 0, "pending": 0,
        "bySide": {s: 0 for s in SIDES}, "outOfTown": 0, "byFunction": {},
    }
    for r in rows:
        heads = r["headcount"]
        out["invited"] += heads
        out[_overall(list(r["answers"]))] += heads
        out["bySide"][r["side"]] += heads
        if r["away"]:
            out["outOfTown"] += heads
        for function_id, answer in zip(r["functions"], r["answers"]):
            counts = out["byFunction"].setdefault(function_id, {"invited": 0, **{a: 0 for a in ANSWERS}})
            counts["invited"] += heads
            counts[answer] += heads
    return out


# ── CSV import ───────────────────────────────────────────────────────────────
# docs/openapi.yaml startGuestImport describes the columns and the rules.

MAX_IMPORT_BYTES = 1_000_000
MAX_IMPORT_ROWS = 2000
IMPORT_LIFETIME = timedelta(hours=24)
DIETS = ("Non-veg", "Veg", "Vegan", "No beef", "No pork")
_TEXT_COLUMNS = {"relation": 120, "parish": 120, "city": 120, "phone": 40, "allergies": 500, "notes": 2000}


def _same_name(name: str) -> str:
    return " ".join(name.lower().split())


def _phone_key(phone: str | None) -> str:
    """The last ten digits, so +91 98470 11111 and 98470-11111 match."""
    return re.sub(r"\D", "", phone or "")[-10:]


def _parse_row(cells: dict[str, str]) -> tuple[dict[str, Any], str, str]:
    """A CSV row as GuestInput fields, its household name and side; ValueError says what's wrong."""
    name = cells.get("name", "")
    if not 1 <= len(name) <= 120:
        raise ValueError("A guest needs a name of up to 120 characters")
    side = (cells.get("side") or "friends").lower()
    if side not in SIDES:
        raise ValueError(f"Unknown side {cells['side']!r}")
    guest: dict[str, Any] = {"name": name}
    if cells.get("headcount"):
        if not cells["headcount"].isdigit() or not 1 <= int(cells["headcount"]) <= 50:
            raise ValueError("headcount must be a whole number from 1 to 50")
        guest["headcount"] = int(cells["headcount"])
    if cells.get("diet"):
        diet = next((d for d in DIETS if d.lower() == cells["diet"].lower()), None)
        if diet is None:
            raise ValueError(f"Unknown diet {cells['diet']!r}")
        guest["diet"] = diet
    if cells.get("tags"):
        guest["tags"] = [t.strip() for t in cells["tags"].split(";") if t.strip()][:20]
    for column, limit in _TEXT_COLUMNS.items():
        if cells.get(column):
            if len(cells[column]) > limit:
                raise ValueError(f"{column} is longer than {limit} characters")
            guest[column] = cells[column]
    household = cells.get("household") or name
    if len(household) > 120:
        raise ValueError("household is longer than 120 characters")
    return guest, household, side


def _read_csv(text: bytes) -> list[dict[str, str]]:
    if not text or len(text) > MAX_IMPORT_BYTES:
        raise Problem(400, "/problems/validation", "Send a CSV of up to 1 MB")
    try:
        reader = csv.reader(io.StringIO(text.decode("utf-8-sig")))
        header = [h.strip().lower() for h in next(reader, [])]
        lines = [line for line in reader]
    except (UnicodeDecodeError, csv.Error) as e:
        raise Problem(400, "/problems/validation", f"That isn't a readable CSV: {e}") from e
    if "name" not in header:
        raise Problem(400, "/problems/validation", "The first line must name the columns, including name")
    if len(lines) > MAX_IMPORT_ROWS:
        raise Problem(400, "/problems/validation", f"Import up to {MAX_IMPORT_ROWS} rows at a time")
    return [{h: (line[i].strip() if i < len(line) else "") for i, h in enumerate(header)} for line in lines]


async def _sides(conn: asyncpg.Connection, caller: Caller) -> set[str]:
    return set(await conn.fetchval(sides_managed(caller.role), caller.member_id) or [])


def _import_json(row: asyncpg.Record) -> dict[str, Any]:
    rows = json.loads(row["rows"])
    public = [{k: r[k] for k in ("row", "guest", "householdName", "side", "missingPhone", "duplicateOf")} for r in rows]
    return {
        "id": row["id"],
        "rows": public,
        "newCount": sum(1 for r in rows if r["duplicateOf"] is None),
        "duplicateCount": sum(1 for r in rows if r["duplicateOf"] is not None),
        "missingPhoneCount": sum(1 for r in rows if r["missingPhone"]),
        "errors": json.loads(row["errors"]),
        "expiresAt": ist(row["expires_at"]),
    }


async def start_import(conn: asyncpg.Connection, caller: Caller, text: bytes) -> dict[str, Any]:
    if not may_change_guests(caller.role):
        raise forbidden()
    lines = _read_csv(text)
    sides = await _sides(conn, caller)
    known = await conn.fetch(f"{_guests_sql(caller)} ORDER BY g.created_at, g.id", caller.workspace_id, caller.member_id)
    by_name: dict[str, list[asyncpg.Record]] = defaultdict(list)
    for g in known:
        by_name[_same_name(g["name"])].append(g)
    rows, errors = [], []
    seen: dict[str, list[tuple[str, int]]] = defaultdict(list)  # name -> (phone, row) earlier in this file
    for number, cells in enumerate(lines, start=2):
        if not any(cells.values()):
            continue
        try:
            guest, household, side = _parse_row(cells)
        except ValueError as e:
            errors.append({"row": number, "message": str(e)})
            continue
        if side not in sides:
            errors.append({"row": number, "message": f"You can't add guests to the {side} side"})
            continue
        phone = _phone_key(guest.get("phone"))
        again = next((row for p, row in seen[_same_name(guest["name"])] if not phone or not p or p == phone), None)
        if again is not None:
            errors.append({"row": number, "message": f"The same guest as row {again}"})
            continue
        seen[_same_name(guest["name"])].append((phone, number))
        match = next((g for g in by_name.get(_same_name(guest["name"]), [])
                      if not phone or not _phone_key(g["phone"]) or _phone_key(g["phone"]) == phone), None)
        rows.append({
            "row": number, "guest": guest, "householdName": household, "side": side,
            "missingPhone": not phone, "duplicateOf": match["id"] if match else None,
        })
    job = await conn.fetchrow(
        "INSERT INTO guest_imports (id, workspace_id, created_by, rows, errors, expires_at)"
        " VALUES ($1, $2, $3, $4, $5, now() + $6::interval) RETURNING *",
        new_id(), caller.workspace_id, caller.member_id, json.dumps(rows), json.dumps(errors), IMPORT_LIFETIME,
    )
    assert job is not None
    return _import_json(job)


async def _import(conn: asyncpg.Connection, caller: Caller, job_id: str, *, lock: bool = False) -> asyncpg.Record | None:
    """The caller's own import, if it hasn't expired."""
    return await conn.fetchrow(
        "SELECT * FROM guest_imports WHERE id = $1 AND workspace_id = $2 AND created_by = $3 AND expires_at > now()"
        + (" FOR UPDATE" if lock else ""),
        job_id, caller.workspace_id, caller.member_id,
    )


async def get_import(conn: asyncpg.Connection, caller: Caller, job_id: str) -> dict[str, Any] | None:
    row = await _import(conn, caller, job_id)
    return _import_json(row) if row is not None else None


async def discard_import(conn: asyncpg.Connection, caller: Caller, job_id: str) -> bool:
    if await _import(conn, caller, job_id) is None:
        return False
    await conn.execute("DELETE FROM guest_imports WHERE id = $1", job_id)
    return True


async def _household_for(conn: asyncpg.Connection, caller: Caller, name: str, side: str) -> str:
    found = await conn.fetchval(
        f"SELECT h.id FROM households h WHERE {households_visible(caller.role)}"
        " AND lower(h.name) = lower($3) AND h.side = $4 ORDER BY h.id LIMIT 1",
        caller.workspace_id, caller.member_id, name, side,
    )
    if found:
        return found
    made = await insert_row(conn, "households", HOUSEHOLD_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, {"name": name, "side": side})
    return made["id"]


async def commit_import(conn: asyncpg.Connection, caller: Caller, job_id: str, decisions: list[dict[str, Any]]) -> dict[str, int] | None:
    if not may_change_guests(caller.role):
        raise forbidden()
    async with conn.transaction():
        job = await _import(conn, caller, job_id, lock=True)
        if job is None:
            return None
        if job["committed_at"] is not None:
            raise Problem(409, "/problems/import-committed", "This import was already saved")
        rows = {r["row"]: r for r in json.loads(job["rows"])}
        sides = await _sides(conn, caller)  # again: a coordinator's scope may have changed since
        result = {"created": 0, "merged": 0, "skipped": len(rows)}
        for decision in decisions:
            row = rows.get(decision["row"])
            if row is None:
                raise Problem(400, "/problems/validation", f"Row {decision['row']} isn't one of this import's rows")
            if decision["action"] == "skip":
                continue
            if decision["action"] == "merge":
                if row["duplicateOf"] is None or await _guest(conn, caller, row["duplicateOf"]) is None:
                    raise Problem(400, "/problems/validation", f"Row {row['row']} has no guest to merge into")
                fields = {k: v for k, v in row["guest"].items() if k != "name"}
                if "tags" in fields:
                    kept = await conn.fetchval("SELECT tags FROM guests WHERE id = $1", row["duplicateOf"])
                    fields["tags"] = list(dict.fromkeys([*(kept or []), *fields["tags"]]))
                await update_row(conn, "guests", GUEST_FIELDS, row["duplicateOf"], fields)
                result["merged"] += 1
            else:
                if row["side"] not in sides:
                    raise forbidden()
                household_id = await _household_for(conn, caller, row["householdName"], row["side"])
                await insert_row(conn, "guests", GUEST_FIELDS, {"id": new_id()}, {**row["guest"], "householdId": household_id})
                result["created"] += 1
            result["skipped"] -= 1
        await conn.execute("UPDATE guest_imports SET committed_at = now() WHERE id = $1", job_id)
    return result
