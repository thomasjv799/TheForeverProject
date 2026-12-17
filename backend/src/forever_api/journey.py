"""Our Journey (#16): the couple's memories, oldest first, each with an optional
photo. Both partners' alike (access.journey_visible); deleting a memory, or
giving it a new photo, deletes the old photo.
"""

import datetime
import re
from typing import Any

import asyncpg

from forever_api import activity, files
from forever_api.access import journey_visible
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.rows import insert_row, update_row
from forever_api.storage import FileStore

MEMORY_FIELDS = {"title": "title", "date": "date", "place": "place", "story": "story", "tint": "tint"}
_LOOSE_DATE = re.compile(r"^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$")


def is_memory_date(value: str) -> bool:
    """2023, 2023-05 or 2023-05-14, and a real month and day."""
    m = _LOOSE_DATE.match(value)
    if m is None:
        return False
    year, month, day = int(m[1]), int(m[2] or 1), int(m[3] or 1)
    try:
        datetime.date(year, month, day)
    except ValueError:
        return False
    return True


def _json(row: asyncpg.Record, refs: dict[str, dict[str, Any]]) -> dict[str, Any]:
    out = {k: row[c] for k, c in MEMORY_FIELDS.items() if row[c] is not None}
    return {"id": row["id"], **out, "photo": refs.get(row["photo_file_id"] or "")}


def _sql(caller: Caller) -> str:
    return f"SELECT m.* FROM memories m WHERE {journey_visible(caller.role)}"


async def _with_photos(conn: asyncpg.Connection, caller: Caller, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    refs = await files.refs(conn, caller, [r["photo_file_id"] for r in rows])
    return [_json(r, refs) for r in rows]


async def list_memories(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"{_sql(caller)} ORDER BY m.date, m.created_at, m.id", caller.workspace_id, caller.member_id)
    return await _with_photos(conn, caller, list(rows))


async def _memory(conn: asyncpg.Connection, caller: Caller, memory_id: str, lock: bool = False) -> asyncpg.Record | None:
    return await conn.fetchrow(f"{_sql(caller)} AND m.id = $3" + (" FOR UPDATE" if lock else ""), caller.workspace_id, caller.member_id, memory_id)


async def get_memory(conn: asyncpg.Connection, caller: Caller, memory_id: str) -> dict[str, Any] | None:
    row = await _memory(conn, caller, memory_id)
    return (await _with_photos(conn, caller, [row]))[0] if row is not None else None


async def _saved(conn: asyncpg.Connection, caller: Caller, memory_id: str) -> dict[str, Any]:
    row = await _memory(conn, caller, memory_id)
    assert row is not None
    return (await _with_photos(conn, caller, [row]))[0]


async def create_memory(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    photo = fields.pop("photoFileId", None)
    memory_id = new_id()
    async with conn.transaction():
        await insert_row(conn, "memories", MEMORY_FIELDS, {"id": memory_id, "workspace_id": caller.workspace_id}, fields)
        if photo:
            await files.attach(conn, caller, photo, "memory", memory_id)
            await conn.execute("UPDATE memories SET photo_file_id = $2 WHERE id = $1", memory_id, photo)
        await activity.record(conn, caller, "created", "memory", memory_id, fields["title"])
    return await _saved(conn, caller, memory_id)


async def update_memory(conn: asyncpg.Connection, store: FileStore | None, caller: Caller, memory_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    changes_photo = "photoFileId" in fields
    photo = fields.pop("photoFileId", None)
    gone: list[str] = []
    async with conn.transaction():
        row = await _memory(conn, caller, memory_id, lock=True)
        if row is None:
            return None
        if fields:
            await update_row(conn, "memories", MEMORY_FIELDS, memory_id, fields)
        if changes_photo and photo != row["photo_file_id"]:
            if photo:
                await files.attach(conn, caller, photo, "memory", memory_id)
            await conn.execute("UPDATE memories SET photo_file_id = $2 WHERE id = $1", memory_id, photo)
            gone = await files.delete_rows(conn, caller, [row["photo_file_id"]])
        if fields or changes_photo:
            await activity.record(conn, caller, "updated", "memory", memory_id, fields.get("title", row["title"]))
    await files.delete_objects(store, gone)
    return await _saved(conn, caller, memory_id)


async def delete_memory(conn: asyncpg.Connection, store: FileStore, caller: Caller, memory_id: str) -> bool:
    async with conn.transaction():
        row = await _memory(conn, caller, memory_id, lock=True)
        if row is None:
            return False
        await conn.execute("DELETE FROM memories WHERE id = $1", memory_id)
        gone = await files.delete_rows(conn, caller, [row["photo_file_id"]])
    await files.delete_objects(store, gone)
    return True
