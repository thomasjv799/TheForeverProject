"""Upload links (#20): for files too big for a tool argument, an MCP client
gets a single-use link to an upload page, good for fifteen minutes. The
member opens it, picks a file, and it is stored as theirs, tagged with the
client, exactly as a base64 upload would be (files.upload). The client then
asks for the result by the link's public id.

The link's secret is in the URL and stored only as a hash; the public id
tells nobody how to upload.
"""

import secrets
from datetime import timedelta
from typing import Any

import asyncpg

from forever_api import files
from forever_api.access import may_upload
from forever_api.ids import ist, new_id
from forever_api.membership import Caller, Via, caller_for
from forever_api.oauth import hash_secret
from forever_api.problems import forbidden
from forever_api.storage import FileStore

LINK_LIFETIME = timedelta(minutes=15)


async def create_link(conn: asyncpg.Connection, caller: Caller, origin: str) -> dict[str, Any]:
    assert caller.via is not None
    secret, public_id = secrets.token_urlsafe(32), new_id()
    row = await conn.fetchrow(
        "INSERT INTO upload_links (id, public_id, grant_id, expires_at) VALUES ($1, $2, $3, now() + $4) RETURNING expires_at",
        hash_secret(secret), public_id, caller.via.grant_id, LINK_LIFETIME,
    )
    assert row is not None
    return {"linkId": public_id, "url": f"{origin}/upload/{secret}", "expiresAt": ist(row["expires_at"])}


async def link_status(conn: asyncpg.Connection, caller: Caller, public_id: str) -> dict[str, Any] | None:
    """None if this connection made no such link."""
    assert caller.via is not None
    row = await conn.fetchrow(
        "SELECT l.*, l.expires_at < now() AS expired, f.id AS fid, f.name, f.size, f.content_type FROM upload_links l"
        " LEFT JOIN files f ON f.id = l.file_id WHERE l.public_id = $1 AND l.grant_id = $2",
        public_id, caller.via.grant_id,
    )
    if row is None:
        return None
    if row["fid"] is not None:
        return {"status": "uploaded", "file": files.file_ref({**dict(row), "id": row["fid"]})}
    return {"status": "expired" if row["expired"] or row["used_at"] is not None else "waiting"}


async def _link_caller(conn: asyncpg.Connection, secret: str, live: bool) -> Caller | None:
    """The member a link uploads as, tagged with its client; None if the link
    is unknown (or, with live, used or expired) or its member is gone."""
    row = await conn.fetchrow(
        "SELECT g.id, g.user_id, g.client_name FROM upload_links l JOIN mcp_grants g ON g.id = l.grant_id"
        f" WHERE l.id = $1{' AND l.used_at IS NULL AND l.expires_at > now()' if live else ''}",
        hash_secret(secret),
    )
    caller = await caller_for(conn, row["user_id"]) if row is not None else None
    if row is None or caller is None:
        return None
    return Caller(caller.user_id, caller.member_id, caller.workspace_id, caller.role, Via(row["client_name"], row["id"]))


async def open_link(conn: asyncpg.Connection, secret: str) -> Caller | None:
    """Whether the upload page may show its form."""
    return await _link_caller(conn, secret, live=True)


async def use_link(conn: asyncpg.Connection, store: FileStore, secret: str, name: str, content_type: str, data: bytes) -> dict[str, Any] | None:
    """Store the file and spend the link; None if the link can't be used. A
    refused file (wrong type, too big) leaves the link unspent."""
    async with conn.transaction():
        spent = await conn.fetchval(
            "UPDATE upload_links SET used_at = now() WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING id",
            hash_secret(secret),
        )
        caller = await _link_caller(conn, secret, live=False) if spent else None
        if caller is None:
            return None
        if not may_upload(caller.role):
            raise forbidden()
        ref = await files.upload(conn, store, caller, name, content_type, data)
        await conn.execute("UPDATE upload_links SET file_id = $2 WHERE id = $1", hash_secret(secret), ref["id"])
    return ref
