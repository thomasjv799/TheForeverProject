"""Tasks in Our space (#8): owners, subtasks, comments, buckets and filters.

Every function takes the caller and reaches only the tasks access.tasks_visible
lets them see. A task they can't see is None here, and 404 on the wire, before
any question of whether they may change it.
"""

import re
from datetime import date, datetime
from typing import Any, Literal

import asyncpg

from forever_api import activity
from forever_api.access import (
    PRIVATE_TASK_HAS_OTHER_OWNER,
    may_change_tasks,
    may_delete_comment,
    may_edit_subtask,
    may_edit_task,
    task_owned_by,
    tasks_visible,
)
from forever_api.ids import IST, ist, new_id
from forever_api.membership import Caller, other_partner, require_functions
from forever_api.problems import Problem, forbidden

SmartList = Literal["today", "overdue", "mine", "partner", "week"]
TaskStatus = Literal["todo", "doing", "done"]
Bucket = Literal["6+ months", "3-6 months", "1-3 months", "Final month", "Wedding week"]

# Columns a caller may set, wire name -> column.
TASK_FIELDS = {
    "title": "title",
    "description": "description",
    "functionId": "function_id",
    "due": "due",
    "status": "status",
    "priority": "priority",
    "bucket": "bucket_override",
    "module": "module",
    "visibility": "visibility",
}


def today() -> date:
    """The date in Kerala, whatever the server's clock zone."""
    return datetime.now(IST).date()


def bucket(due: date | None, wedding: date | None) -> Bucket:
    """docs/openapi.yaml Bucket: days from due to the wedding."""
    if due is None or wedding is None:
        return "6+ months"
    days = (wedding - due).days
    if days <= 7:
        return "Wedding week"
    if days <= 30:
        return "Final month"
    if days <= 91:
        return "1-3 months"
    if days <= 182:
        return "3-6 months"
    return "6+ months"


_SELECT = """
SELECT t.*,
       (SELECT (w.wedding_date_time AT TIME ZONE 'Asia/Kolkata')::date
          FROM workspaces w WHERE w.id = t.workspace_id) AS wedding,
       ARRAY(SELECT o.member_id FROM task_owners o WHERE o.task_id = t.id ORDER BY o.member_id) AS owners
  FROM tasks t
"""


def _date(value: date | None) -> str | None:
    return value.isoformat() if value is not None else None


def _subtask_json(row: asyncpg.Record) -> dict[str, Any]:
    return {"id": row["id"], "title": row["title"], "done": row["done"]}


def _comment_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"], "by": row["author_id"], "text": row["text"],
        "mentions": list(row["mentions"]), "at": ist(row["created_at"]),
    }


async def _tasks_json(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> list[dict[str, Any]]:
    task_ids = [r["id"] for r in rows]
    subtasks: dict[str, list[dict[str, Any]]] = {i: [] for i in task_ids}
    comments: dict[str, list[dict[str, Any]]] = {i: [] for i in task_ids}
    for s in await conn.fetch(
        "SELECT * FROM subtasks WHERE task_id = ANY($1) ORDER BY position, id", task_ids
    ):
        subtasks[s["task_id"]].append(_subtask_json(s))
    for c in await conn.fetch(
        "SELECT * FROM task_comments WHERE task_id = ANY($1) ORDER BY created_at, id", task_ids
    ):
        comments[c["task_id"]].append(_comment_json(c))
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "description": r["description"],
            "owners": list(r["owners"]),
            "functionId": r["function_id"],
            "due": _date(r["due"]),
            "status": r["status"],
            "priority": r["priority"],
            "bucket": r["bucket_override"] or bucket(r["due"], r["wedding"]),
            "module": r["module"],
            "visibility": r["visibility"],
            "createdBy": r["created_by"],
            "completedAt": ist(r["completed_at"]),
            "subtasks": subtasks[r["id"]],
            "comments": comments[r["id"]],
        }
        for r in rows
    ]


async def _visible_row(conn: asyncpg.Connection, caller: Caller, task_id: str) -> asyncpg.Record | None:
    return await conn.fetchrow(
        f"{_SELECT} WHERE {tasks_visible(caller.role)} AND t.id = $3",
        caller.workspace_id, caller.member_id, task_id,
    )


async def _may_touch(conn: asyncpg.Connection, caller: Caller, task_id: str, allowed: bool) -> bool:
    """Before a write, inside its transaction: False if the caller can't see
    the task (404 on the wire, so ids don't leak), forbidden if they can see
    it but `allowed` says they may not make this change."""
    if await _visible_row(conn, caller, task_id) is None:
        return False
    if not allowed:
        raise forbidden()
    return True


async def get_task(conn: asyncpg.Connection, caller: Caller, task_id: str) -> dict[str, Any] | None:
    row = await _visible_row(conn, caller, task_id)
    return (await _tasks_json(conn, [row]))[0] if row is not None else None


async def list_tasks(
    conn: asyncpg.Connection, caller: Caller, smart: SmartList | None = None,
    function_id: str | None = None, status: TaskStatus | None = None, owner_id: str | None = None,
    due_between: tuple[date, date] | None = None,
) -> list[dict[str, Any]]:
    """docs/openapi.yaml listTasks. Every filter narrows what tasks_visible
    allows; none widens it."""
    args: list[Any] = [caller.workspace_id, caller.member_id]

    def param(value: Any) -> str:
        args.append(value)
        return f"${len(args)}"

    where = [tasks_visible(caller.role)]
    if smart == "today":
        where.append(f"t.due = {param(today())}")
    elif smart == "overdue":
        where.append(f"t.due < {param(today())} AND t.status <> 'done'")
    elif smart == "mine":
        where.append(task_owned_by("$2"))
    elif smart == "partner":
        # With no other partner yet, nobody matches.
        where.append(task_owned_by(param(await other_partner(conn, caller) or "")))
    if function_id is not None:
        where.append(f"t.function_id = {param(function_id)}")
    if status is not None:
        where.append(f"t.status = {param(status)}")
    if owner_id is not None:
        where.append(task_owned_by(param(owner_id)))
    if due_between is not None:
        where.append(f"t.due BETWEEN {param(due_between[0])} AND {param(due_between[1])}")
    rows = await conn.fetch(
        f"{_SELECT} WHERE {' AND '.join(where)} ORDER BY t.due NULLS LAST, t.id", *args
    )
    found = await _tasks_json(conn, list(rows))
    if smart == "week":  # needs the bucket, so it's filtered after
        found = [t for t in found if t["bucket"] == "Wedding week"]
    return found


async def _set_owners(conn: asyncpg.Connection, caller: Caller, task_id: str, owners: list[str]) -> None:
    owners = list(dict.fromkeys(owners))
    known = await conn.fetchval(
        "SELECT count(*) FROM members WHERE workspace_id = $1 AND id = ANY($2)", caller.workspace_id, owners
    )
    if known != len(owners):
        raise Problem(400, "/problems/validation", "Every owner must be a member of this workspace")
    await conn.execute("DELETE FROM task_owners WHERE task_id = $1", task_id)
    await conn.executemany(
        "INSERT INTO task_owners (task_id, member_id) VALUES ($1, $2)", [(task_id, m) for m in owners]
    )


async def _check_function(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> None:
    if fields.get("functionId") is not None:
        await require_functions(conn, caller.workspace_id, [fields["functionId"]])


async def _check_written_task(conn: asyncpg.Connection, caller: Caller, task_id: str) -> None:
    """The task as just written, inside the write's transaction (raising
    rolls it back): it keeps the private-task rule, and the caller still
    sees it, so a coordinator can't create or move a task out of scope."""
    if await conn.fetchval(PRIVATE_TASK_HAS_OTHER_OWNER, task_id):
        raise Problem(400, "/problems/validation", "A private task can have no owner but its creator")
    if await _visible_row(conn, caller, task_id) is None:
        raise forbidden()


async def create_task(conn: asyncpg.Connection, caller: Caller, fields: dict[str, Any]) -> dict[str, Any]:
    owners = fields.pop("owners", [])
    task_id = new_id()
    columns = ["id", "workspace_id", "created_by", *(TASK_FIELDS[f] for f in fields)]
    values: list[Any] = [task_id, caller.workspace_id, caller.member_id, *fields.values()]
    placeholders = [f"${i}" for i in range(1, len(values) + 1)]
    if fields.get("status") == "done":
        columns.append("completed_at")
        placeholders.append("now()")
    async with conn.transaction():
        await _check_function(conn, caller, fields)
        await conn.execute(
            f"INSERT INTO tasks ({', '.join(columns)}) VALUES ({', '.join(placeholders)})", *values
        )
        await _set_owners(conn, caller, task_id, owners)
        await _check_written_task(conn, caller, task_id)
        await activity.record(conn, caller, "created", "task", task_id, str(fields["title"]))
    task = await get_task(conn, caller, task_id)
    assert task is not None
    return task


async def update_task(
    conn: asyncpg.Connection, caller: Caller, task_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    """None if the caller can't see the task."""
    owners = fields.pop("owners", None)
    changing = [*fields, *(["owners"] if owners is not None else [])]
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, may_edit_task(caller.role, changing)):
            return None
        before = await conn.fetchrow("SELECT title, status FROM tasks WHERE id = $1", task_id)
        assert before is not None
        await _check_function(conn, caller, fields)
        placeholder = {f: f"${i}" for i, f in enumerate(fields, start=3)}
        sets = [f"{TASK_FIELDS[f]} = {p}" for f, p in placeholder.items()]
        if "status" in fields:
            # Done keeps the first moment it was done; anything else reopens.
            sets.append(
                f"completed_at = CASE WHEN {placeholder['status']}::text = 'done'"
                " THEN coalesce(completed_at, now()) END"
            )
        await conn.execute(
            f"UPDATE tasks SET {', '.join(sets + ['updated_at = now()'])} WHERE id = $1 AND workspace_id = $2",
            task_id, caller.workspace_id, *fields.values(),
        )
        if owners is not None:
            await _set_owners(conn, caller, task_id, owners)
        await _check_written_task(conn, caller, task_id)
        label = str(fields.get("title", before["title"]))
        if "status" in fields and fields["status"] != before["status"]:
            verb = "completed" if fields["status"] == "done" else "reopened" if before["status"] == "done" else "moved"
            await activity.record(conn, caller, verb, "task", task_id, label, "status", before["status"], fields["status"])
        elif changing:
            await activity.record(conn, caller, "updated", "task", task_id, label)
    return await get_task(conn, caller, task_id)


async def delete_task(conn: asyncpg.Connection, caller: Caller, task_id: str) -> bool:
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, may_change_tasks(caller.role)):
            return False
        title = await conn.fetchval("DELETE FROM tasks WHERE id = $1 RETURNING title", task_id)
        await activity.record(conn, caller, "deleted", "task", task_id, str(title))
    return True


# ── Subtasks ─────────────────────────────────────────────────────────────────

_SUBTASK_FIELDS = {"title": "title", "done": "done"}


async def add_subtask(
    conn: asyncpg.Connection, caller: Caller, task_id: str, title: str, done: bool
) -> dict[str, Any] | None:
    """None if the caller can't see the task."""
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, may_change_tasks(caller.role)):
            return None
        row = await conn.fetchrow(
            "INSERT INTO subtasks (id, task_id, title, done, position)"
            " VALUES ($1, $2, $3, $4,"
            "  (SELECT coalesce(max(position), 0) + 1 FROM subtasks WHERE task_id = $2))"
            " RETURNING *",
            new_id(), task_id, title, done,
        )
    assert row is not None
    return _subtask_json(row)


async def update_subtask(
    conn: asyncpg.Connection, caller: Caller, task_id: str, subtask_id: str, fields: dict[str, Any]
) -> dict[str, Any] | None:
    """None if the caller can't see the task, or it has no such subtask."""
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, may_edit_subtask(caller.role, fields)):
            return None
        sets = [f"{_SUBTASK_FIELDS[f]} = ${i}" for i, f in enumerate(fields, start=3)]
        row = await conn.fetchrow(
            f"UPDATE subtasks SET {', '.join(sets + ['updated_at = now()'])}"
            " WHERE id = $1 AND task_id = $2 RETURNING *",
            subtask_id, task_id, *fields.values(),
        )
    return _subtask_json(row) if row is not None else None


async def delete_subtask(conn: asyncpg.Connection, caller: Caller, task_id: str, subtask_id: str) -> bool:
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, may_change_tasks(caller.role)):
            return False
        deleted = await conn.fetchval(
            "DELETE FROM subtasks WHERE id = $1 AND task_id = $2 RETURNING id", subtask_id, task_id
        )
    return deleted is not None


# ── Comments ─────────────────────────────────────────────────────────────────

_MENTION = re.compile(r"@(\w+)")


async def _mentions(conn: asyncpg.Connection, workspace_id: str, text: str) -> list[str]:
    """Members named as @Short or @FirstName, in the order they're named."""
    words = [w.lower() for w in _MENTION.findall(text)]
    if not words:
        return []
    rows = await conn.fetch(
        "SELECT id, lower(coalesce(short, '')) AS short, lower(split_part(name, ' ', 1)) AS first"
        " FROM members WHERE workspace_id = $1",
        workspace_id,
    )
    named: list[str] = []
    for word in words:
        for r in rows:
            if word in (r["short"], r["first"]) and r["id"] not in named:
                named.append(r["id"])
    return named


async def add_comment(
    conn: asyncpg.Connection, caller: Caller, task_id: str, text: str
) -> dict[str, Any] | None:
    """Anyone who can see the task may comment; None if they can't."""
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, allowed=True):
            return None
        row = await conn.fetchrow(
            "INSERT INTO task_comments (id, task_id, author_id, text, mentions)"
            " VALUES ($1, $2, $3, $4, $5) RETURNING *",
            new_id(), task_id, caller.member_id, text, await _mentions(conn, caller.workspace_id, text),
        )
        title = await conn.fetchval("SELECT title FROM tasks WHERE id = $1", task_id)
        await activity.record(conn, caller, "commented", "task", task_id, str(title))
    assert row is not None
    return _comment_json(row)


async def delete_comment(conn: asyncpg.Connection, caller: Caller, task_id: str, comment_id: str) -> bool:
    """False if the caller can't see the task or it has no such comment;
    forbidden if the comment is someone else's."""
    async with conn.transaction():
        if not await _may_touch(conn, caller, task_id, allowed=True):
            return False
        author = await conn.fetchval(
            "SELECT author_id FROM task_comments WHERE id = $1 AND task_id = $2", comment_id, task_id
        )
        if author is None:
            return False
        if not may_delete_comment(caller.member_id, author):
            raise forbidden()
        await conn.execute("DELETE FROM task_comments WHERE id = $1", comment_id)
    return True


async def forget_member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> None:
    """A member is being removed: their private tasks go with them. Shared
    tasks they made, and their comments, stay with their id as history; their
    owner links go with the members row. Call inside the removal's
    transaction."""
    await conn.execute(
        "DELETE FROM tasks WHERE workspace_id = $1 AND created_by = $2 AND visibility = 'private'",
        workspace_id, member_id,
    )
