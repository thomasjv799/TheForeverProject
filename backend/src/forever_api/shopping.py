"""Shopping (#14): outfits, jewellery and gifts with a stage, a photo, a
receipt, and dates for trials and rentals. An item can be hidden from one
partner until a day (a surprise): access.shopping_visible leaves it, and its
files, out for them. Only who added an item makes it a surprise.
"""

from typing import Any

import asyncpg

from forever_api import activity, files
from forever_api.access import may_hide_shopping_item, shopping_visible
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden
from forever_api.rows import insert_row, update_row
from forever_api.storage import FileStore

ITEM_FIELDS = {
    "title": "title", "list": "list", "forMember": "for_member", "functionId": "function_id", "price": "price",
    "stage": "stage", "store": "store", "tint": "tint", "receiptAmount": "receipt_amount",
    "hiddenFrom": "hidden_from", "hiddenUntil": "hidden_until", "pickupDate": "pickup_date", "trialDate": "trial_date",
    "rentalPickup": "rental_pickup", "rentalReturn": "rental_return", "rentalDeposit": "rental_deposit",
}
# Wire field -> (what the file is to the item, the item's column for it).
_FILE_FIELDS: dict[str, tuple[files.OwnerType, str]] = {
    "photoFileId": ("shopping_photo", "photo_file_id"),
    "receiptFileId": ("shopping_receipt", "receipt_file_id"),
}
_OPTIONAL = ("forMember", "functionId", "store", "tint", "hiddenFrom", "hiddenUntil", "pickupDate", "trialDate")


def _json(row: asyncpg.Record, refs: dict[str, dict[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row["id"], "title": row["title"], "list": row["list"], "price": row["price"], "stage": row["stage"],
        "createdBy": row["created_by"], "photo": refs.get(row["photo_file_id"] or ""),
        "receipt": ({"file": refs[row["receipt_file_id"]], **({"amount": row["receipt_amount"]} if row["receipt_amount"] is not None else {})}
                    if row["receipt_file_id"] in refs else None),
        "rental": ({"pickup": row["rental_pickup"].isoformat(), "return": row["rental_return"].isoformat(),
                    **({"deposit": row["rental_deposit"]} if row["rental_deposit"] is not None else {})}
                   if row["rental_pickup"] is not None else None),
    }
    for wire in _OPTIONAL:
        value = row[ITEM_FIELDS[wire]]
        if value is not None:
            out[wire] = value.isoformat() if hasattr(value, "isoformat") else value
    return out


def _sql(caller: Caller) -> str:
    return f"SELECT s.* FROM shopping_items s WHERE {shopping_visible(caller.role)}"


async def _with_files(conn: asyncpg.Connection, caller: Caller, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    refs = await files.refs(conn, caller, [r["photo_file_id"] for r in rows] + [r["receipt_file_id"] for r in rows])
    return [_json(r, refs) for r in rows]


async def list_items(conn: asyncpg.Connection, caller: Caller, stage: str | None, list_: str | None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"{_sql(caller)} AND ($3::text IS NULL OR s.stage = $3) AND ($4::text IS NULL OR s.list = $4) ORDER BY s.list, s.created_at, s.id",
        caller.workspace_id, caller.member_id, stage, list_,
    )
    return await _with_files(conn, caller, list(rows))


async def _item(conn: asyncpg.Connection, caller: Caller, item_id: str, lock: bool = False) -> asyncpg.Record | None:
    return await conn.fetchrow(f"{_sql(caller)} AND s.id = $3" + (" FOR UPDATE" if lock else ""), caller.workspace_id, caller.member_id, item_id)


async def get_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> dict[str, Any] | None:
    row = await _item(conn, caller, item_id)
    return (await _with_files(conn, caller, [row]))[0] if row is not None else None


async def _check_refs(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any], created_by: str) -> None:
    if "hiddenFrom" in fields and not may_hide_shopping_item(caller.member_id, created_by, fields["hiddenFrom"]):
        if fields["hiddenFrom"] == caller.member_id:
            raise Problem(400, "/problems/validation", "An item can't be hidden from yourself")
        raise forbidden()
    if fields.get("functionId") is not None and await conn.fetchval(
        "SELECT 1 FROM functions WHERE workspace_id = $1 AND id = $2", caller.workspace_id, fields["functionId"]) is None:
        raise Problem(400, "/problems/validation", "functionId must be one of this wedding's functions")
    if fields.get("hiddenFrom") is not None and await conn.fetchval(
        "SELECT 1 FROM members WHERE workspace_id = $1 AND id = $2 AND role = 'partner'", caller.workspace_id, fields["hiddenFrom"]) is None:
        raise Problem(400, "/problems/validation", "hiddenFrom must be a partner")


async def _saved(conn: asyncpg.Connection, caller: Caller, item_id: str) -> dict[str, Any]:
    """The item its writer just saved (never hidden from them)."""
    row = await _item(conn, caller, item_id)
    assert row is not None
    return (await _with_files(conn, caller, [row]))[0]


async def _set_file(conn: asyncpg.Connection, caller: Caller, item_id: str, wire: str, file_id: str | None) -> None:
    owner_type, column = _FILE_FIELDS[wire]
    if file_id:
        await files.attach(conn, caller, file_id, owner_type, item_id)
    await conn.execute(f"UPDATE shopping_items SET {column} = $2 WHERE id = $1", item_id, file_id)


async def create_item(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    file_ids = {k: fields.pop(k) for k in list(_FILE_FIELDS) if k in fields}
    item_id = new_id()
    async with conn.transaction():
        await _check_refs(conn, caller, fields, created_by=caller.member_id)
        await insert_row(conn, "shopping_items", ITEM_FIELDS, {"id": item_id, "workspace_id": caller.workspace_id, "created_by": caller.member_id}, fields)
        for wire, file_id in file_ids.items():
            if file_id:
                await _set_file(conn, caller, item_id, wire, file_id)
        await activity.record(conn, caller, "created", "shopping_item", item_id, fields["title"])
    return await _saved(conn, caller, item_id)


async def update_item(conn: asyncpg.Connection, store: FileStore | None, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """A new photo or receipt replaces the old one, whose file is deleted."""
    file_ids = {k: fields.pop(k) for k in list(_FILE_FIELDS) if k in fields}
    async with conn.transaction():
        row = await _item(conn, caller, item_id, lock=True)
        if row is None:
            return None
        await _check_refs(conn, caller, fields, created_by=row["created_by"])
        if fields:
            await update_row(conn, "shopping_items", ITEM_FIELDS, item_id, fields)
        replaced: list[str | None] = []
        for wire, file_id in file_ids.items():
            old = row[_FILE_FIELDS[wire][1]]
            if file_id != old:
                await _set_file(conn, caller, item_id, wire, file_id)
                replaced.append(old)
        title = fields.get("title", row["title"])
        if "stage" in fields and fields["stage"] != row["stage"]:
            await activity.record(conn, caller, "moved", "shopping_item", item_id, title, "stage", row["stage"], fields["stage"])
        elif fields or file_ids:
            await activity.record(conn, caller, "updated", "shopping_item", item_id, title)
        gone = await files.delete_rows(conn, caller, replaced)
    await files.delete_objects(store, gone)
    return await _saved(conn, caller, item_id)


async def delete_item(conn: asyncpg.Connection, store: FileStore, caller: Caller, item_id: str) -> bool:
    async with conn.transaction():
        row = await _item(conn, caller, item_id, lock=True)
        if row is None:
            return False
        await conn.execute("DELETE FROM shopping_items WHERE id = $1", item_id)
        gone = await files.delete_rows(conn, caller, [row["photo_file_id"], row["receipt_file_id"]])
    await files.delete_objects(store, gone)
    return True
