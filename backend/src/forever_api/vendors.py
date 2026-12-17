"""Vendors (#13): vendors, their functions and payment instalments, with paid
and balance computed here, and the summary of booked vendors by category.

Only partners reach this module (docs/access.md, Vendors and vendor payments:
coordinators and helpers get none); routes.py refuses everyone else. Rows are
found through the caller's workspace, so another wedding's vendor is a 404.
"""

from collections import defaultdict
from typing import Any

import asyncpg

from forever_api import activity
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem
from forever_api.rows import insert_row, update_row

VENDOR_FIELDS = {
    "name": "name", "category": "category", "status": "status", "quote": "quote", "rating": "rating",
    "contact": "contact", "phone": "phone", "instagram": "instagram", "nextStep": "next_step", "note": "note",
    "inclusions": "inclusions", "deliverables": "deliverables",
}
PAYMENT_FIELDS = {"instalment": "instalment", "amount": "amount", "due": "due", "paidOn": "paid_on"}


def _payment_json(row: asyncpg.Record, vendor_name: str) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row["id"], "vendorId": row["vendor_id"], "vendor": vendor_name, "amount": row["amount"],
        "due": row["due"].isoformat(), "paidOn": row["paid_on"].isoformat() if row["paid_on"] else None,
    }
    if row["instalment"] is not None:
        out["instalment"] = row["instalment"]
    return out


def _vendor_json(row: asyncpg.Record, functions: list[str], payments: list[asyncpg.Record]) -> dict[str, Any]:
    out: dict[str, Any] = {"id": row["id"], "functionIds": functions}
    for wire, column in VENDOR_FIELDS.items():
        if row[column] is not None:
            out[wire] = row[column]
    paid = sum(p["amount"] for p in payments if p["paid_on"] is not None)
    out["paid"], out["balance"] = paid, row["quote"] - paid
    out["payments"] = [_payment_json(p, row["name"]) for p in payments]
    return out


async def _shape(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    ids = [r["id"] for r in rows]
    functions: dict[str, list[str]] = defaultdict(list)
    for r in await conn.fetch(
        "SELECT vf.vendor_id, vf.function_id FROM vendor_functions vf JOIN functions f ON f.id = vf.function_id"
        " WHERE vf.vendor_id = ANY($1::text[]) ORDER BY f.date, f.id", ids,
    ):
        functions[r["vendor_id"]].append(r["function_id"])
    payments: dict[str, list[asyncpg.Record]] = defaultdict(list)
    for r in await conn.fetch("SELECT * FROM vendor_payments WHERE vendor_id = ANY($1::text[]) ORDER BY due, id", ids):
        payments[r["vendor_id"]].append(r)
    return [_vendor_json(r, functions[r["id"]], payments[r["id"]]) for r in rows]


async def list_vendors(conn: asyncpg.Connection, caller: Caller, status: str | None, category: str | None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        "SELECT * FROM vendors WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2)"
        " AND ($3::text IS NULL OR category = $3) ORDER BY category, name, id",
        caller.workspace_id, status, category,
    )
    return await _shape(conn, list(rows))


async def _vendor_row(conn: asyncpg.Connection, caller: Caller, vendor_id: str, lock: bool = False) -> asyncpg.Record | None:
    """The caller's wedding's vendor; `lock` holds it for a write in this transaction."""
    return await conn.fetchrow(
        "SELECT * FROM vendors WHERE workspace_id = $1 AND id = $2" + (" FOR UPDATE" if lock else ""), caller.workspace_id, vendor_id,
    )


async def get_vendor(conn: asyncpg.Connection, caller: Caller, vendor_id: str) -> dict[str, Any] | None:
    row = await _vendor_row(conn, caller, vendor_id)
    return (await _shape(conn, [row]))[0] if row is not None else None


async def _set_functions(conn: asyncpg.Connection, caller: Caller, vendor_id: str, function_ids: list[str]) -> None:
    ids = list(dict.fromkeys(function_ids))
    known = await conn.fetchval("SELECT count(*) FROM functions WHERE workspace_id = $1 AND id = ANY($2::text[])", caller.workspace_id, ids)
    if known != len(ids):
        raise Problem(400, "/problems/validation", "functionIds must be this wedding's functions")
    await conn.execute("DELETE FROM vendor_functions WHERE vendor_id = $1", vendor_id)
    await conn.executemany("INSERT INTO vendor_functions (vendor_id, function_id) VALUES ($1, $2)", [(vendor_id, f) for f in ids])


async def create_vendor(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    function_ids = fields.pop("functionIds", None) or []
    async with conn.transaction():
        made = await insert_row(conn, "vendors", VENDOR_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields)
        await _set_functions(conn, caller, made["id"], function_ids)
        await activity.record(conn, caller, "created", "vendor", made["id"], made["name"])
    vendor = await get_vendor(conn, caller, made["id"])
    assert vendor is not None
    return vendor


async def update_vendor(conn: asyncpg.Connection, caller: Caller, vendor_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    function_ids = fields.pop("functionIds", None)
    async with conn.transaction():
        before = await _vendor_row(conn, caller, vendor_id, lock=True)
        if before is None:
            return None
        if fields:
            await update_row(conn, "vendors", VENDOR_FIELDS, vendor_id, fields)
        if function_ids is not None:
            await _set_functions(conn, caller, vendor_id, function_ids)
        name = fields.get("name", before["name"])
        if "status" in fields and fields["status"] != before["status"]:
            await activity.record(conn, caller, "moved", "vendor", vendor_id, name, "status", before["status"], fields["status"])
        elif fields or function_ids is not None:
            await activity.record(conn, caller, "updated", "vendor", vendor_id, name)
    return await get_vendor(conn, caller, vendor_id)


async def delete_vendor(conn: asyncpg.Connection, caller: Caller, vendor_id: str) -> bool:
    """Its payments and function links go with it (foreign keys cascade)."""
    gone = await conn.fetchval("DELETE FROM vendors WHERE workspace_id = $1 AND id = $2 RETURNING id", caller.workspace_id, vendor_id)
    return gone is not None


async def create_payment(conn: asyncpg.Connection, caller: Caller, vendor_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        vendor = await _vendor_row(conn, caller, vendor_id, lock=True)
        if vendor is None:
            return None
        made = await insert_row(conn, "vendor_payments", PAYMENT_FIELDS, {"id": new_id(), "vendor_id": vendor_id}, fields)
        await activity.record(conn, caller, "created", "vendor_payment", made["id"], vendor["name"], "amount", None, fields.get("amount"))
    return _payment_json(made, vendor["name"])


_PAYMENT = """
SELECT p.*, v.name AS vendor_name FROM vendor_payments p JOIN vendors v ON v.id = p.vendor_id
 WHERE v.workspace_id = $1 AND p.id = $2"""


async def update_payment(conn: asyncpg.Connection, caller: Caller, payment_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        before = await conn.fetchrow(_PAYMENT + " FOR UPDATE OF p", caller.workspace_id, payment_id)
        if before is None:
            return None
        if fields:
            await update_row(conn, "vendor_payments", PAYMENT_FIELDS, payment_id, fields)
        if "paidOn" in fields and (fields["paidOn"] is None) != (before["paid_on"] is None):
            verb = "paid" if fields["paidOn"] is not None else "unpaid"
            await activity.record(conn, caller, verb, "vendor_payment", payment_id, before["vendor_name"], "amount", None, before["amount"])
        elif fields:
            await activity.record(conn, caller, "updated", "vendor_payment", payment_id, before["vendor_name"])
        row = await conn.fetchrow(_PAYMENT, caller.workspace_id, payment_id)
    assert row is not None
    return _payment_json(row, row["vendor_name"])


async def delete_payment(conn: asyncpg.Connection, caller: Caller, payment_id: str) -> bool:
    gone = await conn.fetchval(
        "DELETE FROM vendor_payments p USING vendors v WHERE v.id = p.vendor_id AND v.workspace_id = $1 AND p.id = $2 RETURNING p.id",
        caller.workspace_id, payment_id,
    )
    return gone is not None


async def summary(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    """Booked vendors only: their quotes, what's been paid and what's left, by category."""
    rows = await conn.fetch(
        """SELECT v.category, sum(v.quote) AS booked,
                  coalesce(sum((SELECT sum(p.amount) FROM vendor_payments p WHERE p.vendor_id = v.id AND p.paid_on IS NOT NULL)), 0) AS paid
             FROM vendors v WHERE v.workspace_id = $1 AND v.status = 'booked'
            GROUP BY v.category ORDER BY v.category""",
        caller.workspace_id,
    )
    categories = [{"category": r["category"], "booked": r["booked"], "paid": r["paid"], "balance": r["booked"] - r["paid"]} for r in rows]
    booked, paid = sum(c["booked"] for c in categories), sum(c["paid"] for c in categories)
    return {"categories": categories, "totals": {"booked": booked, "paid": paid, "balance": booked - paid}}
