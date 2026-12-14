"""The honeymoon (#16): one trip per wedding, with a research board both
partners vote on, itinerary days, packing lists and travel documents. All of
it is both partners' (access.honeymoon_visible) except each partner's
personal packing list, which the other sees only as packed/total
(access.packing_visible).
"""

import json
from typing import Any, Literal

import asyncpg

from forever_api import files
from forever_api.access import honeymoon_visible, packing_visible, partner_packing_visible
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem
from forever_api.rows import insert_row, update_row
from forever_api.storage import FileStore

TRIP_FIELDS = {"destination": "destination", "decided": "decided", "from": '"from"', "to": '"to"', "budget": "budget"}
RESEARCH_FIELDS = {"title": "title", "kind": "kind", "link": "link", "notes": "notes", "price": "price", "status": "status"}
DAY_FIELDS = {"date": "date", "title": "title", "items": "items"}
PACKING_FIELDS = {"item": "item", "packed": "packed"}
DOCUMENT_FIELDS = {"name": "name", "done": "done"}
Vote = Literal["up", "down"]


# ── The trip ─────────────────────────────────────────────────────────────────

def _trip_json(row: asyncpg.Record | None) -> dict[str, Any]:
    if row is None:  # nothing saved yet: an undecided trip
        return {"destination": "", "decided": False, "from": None, "to": None, "budget": 0}
    return {"destination": row["destination"], "decided": row["decided"], "budget": row["budget"],
            "from": row["from"] and row["from"].isoformat(), "to": row["to"] and row["to"].isoformat()}


async def get_trip(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    args = (caller.workspace_id, caller.member_id)
    vis = honeymoon_visible(caller.role)
    trip = await conn.fetchrow(f"SELECT t.* FROM trips t WHERE {vis}", *args)
    research = await _research(conn, caller)
    days = await conn.fetch(f"SELECT t.* FROM trip_days t WHERE {vis} ORDER BY t.date, t.created_at, t.id", *args)
    packing = await conn.fetch(f"SELECT p.* FROM packing_items p WHERE {packing_visible(caller.role)} ORDER BY p.created_at, p.id", *args)
    partner = await conn.fetchrow(
        f"SELECT count(*) FILTER (WHERE p.packed) AS packed, count(*) AS total FROM packing_items p WHERE {partner_packing_visible(caller.role)}",
        *args)
    assert partner is not None
    documents = await _documents(conn, caller)
    return {
        **_trip_json(trip),
        "booked": sum(r["price"] or 0 for r in research if r["status"] == "booked"),
        "research": [_research_json(r) for r in research],
        "days": [_day_json(d) for d in days],
        "packing": {
            "shared": [_packing_json(p) for p in packing if p["owner_id"] is None],
            "mine": [_packing_json(p) for p in packing if p["owner_id"] is not None],
            "partner": {"packed": partner["packed"], "total": partner["total"]},
        },
        "documents": documents,
    }


async def update_trip(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    async with conn.transaction():
        await conn.execute("INSERT INTO trips (workspace_id) VALUES ($1) ON CONFLICT DO NOTHING", caller.workspace_id)
        row = await conn.fetchrow("SELECT * FROM trips WHERE workspace_id = $1 FOR UPDATE", caller.workspace_id)
        assert row is not None
        start, end = fields.get("from", row["from"]), fields.get("to", row["to"])
        if start is not None and end is not None and end < start:
            raise Problem(400, "/problems/validation", "The trip can't end before it starts")
        if fields:
            sets = [f"{TRIP_FIELDS[f]} = ${i}" for i, f in enumerate(fields, start=2)]
            await conn.execute(f"UPDATE trips SET {', '.join(sets)}, updated_at = now() WHERE workspace_id = $1",
                               caller.workspace_id, *fields.values())
    return await get_trip(conn, caller)


# ── Research and votes ───────────────────────────────────────────────────────

def _research_json(row: asyncpg.Record) -> dict[str, Any]:
    out = {k: row[c] for k, c in RESEARCH_FIELDS.items() if row[c] is not None}
    return {"id": row["id"], **out, "votes": json.loads(row["votes"])}


async def _research(conn: asyncpg.Connection, caller: Caller, item_id: str | None = None) -> list[asyncpg.Record]:
    return list(await conn.fetch(
        f"""SELECT t.*, coalesce((SELECT jsonb_object_agg(v.member_id, v.vote) FROM research_votes v WHERE v.research_item_id = t.id), '{{}}') AS votes
              FROM research_items t WHERE {honeymoon_visible(caller.role)} AND ($3::text IS NULL OR t.id = $3)
             ORDER BY t.created_at, t.id""",
        caller.workspace_id, caller.member_id, item_id))


async def _research_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> dict[str, Any] | None:
    rows = await _research(conn, caller, item_id)
    return _research_json(rows[0]) if rows else None


async def _lock(conn: asyncpg.Connection, caller: Caller, table: str, item_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(f"SELECT t.* FROM {table} t WHERE {honeymoon_visible(caller.role)} AND t.id = $3 FOR UPDATE",
                               caller.workspace_id, caller.member_id, item_id)


async def create_research(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    item_id = new_id()
    await insert_row(conn, "research_items", RESEARCH_FIELDS, {"id": item_id, "workspace_id": caller.workspace_id}, fields)
    made = await _research_item(conn, caller, item_id)
    assert made is not None
    return made


async def update_research(conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _lock(conn, caller, "research_items", item_id) is None:
            return None
        if fields:
            await update_row(conn, "research_items", RESEARCH_FIELDS, item_id, fields)
    return await _research_item(conn, caller, item_id)


async def vote(conn: asyncpg.Connection, caller: Caller, item_id: str, choice: Vote | None) -> dict[str, Any] | None:
    """The caller's vote on an item, replacing theirs; null clears it."""
    async with conn.transaction():
        if await _lock(conn, caller, "research_items", item_id) is None:
            return None
        if choice is None:
            await conn.execute("DELETE FROM research_votes WHERE research_item_id = $1 AND member_id = $2", item_id, caller.member_id)
        else:
            await conn.execute(
                """INSERT INTO research_votes (research_item_id, member_id, vote) VALUES ($1, $2, $3)
                   ON CONFLICT (research_item_id, member_id) DO UPDATE SET vote = excluded.vote""",
                item_id, caller.member_id, choice)
    return await _research_item(conn, caller, item_id)


async def delete_research(conn: asyncpg.Connection, caller: Caller, item_id: str) -> bool:
    return await _delete(conn, caller, "research_items", item_id)


async def _delete(conn: asyncpg.Connection, caller: Caller, table: str, item_id: str) -> bool:
    gone = await conn.fetchval(f"DELETE FROM {table} t WHERE {honeymoon_visible(caller.role)} AND t.id = $3 RETURNING t.id",
                               caller.workspace_id, caller.member_id, item_id)
    return gone is not None


# ── Days ─────────────────────────────────────────────────────────────────────

def _day_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"id": row["id"], "date": row["date"].isoformat(), "title": row["title"], "items": list(row["items"])}


async def create_day(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    return _day_json(await insert_row(conn, "trip_days", DAY_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields))


async def update_day(conn: asyncpg.Connection, caller: Caller, day_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        row = await _lock(conn, caller, "trip_days", day_id)
        if row is None:
            return None
        return _day_json(await update_row(conn, "trip_days", DAY_FIELDS, day_id, fields) if fields else row)


async def delete_day(conn: asyncpg.Connection, caller: Caller, day_id: str) -> bool:
    return await _delete(conn, caller, "trip_days", day_id)


# ── Packing ──────────────────────────────────────────────────────────────────

def _packing_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"id": row["id"], "item": row["item"], "list": "shared" if row["owner_id"] is None else "mine",
            "packed": row["packed"], "owner": row["owner_id"]}


def _owner(caller: Caller, list_: str) -> str | None:
    """The wire's list, as the row's owner: nobody for shared, the caller for mine."""
    return None if list_ == "shared" else caller.member_id


async def create_packing(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    owner = _owner(caller, fields.pop("list"))
    return _packing_json(await insert_row(
        conn, "packing_items", PACKING_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id, "owner_id": owner}, fields))


async def _packing_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(f"SELECT p.* FROM packing_items p WHERE {packing_visible(caller.role)} AND p.id = $3 FOR UPDATE",
                               caller.workspace_id, caller.member_id, item_id)


async def update_packing(conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Moving an item to `mine` makes it the caller's; to `shared`, both partners'."""
    async with conn.transaction():
        row = await _packing_item(conn, caller, item_id)
        if row is None:
            return None
        if "list" in fields:
            row = await conn.fetchrow("UPDATE packing_items SET owner_id = $2, updated_at = now() WHERE id = $1 RETURNING *",
                                      item_id, _owner(caller, fields.pop("list")))
            assert row is not None
        return _packing_json(await update_row(conn, "packing_items", PACKING_FIELDS, item_id, fields) if fields else row)


async def delete_packing(conn: asyncpg.Connection, caller: Caller, item_id: str) -> bool:
    gone = await conn.fetchval(f"DELETE FROM packing_items p WHERE {packing_visible(caller.role)} AND p.id = $3 RETURNING p.id",
                               caller.workspace_id, caller.member_id, item_id)
    return gone is not None


# ── Travel documents ─────────────────────────────────────────────────────────

def _document_json(row: asyncpg.Record, refs: dict[str, dict[str, Any]]) -> dict[str, Any]:
    return {"id": row["id"], "name": row["name"], "done": row["done"], "file": refs.get(row["file_id"] or "")}


async def _documents(conn: asyncpg.Connection, caller: Caller, document_id: str | None = None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT t.* FROM trip_documents t WHERE {honeymoon_visible(caller.role)} AND ($3::text IS NULL OR t.id = $3) ORDER BY t.created_at, t.id",
        caller.workspace_id, caller.member_id, document_id)
    refs = await files.refs(conn, caller, [r["file_id"] for r in rows])
    return [_document_json(r, refs) for r in rows]


async def _document(conn: asyncpg.Connection, caller: Caller, document_id: str) -> dict[str, Any]:
    made = await _documents(conn, caller, document_id)
    assert made
    return made[0]


async def create_document(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    file_id = fields.pop("fileId", None)
    document_id = new_id()
    async with conn.transaction():
        await insert_row(conn, "trip_documents", DOCUMENT_FIELDS, {"id": document_id, "workspace_id": caller.workspace_id}, fields)
        if file_id:
            await files.attach(conn, caller, file_id, "trip_document", document_id)
            await conn.execute("UPDATE trip_documents SET file_id = $2 WHERE id = $1", document_id, file_id)
    return await _document(conn, caller, document_id)


async def update_document(conn: asyncpg.Connection, store: FileStore | None, caller: Caller, document_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """A new file replaces the old one, and a removed file is deleted."""
    changes_file = "fileId" in fields
    file_id = fields.pop("fileId", None)
    gone: list[str] = []
    async with conn.transaction():
        row = await _lock(conn, caller, "trip_documents", document_id)
        if row is None:
            return None
        if fields:
            await update_row(conn, "trip_documents", DOCUMENT_FIELDS, document_id, fields)
        if changes_file and file_id != row["file_id"]:
            if file_id:
                await files.attach(conn, caller, file_id, "trip_document", document_id)
            await conn.execute("UPDATE trip_documents SET file_id = $2 WHERE id = $1", document_id, file_id)
            gone = await files.delete_rows(conn, caller, [row["file_id"]])
    await files.delete_objects(store, gone)
    return await _document(conn, caller, document_id)


async def delete_document(conn: asyncpg.Connection, store: FileStore, caller: Caller, document_id: str) -> bool:
    async with conn.transaction():
        row = await _lock(conn, caller, "trip_documents", document_id)
        if row is None:
            return False
        await conn.execute("DELETE FROM trip_documents WHERE id = $1", document_id)
        gone = await files.delete_rows(conn, caller, [row["file_id"]])
    await files.delete_objects(store, gone)
    return True
