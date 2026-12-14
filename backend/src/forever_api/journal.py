"""The journal (#15): the owner's alone, always. It has no visibility and
never shows in the partner's status.
"""

from typing import Any

import asyncpg

from forever_api.access import OWN
from forever_api.db import IST_TODAY
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.rows import update_row

ENTRY_FIELDS = {"date": "date", "text": "text"}


def _json(row: asyncpg.Record) -> dict[str, Any]:
    return {"id": row["id"], "owner": row["owner_id"], "date": row["date"].isoformat(), "text": row["text"]}


async def list_entries(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"SELECT * FROM journal_entries WHERE {OWN} ORDER BY date DESC, created_at DESC, id", caller.workspace_id, caller.member_id)
    return [_json(r) for r in rows]


async def create_entry(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    row = await conn.fetchrow(
        f"""INSERT INTO journal_entries (id, workspace_id, owner_id, date, text)
           VALUES ($1, $2, $3, coalesce($4, {IST_TODAY}), $5) RETURNING *""",
        new_id(), caller.workspace_id, caller.member_id, fields.get("date"), fields["text"],
    )
    assert row is not None
    return _json(row)


async def update_entry(conn: asyncpg.Connection, caller: Caller, entry_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        row = await conn.fetchrow(f"SELECT * FROM journal_entries WHERE {OWN} AND id = $3 FOR UPDATE", caller.workspace_id, caller.member_id, entry_id)
        if row is None:
            return None
        if fields:
            row = await update_row(conn, "journal_entries", ENTRY_FIELDS, entry_id, fields)
    return _json(row)


async def delete_entry(conn: asyncpg.Connection, caller: Caller, entry_id: str) -> bool:
    gone = await conn.fetchval(f"DELETE FROM journal_entries WHERE {OWN} AND id = $3 RETURNING id", caller.workspace_id, caller.member_id, entry_id)
    return gone is not None
