"""The MCP server's tools and resources (#20). docs/api/mcp.md lists them.

A small set of task-shaped tools, not one per route. Each names the scope it
needs and carries the readOnly/destructive/idempotent hints; each runs as
the caller through the same domain functions (and so the same access
policy) as the HTTP routes. Results are structured, with output schemas
from docs/openapi.yaml (mcp_schemas.py); errors say what went wrong and
what to do about it.

Beyond tasks and My space: documents, shopping, Our Journey, decisions,
functions and the calendar, the budget, guests and vendors, each a few task-shaped tools.
The HTTP routes check the area (partners only, for most) before the domain
does the rest; _area makes the same check here. Uploads reach an item through
add_document, attach_shopping_file, set_memory_photo (and the add_ tools'
file ids), or an upload link made for that item.

Members, roles, invites and workspace settings are never here: the app only.
"""

import base64
import binascii
import datetime as dt
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Annotated, Any, Literal

import asyncpg
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from forever_api import access, budget, calendar, challenge, decisions, documents, files, guests, journey, myspace, shopping, tasks, uploads, vendors
from forever_api.oauth import SCOPE_LABELS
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


def _no_task(task_id: str) -> ToolError:
    return ToolError(f"No task {task_id} that you can see. Call list_tasks to find the right id.")


def _task_or_404(task: dict[str, Any] | None, task_id: str) -> dict[str, Any]:
    if task is None:
        raise _no_task(task_id)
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
        raise _no_task(a.task_id)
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


# The caller's own Forever Challenge (#64): the check-in, without Slack.

async def _own_challenge(ctx: Context) -> None:
    """The caller has a challenge. A tool never starts one: opening it in the app does."""
    if not access.may_use_my_space(ctx.caller.role):
        raise ToolError("Only partners have a My space.")
    if not await challenge.started(ctx.conn, ctx.caller):
        raise ToolError("You haven't started a Forever Challenge. Open it in the app to start one.")


async def get_my_challenge(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    await _own_challenge(ctx)
    return await challenge.get_challenge(ctx.conn, ctx.caller)


class LogChallengeDay(Args):
    date: dt.date | None = Field(default=None, description="A day of the challenge, up to today. Today (in India) if left out.")
    done: dict[str, bool] | None = Field(default=None, max_length=50, description="Rule id (from get_my_challenge) to done or not. "
                                         "Rules left out keep their state. A water rule goes by the amount, not by this.")
    water_ml: int | None = Field(default=None, ge=0, le=challenge.MAX_WATER_ML, description="The day's total water, replacing what was logged.")
    add_water_ml: int | None = Field(default=None, ge=1, le=challenge.MAX_WATER_ML, description="Water drunk on top of what was logged. Not with water_ml.")
    weight_kg: float | None = Field(default=None, gt=0, lt=500)
    note: str | None = Field(default=None, min_length=1, max_length=challenge.MAX_NOTE,
                             description="Added below any note already there. Only words the member asked to have written down.")


async def log_challenge_day(ctx: Context, a: LogChallengeDay) -> dict[str, Any]:
    await _own_challenge(ctx)
    if a.water_ml is not None and a.add_water_ml is not None:
        raise ToolError("Give water_ml (the day's total) or add_water_ml (more on top), not both.")
    given = {"done": a.done, "waterMl": a.water_ml, "addWaterMl": a.add_water_ml, "weightKg": a.weight_kg, "addNote": a.note}
    fields = {k: v for k, v in given.items() if v is not None}
    if not fields:
        raise ToolError("Nothing to log: give done, water_ml or add_water_ml, weight_kg or note.")
    return await challenge.log_day(ctx.conn, ctx.caller, a.date or tasks.today(), fields)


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


# ── Shared by the module tools ───────────────────────────────────────────────

AREA_NAMES = {"documents": "documents", "shopping": "shopping", "journey": "Our Journey", "decisions": "decisions", "budget": "the budget",
              "vendors": "vendors", "guests": "guests"}
TIME = r"^([01][0-9]|2[0-3]):[0-5][0-9]$"
Money = Annotated[int, Field(ge=0, description="Whole rupees.")]


def _area(ctx: Context, area: str, write: bool = False) -> None:
    """The area check the HTTP routes make before calling the domain."""
    if not (access.may_edit if write else access.may_read)(ctx.caller.role, area):
        raise ToolError(f"Your role ({ctx.caller.role}) can't {'change' if write else 'see'} {AREA_NAMES[area]}; that's for partners.")


def _camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(w.capitalize() for w in rest)


def _changes(a: BaseModel, skip: set[str], nullable: frozenset[str] = frozenset()) -> dict[str, Any]:
    """The fields the call set, as the domain's wire names; null only where the contract allows it."""
    out: dict[str, Any] = {}
    for field, value in a.model_dump(exclude_unset=True).items():
        if field in skip:
            continue
        if value is None and field not in nullable:
            raise ToolError(f"{field} can't be null; leave it out to keep its value.")
        out[_camel(field)] = value
    return out


def _found(item: dict[str, Any] | None, what: str, item_id: str, lister: str) -> dict[str, Any]:
    if item is None:
        raise ToolError(f"No {what} {item_id} that you can see. Call {lister} to find the right id.")
    return item


def _file_problem(e: Problem, file_id: str) -> ToolError | None:
    """files.attach's refusals, said so the model can fix them."""
    if e.status == 409 and e.type == "/problems/file-attached":
        return ToolError(f"File {file_id} already belongs to another item. Upload the file again for this one.")
    if e.status == 400 and e.title == "fileId must be a file you uploaded":
        return ToolError(f"No upload {file_id} of yours is waiting for an item. Upload it with upload_file (or create_upload_link), "
                         "then pass the id it returns; uploads nothing took are deleted after 24 hours.")
    return None


async def _attaching(file_id: str | None, run: Awaitable[dict[str, Any] | None]) -> dict[str, Any] | None:
    try:
        return await run
    except Problem as e:
        better = _file_problem(e, file_id or "")
        if better is not None and file_id:
            raise better from None
        raise


def _paged(key: str, items: list[Any], cursor: str | None, limit: int) -> dict[str, Any]:
    page, next_cursor = _page(items, cursor, limit)
    out: dict[str, Any] = {key: page}
    if next_cursor is not None:
        out["nextCursor"] = next_cursor
    return out


# ── Documents ────────────────────────────────────────────────────────────────

Folder = Literal["Contracts", "Receipts", "IDs", "Church", "Registration", "Other"]


class ListDocuments(Args):
    folder: Folder | None = Field(None, description="Only documents in this folder.")


async def list_documents(ctx: Context, a: ListDocuments) -> dict[str, Any]:
    _area(ctx, "documents")
    return {"documents": await documents.list_documents(ctx.conn, ctx.caller, a.folder)}


class AddDocument(Args):
    file_id: str = Field(description="The id upload_file returned, or file.id from get_upload.")
    name: str = Field(min_length=1, max_length=200, description="What the document is, e.g. Venue contract.")
    folder: Folder
    visibility: Literal["shared", "private"] = Field("shared", description="private: only you see it.")


async def add_document(ctx: Context, a: AddDocument) -> dict[str, Any]:
    _area(ctx, "documents", write=True)
    fields = {"name": a.name, "folder": a.folder, "visibility": a.visibility, "fileId": a.file_id}
    made = await _attaching(a.file_id, documents.create_document(ctx.conn, ctx.caller, fields))
    assert made is not None
    return made


# ── Shopping ─────────────────────────────────────────────────────────────────

Stage = Literal["idea", "ordered", "trial", "alteration", "ready"]
ShoppingList = Literal["Outfits", "Jewellery", "Gifts", "Church & ceremony", "Return gifts"]


class ListShopping(Args):
    stage: Stage | None = None
    shopping_list: ShoppingList | None = None


async def list_shopping(ctx: Context, a: ListShopping) -> dict[str, Any]:
    _area(ctx, "shopping")
    return {"items": await shopping.list_items(ctx.conn, ctx.caller, a.stage, a.shopping_list)}


class ShoppingFields(Args):
    stage: Stage | None = None
    price: Money | None = None
    store: str | None = Field(None, max_length=200)
    for_member: str | None = Field(None, max_length=120, description="Who it's for: a member id or a name.")
    function_id: str | None = Field(None, description="The function it's for, from list_functions.")
    pickup_date: dt.date | None = None
    trial_date: dt.date | None = None


class AddShoppingItem(ShoppingFields):
    title: str = Field(min_length=1, max_length=200)
    shopping_list: ShoppingList
    photo_file_id: str | None = Field(None, description="An upload of yours to use as its photo.")


async def add_shopping_item(ctx: Context, a: AddShoppingItem) -> dict[str, Any]:
    _area(ctx, "shopping", write=True)
    fields = {"list": a.shopping_list, **_changes(a, {"shopping_list"}, frozenset({"function_id", "photo_file_id", "pickup_date", "trial_date"}))}
    made = await _attaching(a.photo_file_id, shopping.create_item(ctx.conn, ctx.caller, fields))
    assert made is not None
    return made


class UpdateShoppingItem(ShoppingFields):
    item_id: str = Field(description="From list_shopping.")
    title: str | None = Field(None, min_length=1, max_length=200)


async def update_shopping_item(ctx: Context, a: UpdateShoppingItem) -> dict[str, Any]:
    _area(ctx, "shopping", write=True)
    fields = _changes(a, {"item_id"}, frozenset({"function_id", "pickup_date", "trial_date"}))
    if not fields:
        raise ToolError("Nothing to change: pass at least one field besides item_id.")
    found = await shopping.update_item(ctx.conn, ctx.settings.files, ctx.caller, a.item_id, fields)
    return _found(found, "shopping item", a.item_id, "list_shopping")


class AttachShoppingFile(Args):
    item_id: str = Field(description="From list_shopping.")
    file_id: str = Field(description="The id upload_file returned, or file.id from get_upload.")
    kind: Literal["photo", "receipt"]
    receipt_amount: Money | None = Field(None, description="For a receipt: what it says was paid.")


async def attach_shopping_file(ctx: Context, a: AttachShoppingFile) -> dict[str, Any]:
    _area(ctx, "shopping", write=True)
    fields: dict[str, Any] = {"photoFileId" if a.kind == "photo" else "receiptFileId": a.file_id}
    if a.receipt_amount is not None:
        if a.kind != "receipt":
            raise ToolError("receipt_amount goes with kind=receipt.")
        fields["receiptAmount"] = a.receipt_amount
    found = await _attaching(a.file_id, shopping.update_item(ctx.conn, ctx.settings.files, ctx.caller, a.item_id, fields))
    return _found(found, "shopping item", a.item_id, "list_shopping")


# ── Our Journey ──────────────────────────────────────────────────────────────

async def list_memories(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    _area(ctx, "journey")
    return {"memories": await journey.list_memories(ctx.conn, ctx.caller)}


class AddMemory(Args):
    title: str = Field(min_length=1, max_length=200)
    date: str = Field(description="2023-05-14, or looser: 2023-05 or 2023.")
    place: str | None = Field(None, max_length=200)
    story: str | None = Field(None, max_length=20000)
    photo_file_id: str | None = Field(None, description="An upload of yours to use as its photo.")


async def add_memory(ctx: Context, a: AddMemory) -> dict[str, Any]:
    _area(ctx, "journey", write=True)
    if not journey.is_memory_date(a.date):
        raise ToolError("date must look like 2023-05-14, 2023-05 or 2023.")
    fields = _changes(a, set(), frozenset({"photo_file_id"}))
    made = await _attaching(a.photo_file_id, journey.create_memory(ctx.conn, ctx.caller, fields))
    assert made is not None
    return made


class SetMemoryPhoto(Args):
    memory_id: str = Field(description="From list_memories.")
    file_id: str = Field(description="The id upload_file returned, or file.id from get_upload.")


async def set_memory_photo(ctx: Context, a: SetMemoryPhoto) -> dict[str, Any]:
    _area(ctx, "journey", write=True)
    found = await _attaching(a.file_id, journey.update_memory(ctx.conn, ctx.settings.files, ctx.caller, a.memory_id, {"photoFileId": a.file_id}))
    return _found(found, "memory", a.memory_id, "list_memories")


# ── Decisions ────────────────────────────────────────────────────────────────

async def list_decisions(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    _area(ctx, "decisions")
    return {"decisions": await decisions.list_decisions(ctx.conn, ctx.caller)}


Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class DecisionLink(Args):
    type: Literal["vendor", "function", "task", "budgetCategory"]
    id: str = Field(description="From list_vendors, list_functions, list_tasks or get_budget (a category's id).")


class AddDecision(Args):
    question: Text = Field(description="What is being decided, e.g. Which caterer?")
    options: list[Text] = Field(default_factory=list, max_length=20, description="What was weighed, in order.")
    chosen: Text | None = Field(None, description="The option they chose, written as in options. Leave it out while the decision is open.")
    deciders: list[str] = Field(default_factory=list, max_length=10, description='Who decides: "me", a partner\'s name or member id.')
    date: dt.date | None = Field(None, description="The day it was decided, with chosen; today if left out.")
    reason: str | None = Field(None, max_length=5000, description="Why, in the couple's own words.")
    link: DecisionLink | None = Field(None, description="What it is about.")


async def add_decision(ctx: Context, a: AddDecision) -> dict[str, Any]:
    _area(ctx, "decisions", write=True)
    if len(set(a.options)) != len(a.options):
        raise ToolError("Two options are the same; give each once.")
    fields: dict[str, Any] = {"question": a.question, "options": [{"label": o} for o in a.options],
                              "deciders": await _owner_ids(ctx, a.deciders), **({"date": a.date} if a.date else {}),
                              **({"reason": a.reason} if a.reason else {}), "link": a.link.model_dump() if a.link else None}
    if a.chosen is not None:
        if a.chosen not in a.options:
            raise ToolError("chosen must be one of options, written the same way.")
        fields["chosenIndex"] = a.options.index(a.chosen)
    return await decisions.create_decision(ctx.conn, ctx.caller, fields)


# ── Functions and the calendar ───────────────────────────────────────────────

async def list_functions(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    return {"functions": await calendar.list_functions(ctx.conn, ctx.caller)}


class GetCalendar(Args):
    start: dt.date = Field(description="First day, ISO date.")
    end: dt.date | None = Field(None, description="Last day, inclusive; defaults to 30 days after start. At most 366 days.")


async def get_calendar(ctx: Context, a: GetCalendar) -> dict[str, Any]:
    end = a.end or a.start + timedelta(days=30)
    if end < a.start or (end - a.start).days > calendar.MAX_CALENDAR_DAYS:
        raise ToolError(f"end must be on or after start, and at most {calendar.MAX_CALENDAR_DAYS} days later.")
    return {"entries": await calendar.get_calendar(ctx.conn, ctx.caller, a.start, end)}


class AddAppointment(Args):
    title: str = Field(min_length=1, max_length=200, description="e.g. Dress fitting, Cake tasting.")
    date: dt.date
    time: str | None = Field(None, pattern=TIME, description="24-hour HH:MM, India time.")
    time_note: str | None = Field(None, max_length=200)
    place: str | None = Field(None, max_length=300)
    who: list[str] = Field([], max_length=20, description="'me', member ids, or member names.")
    function_id: str | None = Field(None, description="The function it's for, from list_functions.")


async def add_appointment(ctx: Context, a: AddAppointment) -> dict[str, Any]:
    if not access.may_change_events(ctx.caller.role):
        raise ToolError(f"Your role ({ctx.caller.role}) can't add appointments; that's for partners.")
    fields = _changes(a, {"who"}, frozenset({"time", "time_note", "place", "function_id"}))
    fields["who"] = await _owner_ids(ctx, a.who)
    try:
        return await calendar.create_event(ctx.conn, ctx.caller, fields)
    except Problem as e:
        if e.status == 400 and "function" in e.title.lower():
            raise ToolError(f"No function {a.function_id}. Call list_functions for the ids.") from None
        raise


# ── Budget ───────────────────────────────────────────────────────────────────

async def get_budget(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    _area(ctx, "budget")
    return await budget.get_budget(ctx.conn, ctx.caller)


class RecordBudgetPayment(Args):
    item_id: str = Field(description="A budget item's id, from get_budget's categories[].items[].")
    spent: Money
    date: dt.date | None = None
    note: str | None = Field(None, max_length=2000)
    source_id: str | None = Field(None, max_length=100, description="Who paid: a source's id, from get_budget's sources[].")


async def record_budget_payment(ctx: Context, a: RecordBudgetPayment) -> dict[str, Any]:
    _area(ctx, "budget", write=True)
    fields = _changes(a, {"item_id"}, frozenset({"date", "note", "source_id"}))
    try:
        made = await budget.create_payment(ctx.conn, ctx.caller, a.item_id, fields)
    except Problem as e:
        if e.type == "/problems/validation":
            raise ToolError(f"No source {a.source_id}. Call get_budget for the sources' ids.") from None
        raise
    return _found(made, "budget item", a.item_id, "get_budget")


# ── Guests ───────────────────────────────────────────────────────────────────

Side = Literal["bride", "groom", "friends"]
Rsvp = Literal["yes", "no", "maybe", "pending"]


class FindGuests(Args):
    q: str | None = Field(None, max_length=120, description="Search name, household, city or relation.")
    side: Side | None = None
    function_id: str | None = Field(None, description="Only guests invited to this function.")
    rsvp: Rsvp | None = Field(None, description="Only guests who answered this (for function_id, if given).")
    tag: str | None = Field(None, max_length=40, description="e.g. VIP, Elder, Kids.")
    cursor: str | None = Field(None, description="nextCursor from the previous page.")
    limit: int = Field(DEFAULT_PAGE, ge=1, le=MAX_PAGE)


async def find_guests(ctx: Context, a: FindGuests) -> dict[str, Any]:
    _area(ctx, "guests")
    found = await guests.list_guests(ctx.conn, ctx.caller, side=a.side, function_id=a.function_id, rsvp=a.rsvp, tag=a.tag, q=a.q or None)
    return _paged("guests", found, a.cursor, a.limit)


async def get_guest_summary(ctx: Context, _a: NoArgs) -> dict[str, Any]:
    _area(ctx, "guests")
    return await guests.summary(ctx.conn, ctx.caller)


class SetRsvp(Args):
    guest_id: str = Field(description="From find_guests.")
    function_id: str = Field(description="A guest function, from list_functions (guestEvent true).")
    rsvp: Rsvp
    whole_household: bool = Field(False, description="Answer for everyone in the guest's household.")


async def set_rsvp(ctx: Context, a: SetRsvp) -> dict[str, Any]:
    _area(ctx, "guests")
    guest = _found(await guests.get_guest(ctx.conn, ctx.caller, a.guest_id), "guest", a.guest_id, "find_guests")
    try:
        if a.whole_household:
            household = await guests.set_household_rsvp(ctx.conn, ctx.caller, guest["householdId"], a.function_id, a.rsvp)
            ids = household["guestIds"] if household else []
        else:
            ids = [a.guest_id] if await guests.set_rsvp(ctx.conn, ctx.caller, a.guest_id, a.function_id, a.rsvp) else []
    except Problem as e:
        if e.status == 404:
            raise ToolError(f"No function {a.function_id}. Call list_functions; RSVPs are for functions with guestEvent true.") from None
        if e.status == 409:
            raise ToolError("That function takes no RSVPs (guestEvent is false). Call list_functions for the guest functions.") from None
        raise
    answered = [await guests.get_guest(ctx.conn, ctx.caller, i) for i in ids]
    return {"guests": [g for g in answered if g is not None]}


class AddGuest(Args):
    name: str = Field(min_length=1, max_length=120, description="One invitation line: a person or a couple.")
    household_id: str | None = Field(None, description="An existing household, from a guest's householdId. Or give household_name and side.")
    household_name: str | None = Field(None, min_length=1, max_length=120, description="A new household, e.g. The Mathews.")
    side: Side | None = Field(None, description="For a new household.")
    headcount: int = Field(1, ge=1, le=50)
    relation: str | None = Field(None, max_length=120)
    city: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=40)
    diet: Literal["Non-veg", "Veg", "Vegan", "No beef", "No pork"] | None = None
    tags: list[Annotated[str, Field(min_length=1, max_length=40)]] | None = Field(None, max_length=20)
    rsvp: dict[str, Rsvp] | None = Field(None, description="Guest function id to answer; functions left out are not invited.")


async def add_guest(ctx: Context, a: AddGuest) -> dict[str, Any]:
    _area(ctx, "guests")
    if (a.household_id is None) == (a.household_name is None):
        raise ToolError("Give household_id (an existing household) or household_name and side (a new one), not both.")
    if a.household_name is not None and a.side is None:
        raise ToolError("A new household needs a side: bride, groom or friends.")
    fields = _changes(a, {"household_name", "side"})
    try:
        async with ctx.conn.transaction():
            if a.household_name is not None:
                made = await guests.create_household(ctx.conn, ctx.caller, {"name": a.household_name, "side": a.side})
                fields["householdId"] = made["id"]
            return await guests.create_guest(ctx.conn, ctx.caller, fields)
    except Problem as e:
        if e.status == 400 and "householdId" in e.title:
            raise ToolError(f"No household {a.household_id} that you can see. Use a guest's householdId from find_guests.") from None
        if e.status == 403 and a.household_name is not None and access.may_change_guests(ctx.caller.role):
            sides = await ctx.conn.fetchval("SELECT scope_sides FROM members WHERE id = $1", ctx.caller.member_id) or []
            raise ToolError(f"You can add households only on your sides: {', '.join(sides) or 'none'}.") from None
        raise


# ── Vendors ──────────────────────────────────────────────────────────────────

VendorStatus = Literal["researching", "contacted", "quote", "booked", "rejected"]


class ListVendors(Args):
    status: VendorStatus | None = None
    category: str | None = Field(None, max_length=60, description="e.g. Photography, Catering.")


async def list_vendors(ctx: Context, a: ListVendors) -> dict[str, Any]:
    _area(ctx, "vendors")
    return {"vendors": await vendors.list_vendors(ctx.conn, ctx.caller, a.status, a.category)}


class VendorFields(Args):
    status: VendorStatus | None = None
    quote: Money | None = None
    rating: int | None = Field(None, ge=0, le=5)
    contact: str | None = Field(None, max_length=200)
    phone: str | None = Field(None, max_length=200)
    instagram: str | None = Field(None, max_length=200)
    function_ids: list[str] | None = Field(None, max_length=50, description="The functions it serves, from list_functions.")
    next_step: str | None = Field(None, max_length=200)
    note: str | None = Field(None, max_length=4000)


class AddVendor(VendorFields):
    name: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=60, description="e.g. Photography, Catering.")


def _vendor_problem(e: Problem) -> ToolError | None:
    if e.status == 400 and "functionIds" in e.title:
        return ToolError("Some function_ids aren't this wedding's functions. Call list_functions for the ids.")
    return None


async def add_vendor(ctx: Context, a: AddVendor) -> dict[str, Any]:
    _area(ctx, "vendors", write=True)
    try:
        return await vendors.create_vendor(ctx.conn, ctx.caller, _changes(a, set()))
    except Problem as e:
        raise (_vendor_problem(e) or e) from None


class UpdateVendor(VendorFields):
    vendor_id: str = Field(description="From list_vendors.")
    name: str | None = Field(None, min_length=1, max_length=120)
    category: str | None = Field(None, min_length=1, max_length=60)


async def update_vendor(ctx: Context, a: UpdateVendor) -> dict[str, Any]:
    _area(ctx, "vendors", write=True)
    fields = _changes(a, {"vendor_id"})
    if not fields:
        raise ToolError("Nothing to change: pass at least one field besides vendor_id.")
    try:
        found = await vendors.update_vendor(ctx.conn, ctx.caller, a.vendor_id, fields)
    except Problem as e:
        raise (_vendor_problem(e) or e) from None
    return _found(found, "vendor", a.vendor_id, "list_vendors")


class AddVendorPayment(Args):
    vendor_id: str = Field(description="From list_vendors.")
    amount: Money
    due: dt.date
    instalment: str | None = Field(None, max_length=60, description="e.g. Advance, Balance.")
    paid_on: dt.date | None = Field(None, description="When it was paid; leave out while it's unpaid.")


async def add_vendor_payment(ctx: Context, a: AddVendorPayment) -> dict[str, Any]:
    _area(ctx, "vendors", write=True)
    made = await vendors.create_payment(ctx.conn, ctx.caller, a.vendor_id, _changes(a, {"vendor_id"}, frozenset({"paid_on"})))
    return _found(made, "vendor", a.vendor_id, "list_vendors")


class MarkVendorPaymentPaid(Args):
    payment_id: str = Field(description="From a vendor's payments, in list_vendors.")
    paid: bool = Field(True, description="false marks it unpaid again.")
    paid_on: dt.date | None = Field(None, description="Defaults to today (India time).")


async def mark_vendor_payment_paid(ctx: Context, a: MarkVendorPaymentPaid) -> dict[str, Any]:
    _area(ctx, "vendors", write=True)
    paid_on = (a.paid_on or tasks.today()) if a.paid else None
    found = await vendors.update_payment(ctx.conn, ctx.caller, a.payment_id, {"paidOn": paid_on})
    return _found(found, "vendor payment", a.payment_id, "list_vendors")


# ── Upload links for an item ─────────────────────────────────────────────────

class UploadFor(Args):
    kind: uploads.TargetKind = Field(description="shopping_photo, shopping_receipt or memory_photo (with item_id), or document (with name and folder).")
    item_id: str | None = Field(None, description="The shopping item (list_shopping) or memory (list_memories).")
    name: str | None = Field(None, min_length=1, max_length=200, description="For a new document.")
    folder: Folder | None = Field(None, description="For a new document.")
    visibility: Literal["shared", "private"] = Field("shared", description="For a new document.")


class CreateUploadLink(Args):
    for_item: UploadFor | None = Field(None, description="What the file is for: it goes there as soon as it's uploaded. Needs workspace:write too.")


def _target(a: UploadFor) -> dict[str, Any]:
    if a.kind == "document":
        if a.name is None or a.folder is None or a.item_id is not None:
            raise ToolError("A document link needs name and folder (and no item_id): the upload becomes a new document.")
        return {"kind": a.kind, "name": a.name, "folder": a.folder, "visibility": a.visibility}
    if a.item_id is None:
        lister = "list_memories" if a.kind == "memory_photo" else "list_shopping"
        raise ToolError(f"A {a.kind} link needs item_id, from {lister}.")
    return {"kind": a.kind, "itemId": a.item_id}


async def create_upload_link(ctx: Context, a: CreateUploadLink) -> dict[str, Any]:
    _store(ctx)
    assert ctx.caller.via is not None
    target = None
    if a.for_item is not None:
        if WRITE not in ctx.scopes:
            raise ToolError(f"Uploading straight to an item needs the {WRITE} scope too. Leave out for_item, or connect again "
                            f"with \"{SCOPE_LABELS[WRITE]}\" ticked.")
        target = _target(a.for_item)
    try:
        return await uploads.create_link(ctx.conn, ctx.caller, ctx.origin, target)
    except Problem as e:
        if e.status == 404 and target is not None:
            lister = "list_memories" if target["kind"] == "memory_photo" else "list_shopping"
            raise ToolError(f"No item {target.get('itemId')} that you can see for a {target['kind']}. Call {lister} to find the right id.") from None
        if e.status == 403:
            raise ToolError(f"Your role ({ctx.caller.role}) can't change that; it's for partners.") from None
        raise


class UploadId(Args):
    link_id: str = Field(description="linkId from create_upload_link.")


async def get_upload(ctx: Context, a: UploadId) -> dict[str, Any]:
    assert ctx.caller.via is not None
    found = await uploads.link_status(ctx.conn, ctx.caller, a.link_id)
    if found is None:
        raise ToolError(f"No upload link {a.link_id} from this connection. Call create_upload_link for a new one.")
    return found


ATTACH = ("Every file must belong to an item: pass its id to add_document, attach_shopping_file, add_shopping_item, add_memory or "
          "set_memory_photo. An upload nothing takes is deleted after 24 hours.")
FILE_REF = SCHEMAS["FileRef"]


def _list(key: str, schema: str, paged: bool = False) -> dict[str, Any]:
    properties: dict[str, Any] = {key: {"type": "array", "items": SCHEMAS[schema]}}
    if paged:
        properties["nextCursor"] = {"type": "string"}
    return _obj(properties, [key])


def _read(name: str, title: str, description: str, scope_: str, args: type[BaseModel], output: dict[str, Any], run: Run) -> Tool:
    return Tool(name, title, description, scope_, args, output, run, read_only=True, idempotent=True)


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
    _read("get_my_challenge", "Get my challenge", "Your own Forever Challenge: its rules with their ids, every day's log, and streaks.",
          MYSPACE, NoArgs, SCHEMAS["Challenge"], get_my_challenge),
    Tool("log_challenge_day", "Log a challenge day", "Log your own challenge day: rules done, water, weight or a note. Log only what the member said "
         "they did; ask when it's unclear. Returns the day as saved.", MYSPACE, LogChallengeDay, SCHEMAS["DayLog"], log_challenge_day),
    # Documents and shopping (partners).
    _read("list_documents", "List documents", "The documents vault: shared documents and your private ones, newest first.",
          READ, ListDocuments, _list("documents", "Document"), list_documents),
    Tool("add_document", "Add a document", "File an upload in the documents vault (contracts, receipts, IDs...). " + ATTACH,
         WRITE, AddDocument, SCHEMAS["Document"], add_document),
    _read("list_shopping", "List shopping", "Outfits, jewellery and gifts, with stage, photo and receipt. Surprises hidden from you aren't listed.",
          READ, ListShopping, _list("items", "ShoppingItem"), list_shopping),
    Tool("add_shopping_item", "Add a shopping item", "Add an outfit, piece of jewellery or gift, optionally with an uploaded photo.",
         WRITE, AddShoppingItem, SCHEMAS["ShoppingItem"], add_shopping_item),
    Tool("update_shopping_item", "Update a shopping item", "Change a shopping item's stage, price, store or dates; fields left out keep their values.",
         WRITE, UpdateShoppingItem, SCHEMAS["ShoppingItem"], update_shopping_item, idempotent=True),
    Tool("attach_shopping_file", "Attach a photo or receipt", "Give an upload to a shopping item as its photo or receipt. "
         "Replaces (and deletes) the one it had.", WRITE, AttachShoppingFile, SCHEMAS["ShoppingItem"], attach_shopping_file,
         destructive=True, idempotent=True),
    # Our Journey (partners).
    _read("list_memories", "List memories", "Our Journey: the couple's memories, oldest first.", READ, NoArgs, _list("memories", "Memory"), list_memories),
    Tool("add_memory", "Add a memory", "Add a memory to Our Journey, optionally with an uploaded photo.", WRITE, AddMemory, SCHEMAS["Memory"], add_memory),
    Tool("set_memory_photo", "Set a memory's photo", "Give an upload to a memory as its photo. Replaces (and deletes) the one it had.",
         WRITE, SetMemoryPhoto, SCHEMAS["Memory"], set_memory_photo, destructive=True, idempotent=True),
    # Decisions (partners).
    _read("list_decisions", "List decisions", "What the couple decided and what is still open (chosenOptionId null), open ones first: the options, "
          "the chosen one, who decided, when and why.", READ, NoArgs, _list("decisions", "Decision"), list_decisions),
    Tool("add_decision", "Log a decision", "Log a decision with its options, the one chosen, who decided and why, or leave it open without chosen. "
         "Record only what the couple said.", WRITE, AddDecision, SCHEMAS["Decision"], add_decision),
    # Functions and the calendar.
    _read("list_functions", "List functions", "The wedding's functions (ceremony, reception...) you can see, by date; their ids are function_id elsewhere.",
          READ, NoArgs, _list("functions", "WeddingFunction"), list_functions),
    _read("get_calendar", "Get the calendar", "Functions, appointments and dated tasks you can see between two dates.",
          READ, GetCalendar, _list("entries", "CalendarEntry"), get_calendar),
    Tool("add_appointment", "Add an appointment", "Add an appointment (a fitting, a tasting, a meeting) to the calendar. Partners only.",
         WRITE, AddAppointment, SCHEMAS["CalendarEvent"], add_appointment),
    # Budget (partners).
    _read("get_budget", "Get the budget", "The budget sheet: categories, items, payments, contributions and totals, in whole rupees.",
          READ, NoArgs, SCHEMAS["Budget"], get_budget),
    Tool("record_budget_payment", "Record a payment", "Record money spent against a budget item.",
         WRITE, RecordBudgetPayment, SCHEMAS["Payment"], record_budget_payment),
    # Guests.
    _read("find_guests", "Find guests", "Guests you can see, searched and filtered. Paginated: pass nextCursor back as cursor for more.",
          READ, FindGuests, _list("guests", "Guest", paged=True), find_guests),
    _read("get_guest_summary", "Guest numbers", "Headcounts over the guests you can see: invited, confirmed, declined, pending, by side and by function.",
          READ, NoArgs, SCHEMAS["GuestSummary"], get_guest_summary),
    Tool("add_guest", "Add a guest", "Add a guest to an existing household, or to a new one.", WRITE, AddGuest, SCHEMAS["Guest"], add_guest),
    Tool("set_rsvp", "Set an RSVP", "Record a guest's answer for one function, or the whole household's; returns the guests answered for.",
         WRITE, SetRsvp, _list("guests", "Guest"), set_rsvp, idempotent=True),
    # Vendors (partners).
    _read("list_vendors", "List vendors", "Vendors with their quotes, payments, paid and balance.", READ, ListVendors, _list("vendors", "Vendor"), list_vendors),
    Tool("add_vendor", "Add a vendor", "Add a vendor you're considering or have booked.", WRITE, AddVendor, SCHEMAS["Vendor"], add_vendor),
    Tool("update_vendor", "Update a vendor", "Change a vendor's status, quote, next step or other fields; fields left out keep their values.",
         WRITE, UpdateVendor, SCHEMAS["Vendor"], update_vendor, idempotent=True),
    Tool("add_vendor_payment", "Add a vendor payment", "Add an instalment owed to a vendor (paid, if paid_on is given).",
         WRITE, AddVendorPayment, SCHEMAS["VendorPayment"], add_vendor_payment),
    Tool("mark_vendor_payment_paid", "Mark a vendor payment paid", "Mark an instalment paid (today unless paid_on says otherwise), or unpaid again.",
         WRITE, MarkVendorPaymentPaid, SCHEMAS["VendorPayment"], mark_vendor_payment_paid, idempotent=True),
    # Files.
    Tool("upload_file", "Upload a small file", f"Upload a JPEG, PNG, HEIC, WebP or PDF up to 1 MB as base64. {ATTACH}",
         FILES, UploadFile, FILE_REF, upload_file),
    Tool("create_upload_link", "Make an upload link", "For files over 1 MB (up to 15 MB): a single-use link to an upload page, "
         "good for 15 minutes. Give it to the member, then call get_upload with linkId. With for_item, the file goes straight to "
         "that item; without it, " + ATTACH[0].lower() + ATTACH[1:], FILES, CreateUploadLink,
         _obj({"linkId": {"type": "string"}, "url": {"type": "string"}, "expiresAt": {"type": "string", "format": "date-time"},
               "for": {"type": "string", "description": "What the upload page says the file is for."}},
              ["linkId", "url", "expiresAt"]), create_upload_link),
    Tool("get_upload", "Check an upload link", "Whether the member has uploaded through a link yet, the file if so, and the item it went to.",
         FILES, UploadId,
         _obj({"status": {"type": "string", "enum": ["waiting", "uploaded", "expired"]}, "file": FILE_REF,
               "for": {"type": "string"},
               "attachedTo": _obj({"type": {"type": "string"}, "id": {"type": "string"}}, ["type", "id"]),
               "attachError": {"type": "string", "description": "Why the file couldn't go to its item; it waits, unattached, for 24 hours."}},
              ["status"]),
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
                       f"To allow it, disconnect it in the app and connect again with \"{SCOPE_LABELS[tool.scope]}\" ticked.")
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
