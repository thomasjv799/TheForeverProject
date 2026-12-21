"""The grooming and prep plan (#15): routines and appointments, the owner's
alone. Every item counts, as numbers, in the other partner's status; they
read the Visible ones in full (ADR 0006).
"""

from typing import Any

import asyncpg

from forever_api.access import OWN, PARTNER_VISIBLE
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.rows import insert_row, update_row

GROOMING_FIELDS = {
    "kind": "kind", "title": "title", "when": '"when"', "date": "date", "time": "time",
    "place": "place", "done": "done", "visibility": "visibility",
}


def _json(row: asyncpg.Record) -> dict[str, Any]:
    out: dict[str, Any] = {"id": row["id"], "kind": row["kind"], "title": row["title"], "done": row["done"],
                           "visibility": row["visibility"], "date": row["date"].isoformat() if row["date"] else None, "time": row["time"]}
    for wire in ("when", "place"):
        if row[wire] is not None:
            out[wire] = row[wire]
    return out


async def list_items(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"SELECT * FROM grooming_items WHERE {OWN} ORDER BY date NULLS LAST, created_at, id", caller.workspace_id, caller.member_id)
    return [_json(r) for r in rows]


async def partner_items(conn: asyncpg.Connection, workspace_id: str, partner_id: str) -> list[dict[str, Any]]:
    """The other partner's Visible items, to read only."""
    rows = await conn.fetch(f"SELECT * FROM grooming_items WHERE {PARTNER_VISIBLE} ORDER BY date NULLS LAST, created_at, id", workspace_id, partner_id)
    return [_json(r) for r in rows]


async def create_item(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    row = await insert_row(conn, "grooming_items", GROOMING_FIELDS,
                           {"id": new_id(), "workspace_id": caller.workspace_id, "owner_id": caller.member_id}, fields)
    return _json(row)


async def update_item(conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        row = await conn.fetchrow(f"SELECT * FROM grooming_items WHERE {OWN} AND id = $3 FOR UPDATE", caller.workspace_id, caller.member_id, item_id)
        if row is None:
            return None
        if fields:
            row = await update_row(conn, "grooming_items", GROOMING_FIELDS, item_id, fields)
    return _json(row)


async def delete_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> bool:
    gone = await conn.fetchval(f"DELETE FROM grooming_items WHERE {OWN} AND id = $3 RETURNING id", caller.workspace_id, caller.member_id, item_id)
    return gone is not None


async def status(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> dict[str, int] | None:
    """Items (Visible and Private) done / total; null when there are none."""
    row = await conn.fetchrow(
        f"SELECT count(*) FILTER (WHERE done) AS done, count(*) AS total FROM grooming_items WHERE {OWN}",
        workspace_id, member_id,
    )
    assert row is not None
    return {"done": row["done"], "total": row["total"]} if row["total"] else None
