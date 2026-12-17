"""Upload links (#20): for files too big for a tool argument, an MCP client
gets a single-use link to an upload page, good for fifteen minutes. The
member opens it, picks a file, and it is stored as theirs, tagged with the
client, exactly as a base64 upload would be (files.upload). The client then
asks for the result by the link's public id.

A link can be for one item (a target): a shopping item's photo or receipt,
a memory's photo, or a new document. The client's member must be able to
change that item when the link is made, and again when the file arrives; the
file then goes to the item through the same domain functions as the app's
own attach. If it can't (the item went, or the member's role changed), the
file stays an unattached upload and get_upload says why.

The link's secret is in the URL and stored only as a hash; the public id
tells nobody how to upload.
"""

import dataclasses
import json
import secrets
from datetime import timedelta
from typing import Any, Literal

import asyncpg

from forever_api import documents, files, journey, shopping
from forever_api.access import may_edit, may_upload
from forever_api.ids import ist, new_id
from forever_api.membership import Caller, Via, caller_for
from forever_api.oauth import hash_secret
from forever_api.problems import Problem, forbidden, not_found
from forever_api.storage import FileStore

LINK_LIFETIME = timedelta(minutes=15)

TargetKind = Literal["document", "shopping_photo", "shopping_receipt", "memory_photo"]
_AREA: dict[str, str] = {"document": "documents", "shopping_photo": "shopping", "shopping_receipt": "shopping", "memory_photo": "journey"}


async def check_target(conn: asyncpg.Connection, caller: Caller, target: dict[str, Any]) -> str:
    """What the upload page says the file is for; 403 if the caller may not
    change that area, 404 if they can't see the item."""
    kind = target["kind"]
    if not may_edit(caller.role, _AREA[kind]):
        raise forbidden()
    if kind == "document":
        return f"A new document, {target['name']}, in {target['folder']}"
    if kind == "memory_photo":
        memory = await journey.get_memory(conn, caller, target["itemId"])
        if memory is None:
            raise not_found()
        return f"The photo for the memory {memory['title']}"
    item = await shopping.get_item(conn, caller, target["itemId"])
    if item is None:
        raise not_found()
    return f"The {'photo' if kind == 'shopping_photo' else 'receipt'} for {item['title']}"


async def _attach(conn: asyncpg.Connection, store: FileStore, caller: Caller, target: dict[str, Any], file_id: str) -> None:
    """The uploaded file goes to the link's item, as the app would put it there."""
    await check_target(conn, caller, target)
    kind = target["kind"]
    if kind == "document":
        await documents.create_document(conn, caller, {
            "name": target["name"], "folder": target["folder"], "visibility": target.get("visibility", "shared"), "fileId": file_id,
        })
        return
    if kind == "memory_photo":
        done = await journey.update_memory(conn, store, caller, target["itemId"], {"photoFileId": file_id})
    else:
        field = "photoFileId" if kind == "shopping_photo" else "receiptFileId"
        done = await shopping.update_item(conn, store, caller, target["itemId"], {field: file_id})
    if done is None:
        raise not_found()


async def create_link(conn: asyncpg.Connection, caller: Caller, origin: str, target: dict[str, Any] | None = None) -> dict[str, Any]:
    """`target` ({kind, itemId} or a new document's {kind, name, folder, visibility}) is checked now, and again on upload."""
    assert caller.via is not None
    if target is not None:
        target = {**target, "label": await check_target(conn, caller, target)}
    secret, public_id = secrets.token_urlsafe(32), new_id()
    row = await conn.fetchrow(
        "INSERT INTO upload_links (id, public_id, grant_id, expires_at, target) VALUES ($1, $2, $3, now() + $4, $5::jsonb) RETURNING expires_at",
        hash_secret(secret), public_id, caller.via.grant_id, LINK_LIFETIME, json.dumps(target) if target else None,
    )
    assert row is not None
    out = {"linkId": public_id, "url": f"{origin}/upload/{secret}", "expiresAt": ist(row["expires_at"])}
    if target is not None:
        out["for"] = target["label"]
    return out


async def link_status(conn: asyncpg.Connection, caller: Caller, public_id: str) -> dict[str, Any] | None:
    """None if this connection made no such link."""
    assert caller.via is not None
    row = await conn.fetchrow(
        "SELECT l.*, l.expires_at < now() AS expired, f.id AS fid, f.name, f.size, f.content_type, f.owner_type, f.owner_id"
        " FROM upload_links l"
        " LEFT JOIN files f ON f.id = l.file_id WHERE l.public_id = $1 AND l.grant_id = $2",
        public_id, caller.via.grant_id,
    )
    if row is None:
        return None
    out: dict[str, Any] = {}
    if row["target"] is not None:
        out["for"] = json.loads(row["target"])["label"]
    if row["fid"] is not None:
        out.update(status="uploaded", file=files.file_ref({**dict(row), "id": row["fid"]}))
        if row["owner_type"] is not None:
            out["attachedTo"] = {"type": row["owner_type"], "id": row["owner_id"]}
        if row["attach_error"] is not None:
            out["attachError"] = row["attach_error"]
        return out
    return {**out, "status": "expired" if row["expired"] or row["used_at"] is not None else "waiting"}


@dataclasses.dataclass(frozen=True)
class Link:
    caller: Caller
    target: dict[str, Any] | None

    @property
    def label(self) -> str | None:
        return self.target["label"] if self.target else None


async def _link(conn: asyncpg.Connection, secret: str, live: bool) -> Link | None:
    """The member a link uploads as, tagged with its client, and what for; None
    if the link is unknown (or, with live, used or expired) or its member is gone."""
    row = await conn.fetchrow(
        "SELECT g.id, g.user_id, g.client_name, l.target FROM upload_links l JOIN mcp_grants g ON g.id = l.grant_id"
        f" WHERE l.id = $1{' AND l.used_at IS NULL AND l.expires_at > now()' if live else ''}",
        hash_secret(secret),
    )
    caller = await caller_for(conn, row["user_id"]) if row is not None else None
    if row is None or caller is None:
        return None
    target = json.loads(row["target"]) if row["target"] is not None else None
    return Link(dataclasses.replace(caller, via=Via(row["client_name"], row["id"])), target)


async def open_link(conn: asyncpg.Connection, secret: str) -> Link | None:
    """Whether the upload page may show its form, and what it says the file is for."""
    return await _link(conn, secret, live=True)


@dataclasses.dataclass(frozen=True)
class Uploaded:
    file: dict[str, Any]
    label: str | None
    attach_error: str | None


async def use_link(conn: asyncpg.Connection, store: FileStore, secret: str, name: str, content_type: str, data: bytes) -> Uploaded | None:
    """Store the file, spend the link, and give the file to the link's item;
    None if the link can't be used. A refused file (wrong type, too big)
    leaves the link unspent; a file its item can't take is kept, unattached."""
    async with conn.transaction():
        spent = await conn.fetchval(
            "UPDATE upload_links SET used_at = now() WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING id",
            hash_secret(secret),
        )
        link = await _link(conn, secret, live=False) if spent else None
        if link is None:
            return None
        if not may_upload(link.caller.role):
            raise forbidden()
        ref = await files.upload(conn, store, link.caller, name, content_type, data)
        await conn.execute("UPDATE upload_links SET file_id = $2 WHERE id = $1", hash_secret(secret), ref["id"])
    error = None
    if link.target is not None:
        try:
            async with conn.transaction():
                await _attach(conn, store, link.caller, link.target, ref["id"])
        except Problem as e:
            error = {403: "Your role can no longer change this", 404: "The item is gone, or you can no longer see it"}.get(e.status, e.title)
            await conn.execute("UPDATE upload_links SET attach_error = $2 WHERE id = $1", hash_secret(secret), error)
    return Uploaded(ref, link.label, error)
