"""Decisions (#64): what the Partners weighed, what they chose, who decided,
when and why. A decision is open until one of its options is chosen, by the
option's id, so editing or reordering options never changes the choice.

Partners only (access.decisions_visible). The linked item is read as the caller
may see it: a deleted one is no link, and neither is the other Partner's
private task.
"""

from collections import defaultdict
from typing import Any

import asyncpg

from forever_api import activity
from forever_api.access import decisions_visible, tasks_visible
from forever_api.db import ist_today
from forever_api.ids import new_id
from forever_api.membership import Caller
from forever_api.problems import Problem
from forever_api.rows import insert_row, update_row

DECISION_FIELDS = {
    "question": "question", "date": "date", "reason": "reason", "chosenOptionId": "chosen_option_id",
    "vendor": "vendor_id", "function": "function_id", "task": "task_id", "budgetCategory": "budget_category_id",
}
# What a decision may be about -> its table, its name column, and its alias here.
_LINKS = {
    "vendor": ("vendors", "name", "v"),
    "function": ("functions", "name", "f"),
    "task": ("tasks", "title", "t"),
    "budgetCategory": ("budget_categories", "name", "b"),
}


def _bad(title: str) -> Problem:
    return Problem(400, "/problems/validation", title)


def _link_visible(caller: Caller, kind: str) -> str:
    """SQL over the linked item, with $1 the workspace and $2 the member."""
    return tasks_visible(caller.role) if kind == "task" else f"{_LINKS[kind][2]}.workspace_id = $1 AND $2::text IS NOT NULL"


def _sql(caller: Caller) -> str:
    names = ", ".join(f"{alias}.{name} AS {alias}_label" for _, name, alias in _LINKS.values())
    joins = " ".join(
        f"LEFT JOIN {table} {alias} ON {alias}.id = d.{DECISION_FIELDS[kind]} AND {_link_visible(caller, kind)}"
        for kind, (table, _, alias) in _LINKS.items()
    )
    return f"SELECT d.*, {names} FROM decisions d {joins} WHERE {decisions_visible(caller.role)}"


def _link_json(row: asyncpg.Record) -> dict[str, Any] | None:
    for kind, (_, _, alias) in _LINKS.items():
        if row[f"{alias}_label"] is not None:
            return {"type": kind, "id": row[DECISION_FIELDS[kind]], "label": row[f"{alias}_label"]}
    return None


async def _shape(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    ids = [r["id"] for r in rows]
    options: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for o in await conn.fetch("SELECT * FROM decision_options WHERE decision_id = ANY($1::text[]) ORDER BY position", ids):
        options[o["decision_id"]].append({"id": o["id"], "label": o["label"]})
    deciders: dict[str, list[str]] = defaultdict(list)
    for m in await conn.fetch(
        "SELECT dd.* FROM decision_deciders dd JOIN members m ON m.id = dd.member_id"
        " WHERE dd.decision_id = ANY($1::text[]) ORDER BY m.id", ids,
    ):
        deciders[m["decision_id"]].append(m["member_id"])
    return [{
        "id": r["id"], "question": r["question"], "options": options[r["id"]], "chosenOptionId": r["chosen_option_id"],
        "deciders": deciders[r["id"]], "date": r["date"].isoformat() if r["date"] else None, "reason": r["reason"],
        "link": _link_json(r), "createdBy": r["created_by"], "updatedAt": r["updated_at"].isoformat(),
    } for r in rows]


async def list_decisions(conn: asyncpg.Connection, caller: Caller) -> list[dict[str, Any]]:
    """Open ones first (newest first), then the made ones, latest date first."""
    rows = await conn.fetch(
        f"{_sql(caller)} ORDER BY d.date DESC NULLS FIRST, d.created_at DESC, d.id DESC", caller.workspace_id, caller.member_id
    )
    return await _shape(conn, list(rows))


async def _saved(conn: asyncpg.Connection, caller: Caller, decision_id: str) -> dict[str, Any]:
    row = await conn.fetchrow(f"{_sql(caller)} AND d.id = $3", caller.workspace_id, caller.member_id, decision_id)
    assert row is not None
    return (await _shape(conn, [row]))[0]


async def _locked(conn: asyncpg.Connection, caller: Caller, decision_id: str) -> asyncpg.Record | None:
    """The row, held for a write in this transaction, so two edits can't leave a choice that isn't an option."""
    return await conn.fetchrow(
        f"SELECT d.* FROM decisions d WHERE {decisions_visible(caller.role)} AND d.id = $3 FOR UPDATE",
        caller.workspace_id, caller.member_id, decision_id,
    )


async def _link_columns(conn: asyncpg.Connection, caller: Caller, link: dict[str, str] | None) -> dict[str, str | None]:
    """The four link columns, by wire name, for this link: one set at most."""
    if link is not None:
        kind = link["type"]
        table, _, alias = _LINKS[kind]
        if await conn.fetchval(
            f"SELECT 1 FROM {table} {alias} WHERE {_link_visible(caller, kind)} AND {alias}.id = $3",
            caller.workspace_id, caller.member_id, link["id"],
        ) is None:
            raise _bad("link must name a vendor, function, task or budget line of this wedding")
    return {kind: link["id"] if link is not None and link["type"] == kind else None for kind in _LINKS}


async def _set_deciders(conn: asyncpg.Connection, caller: Caller, decision_id: str, deciders: list[str]) -> None:
    """Partners, or someone who already is one of its deciders: they may have been a Partner then."""
    wanted = sorted(set(deciders))
    allowed = await conn.fetchval(
        "SELECT count(*) FROM members m WHERE m.workspace_id = $1 AND m.id = ANY($2::text[]) AND (m.role = 'partner'"
        " OR EXISTS (SELECT 1 FROM decision_deciders dd WHERE dd.decision_id = $3 AND dd.member_id = m.id))",
        caller.workspace_id, wanted, decision_id,
    )
    if allowed != len(wanted):
        raise _bad("deciders must be partners")
    await conn.execute("DELETE FROM decision_deciders WHERE decision_id = $1", decision_id)
    await conn.execute("INSERT INTO decision_deciders (decision_id, member_id) SELECT $1, unnest($2::text[])", decision_id, wanted)


async def _set_options(conn: asyncpg.Connection, decision_id: str, had: dict[str, str], options: list[dict[str, Any]]) -> dict[str, str]:
    """Makes these the decision's options, in this order; returns them as id -> label."""
    kept = [o["id"] for o in options if o.get("id") is not None]
    if len(set(kept)) != len(kept) or not set(kept) <= had.keys():
        raise _bad("An option's id must be one of this decision's options, once; leave it out for a new option")
    now = {o.get("id") or new_id(): o["label"] for o in options}
    await conn.execute("DELETE FROM decision_options WHERE decision_id = $1 AND NOT id = ANY($2::text[])", decision_id, list(now))
    await conn.executemany(
        "INSERT INTO decision_options (id, decision_id, position, label) VALUES ($1, $2, $3, $4)"
        " ON CONFLICT (id) DO UPDATE SET position = excluded.position, label = excluded.label",
        [(option_id, decision_id, i, label) for i, (option_id, label) in enumerate(now.items())],
    )
    return now


async def _write(conn: asyncpg.Connection, caller: Caller, row: asyncpg.Record, fields: dict[str, Any]) -> tuple[str | None, str | None]:
    """Applies wire fields to a locked decision; returns the labels of the option chosen before and now."""
    had = {o["id"]: o["label"] for o in await conn.fetch("SELECT id, label FROM decision_options WHERE decision_id = $1", row["id"])}
    options, deciders, index = fields.pop("options", None), fields.pop("deciders", None), fields.pop("chosenIndex", None)
    if "link" in fields:
        fields.update(await _link_columns(conn, caller, fields.pop("link")))
    now = had if options is None else await _set_options(conn, row["id"], had, options)
    if index is not None:
        if "chosenOptionId" in fields:
            raise _bad("Send chosenOptionId or chosenIndex, not both")
        if options is None or index >= len(options):
            raise _bad("chosenIndex must be the place of one of the options sent with it")
        fields["chosenOptionId"] = list(now)[index]
    chosen = fields.get("chosenOptionId", row["chosen_option_id"])
    if chosen is not None and chosen not in now:
        if "chosenOptionId" in fields:
            raise _bad("chosenOptionId must be one of the decision's options")
        chosen = None  # its option was removed: open again
    if chosen is None and fields.get("date") is not None:
        raise _bad("A decision gets its date when an option is chosen")
    # A date exactly while there is a choice: the one sent, else the one it has while the choice stands, else today.
    kept = row["date"] if chosen == row["chosen_option_id"] and "date" not in fields else None
    fields["date"] = None if chosen is None else fields.get("date") or kept or await ist_today(conn)
    fields["chosenOptionId"] = chosen
    if deciders is not None:
        await _set_deciders(conn, caller, row["id"], deciders)
    await update_row(conn, "decisions", DECISION_FIELDS, row["id"], fields)
    return had.get(row["chosen_option_id"] or ""), now.get(chosen or "")


async def create_decision(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    decision_id = new_id()
    async with conn.transaction():
        row = await insert_row(conn, "decisions", DECISION_FIELDS, {
            "id": decision_id, "workspace_id": caller.workspace_id, "created_by": caller.member_id,
        }, {"question": fields["question"]})
        await _write(conn, caller, row, fields)
        await activity.record(conn, caller, "created", "decision", decision_id, fields["question"])
    return await _saved(conn, caller, decision_id)


async def update_decision(conn: asyncpg.Connection, caller: Caller, decision_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
    """`ifUpdatedAt` in the fields: refuse the edit if the decision has changed since then."""
    seen = fields.pop("ifUpdatedAt", None)
    async with conn.transaction():
        row = await _locked(conn, caller, decision_id)
        if row is None:
            return None
        if seen is not None and seen != row["updated_at"]:
            raise Problem(409, "/problems/decision-changed", "This decision was changed. Open it again to see the latest.")
        if fields:
            question = fields.get("question", row["question"])
            before, now = await _write(conn, caller, row, fields)
            if fields["chosenOptionId"] != row["chosen_option_id"]:
                await activity.record(conn, caller, "decided" if now else "reopened", "decision", decision_id, question, "choice", before, now)
            else:
                await activity.record(conn, caller, "updated", "decision", decision_id, question)
    return await _saved(conn, caller, decision_id)


async def delete_decision(conn: asyncpg.Connection, caller: Caller, decision_id: str) -> bool:
    async with conn.transaction():
        row = await _locked(conn, caller, decision_id)
        if row is None:
            return False
        await conn.execute("DELETE FROM decisions WHERE id = $1", decision_id)
        await activity.record(conn, caller, "deleted", "decision", decision_id, row["question"])
    return True
