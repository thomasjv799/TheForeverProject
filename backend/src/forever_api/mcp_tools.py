"""The MCP server's tools and resources (#20). docs/api/mcp.md lists them.

A small set of task-shaped tools, not one per route. Each names the scope it
needs and carries the readOnly/destructive/idempotent hints; each runs as
the caller through the same domain functions (and so the same access
policy) as the HTTP routes. Results are structured, with output schemas
from docs/openapi.yaml (mcp_schemas.py); errors say what went wrong and
what to do about it.

Members, roles, invites and workspace settings are never here: the app only.
"""

import base64
import binascii
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

import asyncpg
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from forever_api import access, files, myspace, tasks, uploads
from forever_api.config import Settings
from forever_api.membership import Caller, other_partner
from forever_api.mcp_schemas import SCHEMAS
from forever_api.problems import Problem

READ, WRITE, MYSPACE, FILES, DELETE = "workspace:read", "workspace:write", "myspace", "files:write", "workspace:delete"
BASE64_MAX_BYTES = 1024 * 1024
DEFAULT_PAGE, MAX_PAGE = 25, 100


class RpcError(Exception):
    """A JSON-RPC error (bad method or params), not a tool failure."""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class ToolError(Exception):
    """A tool failure the model can act on: shown as an isError result."""


@dataclass(frozen=True)
class Context:
    conn: asyncpg.Connection
    caller: Caller
    scopes: frozenset[str]
    settings: Settings
    origin: str


Run = Callable[[Context, Any], Awaitable[dict[str, Any]]]


@dataclass(frozen=True)
class Tool:
    name: str
    title: str
    description: str
    scope: str
    input: type[BaseModel]
    output: dict[str, Any]
    run: Run
    read_only: bool = False
    destructive: bool = False
    idempotent: bool = False

    def listing(self) -> dict[str, Any]:
        schema = self.input.model_json_schema()
        schema.pop("title", None)
        return {
            "name": self.name,
            "title": self.title,
            "description": self.description,
            "inputSchema": schema,
            "outputSchema": self.output,
            "annotations": {
                "title": self.title,
                "readOnlyHint": self.read_only,
                "destructiveHint": self.destructive,
                "idempotentHint": self.idempotent,
                "openWorldHint": False,
            },
        }


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


SCOPE_ADVICE = {
    READ: "Reading Our space",
    WRITE: "Create and update things in Our space",
    MYSPACE: "Read and change your own My space",
    FILES: "Upload files",
    DELETE: "Delete single items you're allowed to delete",
}


def _obj(properties: dict[str, Any], required: list[str]) -> dict[str, Any]:
    return {"type": "object", "properties": properties, "required": required}


TASK = SCHEMAS["Task"]
PEOPLE = {"type": "object", "additionalProperties": {"type": "string"}, "description": "Member id to name, for owners and createdBy."}


# ── Helpers ──────────────────────────────────────────────────────────────────

async def _people(ctx: Context, found: list[dict[str, Any]]) -> dict[str, str]:
    ids = sorted({m for t in found for m in [*t["owners"], t["createdBy"]]})
    rows = await ctx.conn.fetch("SELECT id, name FROM members WHERE workspace_id = $1 AND id = ANY($2)", ctx.caller.workspace_id, ids)
    return {r["id"]: r["name"] for r in rows}


async def _owner_ids(ctx: Context, owners: list[str]) -> list[str]:
    """Owners as "me", a member id, or a member's name, short name or first name."""
    rows = await ctx.conn.fetch("SELECT id, name, short FROM members WHERE workspace_id = $1", ctx.caller.workspace_id)
    resolved = []
    for wanted in owners:
        w = wanted.strip().lower()
        if w == "me":
            resolved.append(ctx.caller.member_id)
            continue
        matches = [r["id"] for r in rows if w in (r["id"].lower(), r["name"].lower(), (r["short"] or "").lower(), r["name"].split()[0].lower())]
        if len(set(matches)) != 1:
            names = ", ".join(sorted(r["short"] or r["name"] for r in rows))
            raise ToolError(f"No single member matches owner '{wanted}'. Use 'me', a member id, or one of: {names}.")
        resolved.append(matches[0])
    return resolved


def _task_or_404(task: dict[str, Any] | None, task_id: str) -> dict[str, Any]:
    if task is None:
        raise ToolError(f"No task {task_id} that you can see. Call list_tasks to find the right id.")
    return task


def _cursor(value: str | None) -> int:
    if value is None:
        return 0
    try:
        offset = int(base64.urlsafe_b64decode(value.encode()).decode())
    except (ValueError, binascii.Error):
        raise ToolError("That cursor isn't one this server gave out; leave it out to start from the beginning.") from None
    return max(offset, 0)


def _page(items: list[Any], cursor: str | None, limit: int) -> tuple[list[Any], str | None]:
    start = _cursor(cursor)
    page = items[start:start + limit]
    more = start + limit < len(items)
    return page, base64.urlsafe_b64encode(str(start + limit).encode()).decode() if more else None


# ── Tasks ────────────────────────────────────────────────────────────────────

View = Literal["all", "due_today", "overdue", "due_next_7_days", "mine", "partner", "wedding_week"]
_SMART: dict[str, tasks.SmartList | None] = {
    "all": None, "due_today": "today", "overdue": "overdue", "mine": "mine", "partner": "partner", "wedding_week": "week",
    "due_next_7_days": None,
}


async def _view(ctx: Context, view: View, status: tasks.TaskStatus | None = None, function_id: str | None = None) -> list[dict[str, Any]]:
    if view == "due_next_7_days":
        today = tasks.today()
        found = await tasks.list_tasks(ctx.conn, ctx.caller, None, function_id, status, None, (today, today + timedelta(days=6)))
        return [t for t in found if t["status"] != "done"]
    return await tasks.list_tasks(ctx.conn, ctx.caller, _SMART[view], function_id, status)


class ListTasks(Args):
    view: View = Field("all", description="all; due_today; overdue (past due, not done); due_next_7_days (not done); mine (you own it); partner (the other partner owns it); wedding_week (the bucket).")
    status: tasks.TaskStatus | None = Field(None, description="Only tasks with this status.")
    function_id: str | None = Field(None, description="Only tasks for this function (wedding, reception...).")
    cursor: str | None = Field(None, description="nextCursor from the previous page.")
    limit: int = Field(DEFAULT_PAGE, ge=1, le=MAX_PAGE)


async def list_tasks(ctx: Context, a: ListTasks) -> dict[str, Any]:
    found = await _view(ctx, a.view, a.status, a.function_id)
    page, next_cursor = _page(found, a.cursor, a.limit)
    result: dict[str, Any] = {"tasks": page, "people": await _people(ctx, page)}
    if next_cursor is not None:
        result["nextCursor"] = next_cursor
    return result


class TaskId(Args):
    task_id: str = Field(description="From list_tasks.")


async def get_task(ctx: Context, a: TaskId) -> dict[str, Any]:
    return _task_or_404(await tasks.get_task(ctx.conn, ctx.caller, a.task_id), a.task_id)


class TaskFields(Args):
    description: str | None = Field(None, max_length=5000)
    due: date | None = Field(None, description="ISO date, India time.")
    owners: list[str] | None = Field(None, max_length=50, description="'me', member ids, or member names.")
    priority: Literal["high", "medium", "low"] | None = None
    visibility: Literal["shared", "private"] | None = Field(None, description="private: only you see it, and only you may own it.")
    function_id: str | None = None
    module: str | None = Field(None, max_length=60, description="Planning area, e.g. Vendors, Guests.")


class AddTask(TaskFields):
    title: str = Field(min_length=1, max_length=200)


async def _fields(ctx: Context, a: BaseModel, skip: set[str]) -> dict[str, Any]:
    wire = {"function_id": "functionId"}
    fields = {wire.get(k, k): v for k, v in a.model_dump(exclude_unset=True).items() if k not in skip}
    for field, value in fields.items():
        if value is None and field not in ("description", "functionId", "due", "module"):
            raise ToolError(f"{field} can't be null; leave it out to keep its value.")
    if fields.get("owners") is not None:
        fields["owners"] = await _owner_ids(ctx, fields["owners"])
    return fields


def _require_task_writes(ctx: Context) -> None:
    if not access.may_change_tasks(ctx.caller.role):
        raise ToolError(f"Your role ({ctx.caller.role}) can't create tasks. You can tick tasks you own done, and comment.")


async def add_task(ctx: Context, a: AddTask) -> dict[str, Any]:
    _require_task_writes(ctx)
    return await tasks.create_task(ctx.conn, ctx.caller, await _fields(ctx, a, set()))


class UpdateTask(TaskFields):
    task_id: str
    title: str | None = Field(None, min_length=1, max_length=200)
    status: tasks.TaskStatus | None = None


async def update_task(ctx: Context, a: UpdateTask) -> dict[str, Any]:
    fields = await _fields(ctx, a, {"task_id"})
    if not fields:
        raise ToolError("Nothing to change: pass at least one field besides task_id.")
    return _task_or_404(await tasks.update_task(ctx.conn, ctx.caller, a.task_id, fields), a.task_id)


class SetTaskDone(Args):
    task_id: str
    done: bool = Field(True, description="false reopens the task.")


async def set_task_done(ctx: Context, a: SetTaskDone) -> dict[str, Any]:
    status = "done" if a.done else "todo"
    return _task_or_404(await tasks.update_task(ctx.conn, ctx.caller, a.task_id, {"status": status}), a.task_id)


class AddSubtask(Args):
    task_id: str
    title: str = Field(min_length=1, max_length=200)


async def add_subtask(ctx: Context, a: AddSubtask) -> dict[str, Any]:
    _task_or_404(await tasks.add_subtask(ctx.conn, ctx.caller, a.task_id, a.title, False), a.task_id)
    return await get_task(ctx, TaskId(task_id=a.task_id))


class SetSubtaskDone(Args):
    task_id: str
    subtask_id: str = Field(description="From the task's subtasks.")
    done: bool = True


async def set_subtask_done(ctx: Context, a: SetSubtaskDone) -> dict[str, Any]:
    if await tasks.update_subtask(ctx.conn, ctx.caller, a.task_id, a.subtask_id, {"done": a.done}) is None:
        raise ToolError(f"No subtask {a.subtask_id} on a task {a.task_id} you can see. Call get_task to see its subtasks.")
    return await get_task(ctx, TaskId(task_id=a.task_id))


class Comment(Args):
    task_id: str
    text: str = Field(min_length=1, max_length=5000, description="@Name mentions a member.")


async def comment_on_task(ctx: Context, a: Comment) -> dict[str, Any]:
    _task_or_404(await tasks.add_comment(ctx.conn, ctx.caller, a.task_id, a.text), a.task_id)
    return await get_task(ctx, TaskId(task_id=a.task_id))


async def delete_task(ctx: Context, a: TaskId) -> dict[str, Any]:
    if not await tasks.delete_task(ctx.conn, ctx.caller, a.task_id):
        raise ToolError(f"No task {a.task_id} that you can see. Call list_tasks to find the right id.")
    return {"deleted": True, "taskId": a.task_id}


# ── My space ─────────────────────────────────────────────────────────────────

class NoArgs(Args):
    pass


async def list_my_goals(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    if not access.may_use_my_space(ctx.caller.role):
        raise ToolError("Only partners have a My space.")
    return {"goals": await myspace.list_goals(ctx.conn, ctx.caller)}


async def partner_status(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    if not access.may_see_partner_status(ctx.caller.role):
        raise ToolError("Only partners see the other partner's status.")
    partner_id = await other_partner(ctx.conn, ctx.caller)
    if partner_id is None:
        raise ToolError("There's no other partner in this workspace yet.")
    return await myspace.partner_status(ctx.conn, ctx.caller.workspace_id, partner_id, ctx.caller.member_id)


# ── Files ────────────────────────────────────────────────────────────────────

def _store(ctx: Context):
    if ctx.settings.files is None:
        raise ToolError("File storage isn't set up on this server.")
    if not access.may_upload(ctx.caller.role):
        raise ToolError("Only partners upload files: nothing else can own one.")
    return ctx.settings.files


class UploadFile(Args):
    name: str = Field(min_length=1, max_length=200, description="File name, e.g. contract.pdf.")
    content_type: Literal["image/jpeg", "image/png", "image/heic", "image/webp", "application/pdf"]
    data_base64: str = Field(description="The file, base64. Up to 1 MB; bigger files need create_upload_link.")


async def upload_file(ctx: Context, a: UploadFile) -> dict[str, Any]:
    store = _store(ctx)
    try:
        data = base64.b64decode(a.data_base64, validate=True)
    except (ValueError, binascii.Error):
        raise ToolError("data_base64 isn't valid base64.") from None
    if len(data) > BASE64_MAX_BYTES:
        raise ToolError("Files over 1 MB can't go in a tool argument. Call create_upload_link and give the member the link.")
    return await files.upload(ctx.conn, store, ctx.caller, a.name, a.content_type, data)


async def create_upload_link(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    _store(ctx)
    assert ctx.caller.via is not None
    return await uploads.create_link(ctx.conn, ctx.caller, ctx.origin)


class UploadId(Args):
    link_id: str = Field(description="linkId from create_upload_link.")


async def get_upload(ctx: Context, a: UploadId) -> dict[str, Any]:
    assert ctx.caller.via is not None
    found = await uploads.link_status(ctx.conn, ctx.caller, a.link_id)
    if found is None:
        raise ToolError(f"No upload link {a.link_id} from this connection. Call create_upload_link for a new one.")
    return found


ATTACH = "Every file must belong to an item: attach it with that item's tool within 24 hours, or it is deleted."
FILE_REF = SCHEMAS["FileRef"]

TOOLS: dict[str, Tool] = {t.name: t for t in [
    Tool("list_tasks", "List tasks", "Tasks you can see, filtered by a view such as overdue or due_next_7_days. "
         "Paginated: pass nextCursor back as cursor for more.", READ, ListTasks,
         _obj({"tasks": {"type": "array", "items": TASK}, "people": PEOPLE, "nextCursor": {"type": "string"}}, ["tasks", "people"]),
         list_tasks, read_only=True, idempotent=True),
    Tool("get_task", "Get a task", "One task with its subtasks and comments.", READ, TaskId, TASK, get_task, read_only=True, idempotent=True),
    Tool("add_task", "Add a task", "Add a task to Our space. Partners and coordinators only.", WRITE, AddTask, TASK, add_task),
    Tool("update_task", "Update a task", "Change any of a task's fields; fields left out keep their values. Set due to null to clear it.",
         WRITE, UpdateTask, TASK, update_task, idempotent=True),
    Tool("set_task_done", "Tick a task done", "Mark a task done (or reopen it with done=false). Helpers may tick tasks they own.",
         WRITE, SetTaskDone, TASK, set_task_done, idempotent=True),
    Tool("add_subtask", "Add a subtask", "Add a subtask to a task; returns the task.", WRITE, AddSubtask, TASK, add_subtask),
    Tool("set_subtask_done", "Tick a subtask", "Tick a subtask done or not; returns the task.", WRITE, SetSubtaskDone, TASK, set_subtask_done, idempotent=True),
    Tool("comment_on_task", "Comment on a task", "Add a comment to a task; returns the task.", WRITE, Comment, TASK, comment_on_task),
    Tool("delete_task", "Delete a task", "Delete one task, with its subtasks and comments. Can't be undone.", DELETE, TaskId,
         _obj({"deleted": {"type": "boolean"}, "taskId": {"type": "string"}}, ["deleted", "taskId"]), delete_task,
         destructive=True, idempotent=True),
    Tool("list_my_goals", "List my goals", "Your own goals and the couple's shared ones, in full.", MYSPACE, NoArgs,
         _obj({"goals": {"type": "array", "items": SCHEMAS["Goal"]}}, ["goals"]), list_my_goals, read_only=True, idempotent=True),
    Tool("get_partner_status", "Partner's progress", "The other partner's My space as numbers only (done/total, streaks); never their goals or notes.",
         MYSPACE, NoArgs, SCHEMAS["PartnerStatus"], partner_status, read_only=True, idempotent=True),
    Tool("upload_file", "Upload a small file", f"Upload a JPEG, PNG, HEIC, WebP or PDF up to 1 MB as base64. {ATTACH}",
         FILES, UploadFile, FILE_REF, upload_file),
    Tool("create_upload_link", "Make an upload link", "For files over 1 MB (up to 15 MB): a single-use link to an upload page, "
         "good for 15 minutes. Give it to the member, then call get_upload with linkId. " + ATTACH, FILES, NoArgs,
         _obj({"linkId": {"type": "string"}, "url": {"type": "string"}, "expiresAt": {"type": "string", "format": "date-time"}},
              ["linkId", "url", "expiresAt"]), create_upload_link),
    Tool("get_upload", "Check an upload link", "Whether the member has uploaded through a link yet, and the file if so.", FILES, UploadId,
         _obj({"status": {"type": "string", "enum": ["waiting", "uploaded", "expired"]}, "file": FILE_REF}, ["status"]),
         get_upload, read_only=True, idempotent=True),
]}


def list_tools(ctx: Context) -> list[dict[str, Any]]:
    """Only the tools this connection's scopes allow."""
    return [t.listing() for t in TOOLS.values() if t.scope in ctx.scopes]


def _text(value: Any) -> list[dict[str, str]]:
    return [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}]


def _failed(message: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": message}], "isError": True}


def _problem_message(ctx: Context, e: Problem) -> str:
    if e.status == 403:
        return f"Your role ({ctx.caller.role}) can't do this."
    if e.status == 404:
        return "No such item that you can see. Check the id with a list tool."
    errors = e.extra.get("errors")
    details = "; ".join(f"{x['field']}: {x['message']}" for x in errors if isinstance(x, dict)) if isinstance(errors, list) else ""
    return f"{e.title}{f' ({details})' if details else ''}."


async def call_tool(ctx: Context, params: dict[str, Any]) -> dict[str, Any]:
    tool = TOOLS.get(str(params.get("name")))
    if tool is None:
        raise RpcError(-32602, f"Unknown tool {params.get('name')!r}; call tools/list for the tools this connection has.")
    if tool.scope not in ctx.scopes:
        return _failed(f"This connection wasn't given the {tool.scope} scope, so it can't use {tool.name}. "
                       f"To allow it, disconnect it in the app and connect again with \"{SCOPE_ADVICE[tool.scope]}\" ticked.")
    try:
        args = tool.input.model_validate(params.get("arguments") or {})
    except ValidationError as e:
        problems = "; ".join(f"{'.'.join(str(p) for p in err['loc']) or 'arguments'}: {err['msg']}" for err in e.errors())
        return _failed(f"Invalid arguments for {tool.name}: {problems}.")
    try:
        result = await tool.run(ctx, args)
    except ToolError as e:
        return _failed(str(e))
    except Problem as e:
        return _failed(_problem_message(ctx, e))
    return {"content": _text(result), "structuredContent": result}


# ── Resources ────────────────────────────────────────────────────────────────

RESOURCES: dict[str, tuple[str, str, View]] = {
    "workspace://tasks/overdue": ("Overdue tasks", "Tasks past their due date and not done.", "overdue"),
    "workspace://tasks/today": ("Due today", "Tasks due today.", "due_today"),
    "workspace://tasks/this-week": ("Due in the next 7 days", "Tasks due in the next 7 days, not done.", "due_next_7_days"),
    "workspace://tasks/mine": ("My tasks", "Tasks you own.", "mine"),
}


def list_resources(ctx: Context) -> list[dict[str, Any]]:
    if READ not in ctx.scopes:
        return []
    return [{"uri": uri, "name": uri.rsplit("/", 1)[1], "title": title, "description": description, "mimeType": "application/json"}
            for uri, (title, description, _) in RESOURCES.items()]


async def read_resource(ctx: Context, params: dict[str, Any]) -> dict[str, Any]:
    uri = str(params.get("uri"))
    if uri not in RESOURCES:
        raise RpcError(-32002, f"No resource {uri}; call resources/list.")
    if READ not in ctx.scopes:
        raise RpcError(-32002, f"This connection wasn't given the {READ} scope, so it can't read {uri}.")
    found = (await _view(ctx, RESOURCES[uri][2]))[:MAX_PAGE]
    body = {"tasks": found, "people": await _people(ctx, found)}
    return {"contents": [{"uri": uri, "mimeType": "application/json", "text": json.dumps(body, ensure_ascii=False)}]}
