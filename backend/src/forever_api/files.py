"""Uploaded files (#14): store, download, delete, and attach to an item.

A file is its uploader's alone until an item (a document, a shopping photo or
receipt) takes it; from then on access.files_visible lets through whoever may
see that item. An item takes only a file its caller uploaded and nothing has
taken yet, so nobody can reach someone else's upload by attaching it.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

import asyncpg

from forever_api.access import files_visible
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, not_found
from forever_api.storage import FileStore

MAX_BYTES = 15 * 1024 * 1024
UNATTACHED_HOURS = 24
# Through MCP (#20), per connection; the app's own uploads aren't counted.
MCP_UPLOADS_PER_HOUR = 20
# What may be uploaded, with how each type's bytes begin, so a file can't
# claim to be a photo and be something else.
ALLOWED_TYPES = {
    "image/jpeg": lambda b: b[:3] == b"\xff\xd8\xff",
    "image/png": lambda b: b[:8] == b"\x89PNG\r\n\x1a\n",
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
    "image/heic": lambda b: b[4:8] == b"ftyp" and b[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"heim", b"heis", b"hevc", b"hevx"),
    "application/pdf": lambda b: b[:5] == b"%PDF-",
}
# Shown in the browser; anything else downloads, as bytes, so an upload can
# never run as a page on the API's origin.
INLINE_TYPES = frozenset({"image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "image/avif", "application/pdf"})

OwnerType = Literal["document", "shopping_photo", "shopping_receipt", "weekly_photo", "memory", "trip_document"]


def file_ref(row: Mapping[str, Any]) -> dict[str, Any]:
    """docs/openapi.yaml FileRef, from a `files` row."""
    return {"id": row["id"], "name": row["name"], "size": row["size"], "contentType": row["content_type"], "url": f"/api/v1/files/{row['id']}"}


async def upload(conn: asyncpg.Connection, store: FileStore, caller: Caller, name: str, content_type: str, data: bytes) -> dict[str, Any]:
    """The one way in for every upload: the app's /files, MCP's base64
    upload_file, and upload links (#20). Same types, size and sweep for all."""
    if len(data) > MAX_BYTES:
        raise Problem(413, "/problems/too-large", "Files can be at most 15 MB")
    content_type = content_type.split(";")[0].strip().lower()
    if content_type == "image/heif":
        content_type = "image/heic"
    looks_right = ALLOWED_TYPES.get(content_type)
    if looks_right is None:
        raise Problem(415, "/problems/unsupported-type", "Only JPEG, PNG, HEIC, WebP and PDF files can be uploaded")
    if not looks_right(data):
        raise Problem(415, "/problems/unsupported-type", f"This file isn't really {content_type}")
    via_grant = caller.via.grant_id if caller.via is not None else None
    await _sweep(conn, store, caller)
    file_id = new_id()
    # The row commits only once the bytes are stored, so no row points at nothing
    # and a failed insert leaves no bytes behind.
    async with conn.transaction():
        if via_grant is not None:
            # One upload at a time per connection, so parallel calls can't all pass the count.
            await conn.execute("SELECT pg_advisory_xact_lock(hashtext($1))", via_grant)
            recent = await conn.fetchval(
                "SELECT count(*) FROM files WHERE via_grant = $1 AND created_at > now() - interval '1 hour'", via_grant
            )
            if (recent or 0) >= MCP_UPLOADS_PER_HOUR:
                raise Problem(429, "/problems/rate-limited",
                              f"This connection has uploaded {MCP_UPLOADS_PER_HOUR} files in the last hour; try again later")
        row = await conn.fetchrow(
            "INSERT INTO files (id, workspace_id, uploaded_by, name, size, content_type, via_grant)"
            " VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *",
            file_id, caller.workspace_id, caller.member_id, name[:200] or "file", len(data), content_type, via_grant,
        )
        await store.put(file_id, data, content_type)
    assert row is not None
    return file_ref(row)


async def _sweep(conn: asyncpg.Connection, store: FileStore, caller: Caller) -> None:
    """Files nothing took within a day go (the contract's 24 hours); done on
    upload, since nothing else runs on a schedule yet."""
    stale = await conn.fetch(
        f"DELETE FROM files WHERE workspace_id = $1 AND owner_type IS NULL AND created_at < now() - interval '{UNATTACHED_HOURS} hours' RETURNING id",
        caller.workspace_id,
    )
    for r in stale:
        await store.delete(r["id"])


@dataclass(frozen=True)
class Download:
    data: bytes
    content_type: str
    name: str
    inline: bool


async def download(conn: asyncpg.Connection, store: FileStore, caller: Caller, file_id: str) -> Download:
    row = await conn.fetchrow(f"SELECT * FROM files f WHERE {files_visible(caller.role)} AND f.id = $3", caller.workspace_id, caller.member_id, file_id)
    stored = await store.get(file_id) if row is not None else None
    if row is None or stored is None:
        raise not_found()
    inline = row["content_type"] in INLINE_TYPES
    return Download(stored.data, row["content_type"] if inline else "application/octet-stream", row["name"], inline)


async def delete_unattached(conn: asyncpg.Connection, store: FileStore, caller: Caller, file_id: str) -> None:
    """The uploader deletes a file nothing has taken; 409 once something has."""
    async with conn.transaction():
        row = await conn.fetchrow(f"SELECT * FROM files f WHERE {files_visible(caller.role)} AND f.id = $3 FOR UPDATE",
                                  caller.workspace_id, caller.member_id, file_id)
        if row is None or row["uploaded_by"] != caller.member_id:
            raise not_found()
        if row["owner_type"] is not None:
            raise Problem(409, "/problems/file-attached", "This file belongs to an item: delete or change the item instead")
        await conn.execute("DELETE FROM files WHERE id = $1 AND owner_type IS NULL", file_id)
    await store.delete(file_id)


async def attach(conn: asyncpg.Connection, caller: Caller, file_id: str, owner_type: OwnerType, owner_id: str) -> asyncpg.Record:
    """Give the caller's unattached upload to an item (in the item's transaction)."""
    row = await conn.fetchrow(
        "UPDATE files SET owner_type = $4, owner_id = $5 WHERE id = $1 AND workspace_id = $2 AND uploaded_by = $3 AND owner_type IS NULL RETURNING *",
        file_id, caller.workspace_id, caller.member_id, owner_type, owner_id,
    )
    if row is not None:
        return row
    taken = await conn.fetchval("SELECT 1 FROM files WHERE id = $1 AND workspace_id = $2 AND uploaded_by = $3", file_id, caller.workspace_id, caller.member_id)
    if taken:
        raise Problem(409, "/problems/file-attached", "That file already belongs to another item")
    raise Problem(400, "/problems/validation", "fileId must be a file you uploaded")


async def delete_rows(conn: asyncpg.Connection, caller: Caller, file_ids: list[str | None]) -> list[str]:
    """Inside an item's transaction: delete the rows of the files it lets go
    of. Returns the ids whose bytes delete_objects removes after the commit."""
    ids = [f for f in file_ids if f]
    if ids:
        await conn.execute("DELETE FROM files WHERE workspace_id = $1 AND id = ANY($2::text[])", caller.workspace_id, ids)
    return ids


async def delete_objects(store: FileStore | None, ids: list[str]) -> None:
    for file_id in ids:
        if store is not None:
            await store.delete(file_id)


async def refs(conn: asyncpg.Connection, caller: Caller, ids: list[str | None]) -> dict[str, dict[str, Any]]:
    """FileRefs for files of items the caller has already been shown."""
    wanted = [i for i in ids if i]
    rows = await conn.fetch("SELECT * FROM files WHERE workspace_id = $1 AND id = ANY($2::text[])", caller.workspace_id, wanted)
    return {r["id"]: file_ref(r) for r in rows}
