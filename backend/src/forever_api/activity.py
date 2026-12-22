"""The activity feed (docs/openapi.yaml ActivityEntry): who changed what,
and through which MCP client (#20), so the app can show "Thomas, via Claude
Desktop". Recorded by the domain functions themselves, inside the change's
transaction, so the app's changes and MCP's land alike: tasks, documents,
shopping, memories, decisions, appointments, budget payments, guests and RSVPs,
vendors and their payments.

An entry shows to whoever may see its item now (the same rules as the item:
a shopping surprise's entries stay hidden from the partner it's hidden from,
a private document's from everyone but its owner, a coordinator sees only
their sides' guests), and always to whoever made the change (so a deleted
item's entry stays with its deleter).
"""

import json
from datetime import datetime
from typing import Any

import asyncpg

from forever_api.access import (
    Role,
    documents_visible,
    events_visible,
    households_visible,
    journey_visible,
    may_read,
    shopping_visible,
    tasks_visible,
)
from forever_api.ids import ist, new_id
from forever_api.membership import Caller


async def record(conn: asyncpg.Connection, caller: Caller, verb: str, object_type: str, object_id: str, label: str,
                 field: str | None = None, from_value: Any = None, to_value: Any = None) -> None:
    """Call inside the change's transaction, so the entry and the change commit together."""
    await conn.execute(
        "INSERT INTO activity (id, workspace_id, actor_id, verb, object_type, object_id, label, field, from_value, to_value, via)"
        " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)",
        new_id(), caller.workspace_id, caller.member_id, verb, object_type, object_id, label[:200], field,
        json.dumps(from_value) if field else None, json.dumps(to_value) if field else None,
        caller.via.client_name if caller.via else None,
    )


def _entry(row: asyncpg.Record) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "id": row["id"], "actorId": row["actor_id"], "verb": row["verb"],
        "object": {"type": row["object_type"], "id": row["object_id"], "label": row["label"]},
        "via": row["via"], "at": ist(row["at"]),
    }
    if row["field"] is not None:
        entry["change"] = {"field": row["field"], "from": json.loads(row["from_value"]), "to": json.loads(row["to_value"])}
    return entry


def _seen_by(role: Role) -> str:
    """SQL over `activity a` ($1 the workspace, $2 the member): the caller may
    see the item the entry is about. Types not listed here show only to their actor."""
    def item(table: str, visible: str) -> str:
        return f"EXISTS (SELECT 1 FROM {table} WHERE {table.split()[-1]}.id = a.object_id AND {visible})"

    rules = {
        "task": item("tasks t", tasks_visible(role)),
        "document": item("documents d", documents_visible(role)),
        "shopping_item": item("shopping_items s", shopping_visible(role)),
        "memory": item("memories m", journey_visible(role)),
        "event": item("calendar_events e", events_visible(role)),
        "household": item("households h", households_visible(role)),
        "guest": ("EXISTS (SELECT 1 FROM guests g JOIN households h ON h.id = g.household_id"
                  f" WHERE g.id = a.object_id AND {households_visible(role)})"),
        # Partners-only areas, where every item is all partners' alike.
        "vendor": str(may_read(role, "vendors")).lower(),
        "vendor_payment": str(may_read(role, "vendors")).lower(),
        "decision": str(may_read(role, "decisions")).lower(),
        "budget_payment": str(may_read(role, "budget")).lower(),
    }
    return " OR ".join(f"(a.object_type = '{kind}' AND {rule})" for kind, rule in rules.items())


async def recent(conn: asyncpg.Connection, caller: Caller, limit: int = 50, before: datetime | None = None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT a.* FROM activity a WHERE a.workspace_id = $1 AND (a.actor_id = $2 OR {_seen_by(caller.role)})"
        " AND ($3::timestamptz IS NULL OR a.at < $3) ORDER BY a.at DESC, a.id DESC LIMIT $4",
        caller.workspace_id, caller.member_id, before, limit,
    )
    return [_entry(r) for r in rows]
