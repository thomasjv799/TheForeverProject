"""The budget sheet on the Sheets template (#10), and Sources with their
Contributions (#34).

The sheet is the partners' alone (the routes check that); sources and
contributions are scoped by side through access.py. Every lookup is inside the caller's
workspace, so another workspace's ids are simply not found. Totals are
computed here, once, so every variant shows the same numbers.
"""

from typing import Any

import asyncpg

from forever_api import activity
from forever_api.access import contributions_visible, may_add_or_remove_sources, may_change_contributions, sources_visible
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden
from forever_api.rows import insert_row, update_row

TEMPLATE_COLUMNS = [("amount", "Amount"), ("spent", "Amount spent"), ("total", "Total"), ("note", "Notes"), ("source", "Source")]

CATEGORY_FIELDS = {"name": "name", "budget": "budget", "total": "total", "totalNote": "total_note", "note": "note", "position": "position",
                   "ownerId": "owner_id"}
ITEM_FIELDS = {"categoryId": "category_id", "name": "name", "amount": "amount", "total": "total", "position": "position"}
PAYMENT_FIELDS = {"spent": "spent", "date": "date", "note": "note", "sourceId": "source_id"}

_CATEGORY = "SELECT c.* FROM budget_categories c WHERE c.workspace_id = $1 AND c.id = $2"
_ITEM = "SELECT i.* FROM budget_items i JOIN budget_categories c ON c.id = i.category_id WHERE c.workspace_id = $1 AND i.id = $2"
_PAYMENT = (
    "SELECT p.* FROM payments p JOIN budget_items i ON i.id = p.item_id"
    " JOIN budget_categories c ON c.id = i.category_id WHERE c.workspace_id = $1 AND p.id = $2"
)


async def seed_columns(conn: asyncpg.Connection, workspace_id: str) -> None:
    """A new workspace's sheet starts with the template's five columns."""
    await conn.executemany(
        "INSERT INTO budget_columns (id, workspace_id, key, label, custom, position) VALUES ($1, $2, $3, $4, false, $5)",
        [(new_id(), workspace_id, key, label, i) for i, (key, label) in enumerate(TEMPLATE_COLUMNS)],
    )


# ── Shaping and totals ───────────────────────────────────────────────────────

def totals(budget: int, committed: int, spent: int) -> dict[str, int]:
    """A line's or the sheet's figures; `left` goes negative when overspent."""
    return {"budget": budget, "committed": committed, "spent": spent, "left": budget - spent}


def _payment_json(row: asyncpg.Record, custom: dict[str, str]) -> dict[str, Any]:
    return {
        "id": row["id"], "itemId": row["item_id"], "spent": row["spent"],
        "date": row["date"].isoformat() if row["date"] else None,
        "note": row["note"], "sourceId": row["source_id"], "custom": custom,
    }


def _item_json(row: asyncpg.Record, payments: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": row["id"], "categoryId": row["category_id"], "name": row["name"], "amount": row["amount"],
        "total": row["total"], "position": row["position"], "payments": payments,
        "spent": sum(p["spent"] for p in payments),
    }


def _category_json(row: asyncpg.Record, items: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": row["id"], "name": row["name"], "budget": row["budget"], "total": row["total"],
        "totalNote": row["total_note"], "note": row["note"], "position": row["position"], "ownerId": row["owner_id"], "items": items,
        "totals": totals(row["budget"], sum(i["amount"] for i in items), sum(i["spent"] for i in items)),
    }


async def _custom_values(conn: asyncpg.Connection, payment_ids: list[str]) -> dict[str, dict[str, str]]:
    rows = await conn.fetch(
        "SELECT v.payment_id, b.key, v.value FROM payment_custom_values v JOIN budget_columns b ON b.id = v.column_id"
        " WHERE v.payment_id = ANY($1::text[])", payment_ids,
    )
    found: dict[str, dict[str, str]] = {}
    for r in rows:
        found.setdefault(r["payment_id"], {})[r["key"]] = r["value"]
    return found


async def _payments_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    custom = await _custom_values(conn, [r["id"] for r in rows])
    return [_payment_json(r, custom.get(r["id"], {})) for r in rows]


async def _items_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    payments = await _payments_json(conn, list(await conn.fetch(
        "SELECT * FROM payments WHERE item_id = ANY($1::text[]) ORDER BY date NULLS LAST, created_at, id",
        [r["id"] for r in rows],
    )))
    return [_item_json(r, [p for p in payments if p["itemId"] == r["id"]]) for r in rows]


async def _categories_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    items = await _items_json(conn, list(await conn.fetch(
        "SELECT * FROM budget_items WHERE category_id = ANY($1::text[]) ORDER BY position, created_at, id",
        [r["id"] for r in rows],
    )))
    return [_category_json(r, [i for i in items if i["categoryId"] == r["id"]]) for r in rows]


async def get_budget(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    categories = await _categories_json(conn, list(await conn.fetch(
        "SELECT * FROM budget_categories WHERE workspace_id = $1 ORDER BY position, created_at, id", caller.workspace_id
    )))
    contributions = await list_contributions(conn, caller)
    return {
        "categories": categories,
        "columns": await list_columns(conn, caller),
        "sources": await list_sources(conn, caller),
        "contributions": contributions,
        "totals": {
            **totals(*(sum(c["totals"][k] for c in categories) for k in ("budget", "committed", "spent"))),
            "contributed": sum(c["amount"] or 0 for c in contributions),
        },
        "targets": await _targets(conn, caller, categories),
    }


# ── Targets (#35) ────────────────────────────────────────────────────────────

async def _targets(conn: asyncpg.Connection, caller: Caller, categories: list[dict[str, Any]]) -> dict[str, Any]:
    """The combined Target against every line's planned amount, and each
    partner's personal Target against the lines they own."""
    combined = await conn.fetchval("SELECT target FROM workspaces WHERE id = $1", caller.workspace_id)
    partners = await conn.fetch(
        "SELECT id, target FROM members WHERE workspace_id = $1 AND role = 'partner' ORDER BY joined_at, id", caller.workspace_id
    )
    return {
        "combined": {"target": combined, "planned": sum(c["budget"] for c in categories)},
        "partners": [
            {"memberId": p["id"], "target": p["target"],
             "planned": sum(c["budget"] for c in categories if c["ownerId"] == p["id"])}
            for p in partners
        ],
    }


async def get_targets(conn: asyncpg.Connection, caller: Caller) -> dict[str, Any]:
    rows = await conn.fetch("SELECT * FROM budget_categories WHERE workspace_id = $1", caller.workspace_id)
    return await _targets(conn, caller, [{"budget": r["budget"], "ownerId": r["owner_id"]} for r in rows])


async def update_targets(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    """`combined` is the workspace's; `personal` the calling partner's own."""
    if "combined" in fields:
        await conn.execute("UPDATE workspaces SET target = $2, updated_at = now() WHERE id = $1", caller.workspace_id, fields["combined"])
    if "personal" in fields:
        await conn.execute("UPDATE members SET target = $2, updated_at = now() WHERE id = $1", caller.member_id, fields["personal"])
    return await get_targets(conn, caller)


async def _require_owner(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> None:
    """An owner is a partner of this workspace, or null for a shared line."""
    owner = fields.get("ownerId")
    if owner is not None and await conn.fetchval(
        "SELECT true FROM members WHERE workspace_id = $1 AND id = $2 AND role = 'partner'", caller.workspace_id, owner
    ) is None:
        raise Problem(400, "/problems/validation", "ownerId must be a partner in this workspace")


# ── Writes ───────────────────────────────────────────────────────────────────

async def _next_position(conn: asyncpg.Connection, sql: str, parent: str) -> int:
    return await conn.fetchval(f"SELECT coalesce(max(position) + 1, 0) FROM ({sql}) x", parent) or 0


async def _category(conn: asyncpg.Connection, caller: Caller, category_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(_CATEGORY, caller.workspace_id, category_id)
    return (await _categories_json(conn, [row]))[0] if row else None


async def _item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(_ITEM, caller.workspace_id, item_id)
    return (await _items_json(conn, [row]))[0] if row else None


async def _payment(conn: asyncpg.Connection, caller: Caller, payment_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(_PAYMENT, caller.workspace_id, payment_id)
    return (await _payments_json(conn, [row]))[0] if row else None


async def create_category(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    await _require_owner(conn, caller, fields)
    if "position" not in fields:
        fields = {**fields, "position": await _next_position(
            conn, "SELECT position FROM budget_categories WHERE workspace_id = $1", caller.workspace_id)}
    made = (await insert_row(conn, "budget_categories", CATEGORY_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields))["id"]
    created = await _category(conn, caller, made)
    assert created is not None
    return created


async def update_category(conn: asyncpg.Connection, caller: Caller, category_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    if await conn.fetchrow(_CATEGORY, caller.workspace_id, category_id) is None:
        return None
    await _require_owner(conn, caller, fields)
    await update_row(conn, "budget_categories", CATEGORY_FIELDS, category_id, fields)
    return await _category(conn, caller, category_id)


async def delete_category(conn: asyncpg.Connection, caller: Caller, category_id: str) -> bool:
    """With its items and payments (cascade)."""
    return await conn.fetchval(
        "DELETE FROM budget_categories WHERE workspace_id = $1 AND id = $2 RETURNING true", caller.workspace_id, category_id
    ) is not None


async def _require_category(conn: asyncpg.Connection, caller: Caller, category_id: str) -> None:
    if await conn.fetchrow(_CATEGORY, caller.workspace_id, category_id) is None:
        raise Problem(400, "/problems/validation", "categoryId must be a budget line in this workspace")


async def create_item(conn: asyncpg.Connection, caller: Caller, category_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    if await conn.fetchrow(_CATEGORY, caller.workspace_id, category_id) is None:
        return None
    if "position" not in fields:
        fields = {**fields, "position": await _next_position(
            conn, "SELECT position FROM budget_items WHERE category_id = $1", category_id)}
    fields = {k: v for k, v in fields.items() if k != "categoryId"}
    made = (await insert_row(conn, "budget_items", ITEM_FIELDS, {"id": new_id(), "category_id": category_id}, fields))["id"]
    return await _item(conn, caller, made)


async def update_item(conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    if await conn.fetchrow(_ITEM, caller.workspace_id, item_id) is None:
        return None
    if "categoryId" in fields:
        await _require_category(conn, caller, fields["categoryId"])
    await update_row(conn, "budget_items", ITEM_FIELDS, item_id, fields)
    return await _item(conn, caller, item_id)


async def delete_item(conn: asyncpg.Connection, caller: Caller, item_id: str) -> bool:
    if await conn.fetchrow(_ITEM, caller.workspace_id, item_id) is None:
        return False
    await conn.execute("DELETE FROM budget_items WHERE id = $1", item_id)
    return True


async def _set_custom(conn: asyncpg.Connection, caller: Caller, payment_id: str, custom: dict[str, str]) -> None:
    """Merge values for custom columns, by key; an empty string clears one."""
    if not custom:
        return
    columns = dict(await conn.fetch(
        "SELECT key, id FROM budget_columns WHERE workspace_id = $1 AND custom AND key = ANY($2::text[])",
        caller.workspace_id, list(custom),
    ))
    unknown = sorted(set(custom) - set(columns))
    if unknown:
        raise Problem(400, "/problems/validation", f"No custom column with key {', '.join(unknown)}")
    for key, value in custom.items():
        if value == "":
            await conn.execute("DELETE FROM payment_custom_values WHERE payment_id = $1 AND column_id = $2", payment_id, columns[key])
        else:
            await conn.execute(
                "INSERT INTO payment_custom_values (payment_id, column_id, value) VALUES ($1, $2, $3)"
                " ON CONFLICT (payment_id, column_id) DO UPDATE SET value = excluded.value",
                payment_id, columns[key], value,
            )


async def _require_source(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> None:
    """A payment's or contribution's sourceId must be a source of this workspace."""
    source_id = fields.get("sourceId")
    if source_id is not None and await conn.fetchval(
        "SELECT true FROM sources WHERE workspace_id = $1 AND id = $2", caller.workspace_id, source_id
    ) is None:
        raise Problem(400, "/problems/validation", "sourceId must be a source in this workspace")


async def create_payment(conn: asyncpg.Connection, caller: Caller, item_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    custom = fields.pop("custom", None) or {}
    async with conn.transaction():
        item = await conn.fetchrow(_ITEM, caller.workspace_id, item_id)
        if item is None:
            return None
        await _require_source(conn, caller, fields)
        made = (await insert_row(conn, "payments", PAYMENT_FIELDS, {"id": new_id(), "item_id": item_id}, fields))["id"]
        await _set_custom(conn, caller, made, custom)
        await activity.record(conn, caller, "paid", "budget_payment", made, item["name"], "spent", None, fields.get("spent"))
    return await _payment(conn, caller, made)


async def update_payment(conn: asyncpg.Connection, caller: Caller, payment_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    custom = fields.pop("custom", None) or {}
    async with conn.transaction():
        if await conn.fetchrow(_PAYMENT, caller.workspace_id, payment_id) is None:
            return None
        await _require_source(conn, caller, fields)
        await update_row(conn, "payments", PAYMENT_FIELDS, payment_id, fields)
        await _set_custom(conn, caller, payment_id, custom)
    return await _payment(conn, caller, payment_id)


async def delete_payment(conn: asyncpg.Connection, caller: Caller, payment_id: str) -> bool:
    if await conn.fetchrow(_PAYMENT, caller.workspace_id, payment_id) is None:
        return False
    await conn.execute("DELETE FROM payments WHERE id = $1", payment_id)
    return True


# ── Columns ──────────────────────────────────────────────────────────────────

def _column_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"id": row["id"], "key": row["key"], "label": row["label"], "visible": row["visible"],
            "custom": row["custom"], "position": row["position"]}


async def list_columns(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        "SELECT * FROM budget_columns WHERE workspace_id = $1 ORDER BY position, created_at, id", caller.workspace_id
    )
    return [_column_json(r) for r in rows]


COLUMN_FIELDS = {"label": "label", "visible": "visible", "position": "position"}
_COLUMN = "SELECT * FROM budget_columns WHERE workspace_id = $1 AND id = $2"


async def create_column(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    """A custom column with a generated key, or, given a template `key`, that
    template column back (409 if it's already on the sheet)."""
    key = fields.pop("key", None)
    if "position" not in fields:
        fields = {**fields, "position": await _next_position(
            conn, "SELECT position FROM budget_columns WHERE workspace_id = $1", caller.workspace_id)}
    column_id = new_id()
    row = {"id": column_id, "workspace_id": caller.workspace_id,
           "key": key or f"c{column_id.replace('-', '')[-10:]}", "custom": key is None}
    try:
        await insert_row(conn, "budget_columns", COLUMN_FIELDS, row, fields)
    except asyncpg.UniqueViolationError as e:
        raise Problem(409, "/problems/column-exists", f"The {key} column is already on the sheet") from e
    found = await conn.fetchrow(_COLUMN, caller.workspace_id, column_id)
    assert found is not None
    return _column_json(found)


async def update_column(conn: asyncpg.Connection, caller: Caller, column_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Label, visibility and order; a column's key never changes."""
    if await conn.fetchrow(_COLUMN, caller.workspace_id, column_id) is None:
        return None
    await update_row(conn, "budget_columns", COLUMN_FIELDS, column_id, fields)
    found = await conn.fetchrow(_COLUMN, caller.workspace_id, column_id)
    assert found is not None
    return _column_json(found)


async def delete_column(conn: asyncpg.Connection, caller: Caller, column_id: str) -> bool:
    """A custom column goes with its values (cascade). A template column's
    values live on items and payments, so they stay for totals and its return."""
    return await conn.fetchval(
        "DELETE FROM budget_columns WHERE workspace_id = $1 AND id = $2 RETURNING true", caller.workspace_id, column_id
    ) is not None


# ── Sources ──────────────────────────────────────────────────────────────────

SEEDED_SOURCES = [("Couple", None), ("Bride's family", "bride"), ("Groom's family", "groom")]
SOURCE_FIELDS = {"name": "name", "position": "position"}


async def seed_sources(conn: asyncpg.Connection, workspace_id: str) -> None:
    """A new workspace starts with the couple and both families."""
    await conn.executemany(
        "INSERT INTO sources (id, workspace_id, name, side, position) VALUES ($1, $2, $3, $4, $5)",
        [(new_id(), workspace_id, name, side, i) for i, (name, side) in enumerate(SEEDED_SOURCES)],
    )


_SOURCES = (
    "SELECT s.*,"
    " (SELECT coalesce(sum(k.amount), 0)::bigint FROM contributions k WHERE k.source_id = s.id) AS pledged,"
    " (SELECT coalesce(sum(p.spent), 0)::bigint FROM payments p WHERE p.source_id = s.id) AS paid"
    " FROM sources s WHERE {visible}"
)


def _source_json(r: asyncpg.Record) -> dict[str, Any]:
    return {"id": r["id"], "name": r["name"], "position": r["position"], "side": r["side"],
            "totals": {"pledged": r["pledged"], "paid": r["paid"]}}


async def list_sources(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        _SOURCES.format(visible=sources_visible(caller.role)) + " ORDER BY s.position, s.created_at, s.id",
        caller.workspace_id, caller.member_id,
    )
    return [_source_json(r) for r in rows]


async def _visible_source(conn: asyncpg.Connection, caller: Caller, source_id: str) -> dict[str, Any] | None:
    row = await conn.fetchrow(
        _SOURCES.format(visible=sources_visible(caller.role)) + " AND s.id = $3",
        caller.workspace_id, caller.member_id, source_id,
    )
    return _source_json(row) if row else None


def _name_taken(name: object) -> Problem:
    return Problem(409, "/problems/source-exists", f"There is already a source called {name}")


async def create_source(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_add_or_remove_sources(caller.role):
        raise forbidden()
    if "position" not in fields:
        fields = {**fields, "position": await _next_position(
            conn, "SELECT position FROM sources WHERE workspace_id = $1", caller.workspace_id)}
    try:
        async with conn.transaction():
            made = (await insert_row(conn, "sources", SOURCE_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields))["id"]
    except asyncpg.UniqueViolationError as e:
        raise _name_taken(fields.get("name")) from e
    created = await _visible_source(conn, caller, made)
    assert created is not None
    return created


async def update_source(conn: asyncpg.Connection, caller: Caller, source_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """Name and order; `side` never changes, so a rename keeps the coordinator's link."""
    if await _visible_source(conn, caller, source_id) is None:
        return None
    if not may_change_contributions(caller.role):
        raise forbidden()
    try:
        async with conn.transaction():
            if "position" in fields:
                await _move_source(conn, caller, source_id, fields.pop("position"))
            await update_row(conn, "sources", SOURCE_FIELDS, source_id, fields)
    except asyncpg.UniqueViolationError as e:
        raise _name_taken(fields.get("name")) from e
    return await _visible_source(conn, caller, source_id)


async def _move_source(conn: asyncpg.Connection, caller: Caller, source_id: str, position: int) -> None:
    """Put the source at `position` in the workspace's list and renumber the rest."""
    order = [r["id"] for r in await conn.fetch(
        "SELECT id FROM sources WHERE workspace_id = $1 AND id <> $2 ORDER BY position, created_at, id",
        caller.workspace_id, source_id,
    )]
    order.insert(min(position, len(order)), source_id)
    await conn.executemany("UPDATE sources SET position = $2 WHERE id = $1", [(sid, i) for i, sid in enumerate(order)])


async def delete_source(conn: asyncpg.Connection, caller: Caller, source_id: str) -> bool:
    """Refused while a payment or contribution names the source."""
    async with conn.transaction():
        found = await _visible_source(conn, caller, source_id)
        if found is None:
            return False
        if not may_add_or_remove_sources(caller.role):
            raise forbidden()
        payments: int = await conn.fetchval("SELECT count(*) FROM payments WHERE source_id = $1", source_id) or 0
        contributions: int = await conn.fetchval("SELECT count(*) FROM contributions WHERE source_id = $1", source_id) or 0
        if payments or contributions:
            raise Problem(409, "/problems/source-in-use",
                          f"{found['name']} is still used by {_count(payments, 'payment')} and {_count(contributions, 'contribution')}",
                          payments=payments, contributions=contributions)
        await conn.execute("DELETE FROM sources WHERE id = $1", source_id)
    return True


def _count(n: int, noun: str) -> str:
    return f"{n} {noun}{'' if n == 1 else 's'}"


# ── Contributions ────────────────────────────────────────────────────────────

CONTRIBUTION_FIELDS = {"sourceId": "source_id", "amount": "amount", "note": "note"}


def _contribution_json(r: asyncpg.Record) -> dict[str, Any]:
    return {"id": r["id"], "sourceId": r["source_id"], "amount": r["amount"], "note": r["note"]}


async def _visible_contribution(conn: asyncpg.Connection, caller: Caller, contribution_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"SELECT c.* FROM contributions c WHERE {contributions_visible(caller.role)} AND c.id = $3",
        caller.workspace_id, caller.member_id, contribution_id,
    )


async def list_contributions(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT c.* FROM contributions c WHERE {contributions_visible(caller.role)} ORDER BY c.created_at, c.id",
        caller.workspace_id, caller.member_id,
    )
    return [_contribution_json(r) for r in rows]


async def _check_written(conn: asyncpg.Connection, caller: Caller, contribution_id: str) -> dict[str, Any]:
    """Inside the write's transaction: the caller still sees what they wrote,
    so a coordinator can't record or move money to another side's source."""
    row = await _visible_contribution(conn, caller, contribution_id)
    if row is None:
        raise forbidden()
    return _contribution_json(row)


async def create_contribution(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    if not may_change_contributions(caller.role):
        raise forbidden()
    async with conn.transaction():
        await _require_source(conn, caller, fields)
        made = (await insert_row(conn, "contributions", CONTRIBUTION_FIELDS, {"id": new_id(), "workspace_id": caller.workspace_id}, fields))["id"]
        return await _check_written(conn, caller, made)


async def update_contribution(conn: asyncpg.Connection, caller: Caller, contribution_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    async with conn.transaction():
        if await _visible_contribution(conn, caller, contribution_id) is None:
            return None
        if not may_change_contributions(caller.role):
            raise forbidden()
        await _require_source(conn, caller, fields)
        await update_row(conn, "contributions", CONTRIBUTION_FIELDS, contribution_id, fields)
        return await _check_written(conn, caller, contribution_id)


async def delete_contribution(conn: asyncpg.Connection, caller: Caller, contribution_id: str) -> bool:
    async with conn.transaction():
        if await _visible_contribution(conn, caller, contribution_id) is None:
            return False
        if not may_change_contributions(caller.role):
            raise forbidden()
        await conn.execute("DELETE FROM contributions WHERE id = $1", contribution_id)
    return True
