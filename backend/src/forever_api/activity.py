"""The activity feed (docs/openapi.yaml ActivityEntry): who changed what,
and through which MCP client (#20), so the app can show "Thomas, via Claude
Desktop". Tasks only for now; other modules add their entries later.

An entry about a task shows to whoever may see that task now, and always to
whoever made the change (so a deleted task's entry stays with its deleter).
"""

import json
from datetime import datetime
from typing import Any

import asyncpg

from forever_api.access import tasks_visible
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


async def recent(conn: asyncpg.Connection, caller: Caller, limit: int = 50, before: datetime | None = None) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        "SELECT a.* FROM activity a LEFT JOIN tasks t ON a.object_type = 'task' AND t.id = a.object_id"
        f" WHERE a.workspace_id = $1 AND (a.actor_id = $2 OR (t.id IS NOT NULL AND {tasks_visible(caller.role)}))"
        " AND ($3::timestamptz IS NULL OR a.at < $3) ORDER BY a.at DESC, a.id DESC LIMIT $4",
        caller.workspace_id, caller.member_id, before, limit,
    )
    return [_entry(r) for r in rows]
