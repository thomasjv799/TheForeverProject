"""The documents vault (#14): named, foldered files, shared by both partners
or private to their owner (access.documents_visible). Only the owner renames,
moves or deletes a document; deleting it deletes its file.
"""

from typing import Any

import asyncpg

from forever_api import activity, files
from forever_api.access import documents_visible, may_change_document
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden
from forever_api.rows import update_row
from forever_api.storage import FileStore

DOCUMENT_FIELDS = {"name": "name", "folder": "folder", "visibility": "visibility"}

_DOCUMENTS = """
SELECT d.*, f.name AS file_name, f.size AS file_size, f.content_type AS file_content_type
  FROM documents d JOIN files f ON f.id = d.file_id WHERE {visible}"""


def _json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"], "name": row["name"], "folder": row["folder"], "visibility": row["visibility"],
        "owner": row["owner_id"], "added": row["added"].isoformat(),
        "file": files.file_ref({"id": row["file_id"], "name": row["file_name"], "size": row["file_size"], "content_type": row["file_content_type"]}),
    }


def _sql(caller: Caller) -> str:
    return _DOCUMENTS.format(visible=documents_visible(caller.role))


async def list_documents(conn: asyncpg.Connection, caller: Caller, folder: str | None) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"{_sql(caller)} AND ($3::text IS NULL OR d.folder = $3) ORDER BY d.added DESC, d.name, d.id",
                            caller.workspace_id, caller.member_id, folder)
    return [_json(r) for r in rows]


async def _document(conn: asyncpg.Connection, caller: Caller, document_id: str, lock: bool = False) -> asyncpg.Record | None:
    return await conn.fetchrow(f"{_sql(caller)} AND d.id = $3" + (" FOR UPDATE OF d" if lock else ""),
                               caller.workspace_id, caller.member_id, document_id)


async def create_document(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    file_id = fields.pop("fileId", None)
    if not file_id:
        raise Problem(400, "/problems/validation", "A document needs fileId: upload the file first")
    document_id = new_id()
    async with conn.transaction():
        await files.attach(conn, caller, file_id, "document", document_id)
        await conn.execute(
            "INSERT INTO documents (id, workspace_id, name, folder, file_id, owner_id, visibility) VALUES ($1, $2, $3, $4, $5, $6, $7)",
            document_id, caller.workspace_id, fields["name"], fields["folder"], file_id, caller.member_id, fields["visibility"],
        )
        await activity.record(conn, caller, "created", "document", document_id, fields["name"])
    made = await _document(conn, caller, document_id)
    assert made is not None
    return _json(made)


async def update_document(conn: asyncpg.Connection, caller: Caller, document_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        row = await _document(conn, caller, document_id, lock=True)
        if row is None:
            return None
        if not may_change_document(caller.member_id, row["owner_id"]):
            raise forbidden()
        if fields:
            await update_row(conn, "documents", DOCUMENT_FIELDS, document_id, fields)
    changed = await _document(conn, caller, document_id)
    assert changed is not None
    return _json(changed)


async def delete_document(conn: asyncpg.Connection, store: FileStore, caller: Caller, document_id: str) -> bool:
    async with conn.transaction():
        row = await _document(conn, caller, document_id, lock=True)
        if row is None:
            return False
        if not may_change_document(caller.member_id, row["owner_id"]):
            raise forbidden()
        await conn.execute("DELETE FROM documents WHERE id = $1", document_id)
        gone = await files.delete_rows(conn, caller, [row["file_id"]])
    await files.delete_objects(store, gone)
    return True
