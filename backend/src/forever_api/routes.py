"""Sign-in, session and membership routes (#6).

Every route on `private` needs a live session: the router-level dependency
refuses anything else with 401, so a route added later can't forget it. Only
health, the two Google routes, the calendar feed and Slack's events are public.
"""

import datetime
import json
import re
import urllib.parse
from collections.abc import AsyncIterator
from typing import Annotated, Literal

import asyncpg
from fastapi import APIRouter, BackgroundTasks, Depends, Path, Query, Request, Response
from fastapi.responses import RedirectResponse
from starlette.datastructures import UploadFile
from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, field_validator

from forever_api import access, activity, alert_recipients, alerts, budget, calendar, calendar_feed, challenge, checkins, db, decisions, documents, files, google, grooming, guests, habits, ids, honeymoon, journal, journey, logistics, membership, myspace, oauth, sessions, shopping, slack, tasks, vendors
from forever_api.config import Settings
from forever_api.storage import FileStore
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden, invite_only, not_found, problem, unauthenticated


def settings_of(request: Request) -> Settings:
    return request.app.state.settings_for(request)


async def connection(request: Request) -> AsyncIterator[asyncpg.Connection]:
    async with db.connect(settings_of(request).database_url) as conn:
        yield conn


Conn = Annotated[asyncpg.Connection, Depends(connection)]


def session_token(request: Request) -> str:
    """The session cookie, checked before any database connection is opened:
    one that can't be a token is refused without a query."""
    token = request.cookies.get(sessions.SESSION_COOKIE)
    if not token or not ids.could_be_token(token):
        raise unauthenticated()
    return token


async def current_caller(
    request: Request, token: Annotated[str, Depends(session_token)], conn: Conn
) -> Caller:
    found = await sessions.session_user(conn, token)
    if found is None:
        raise unauthenticated()
    caller = await membership.caller_for(conn, found.user_id)
    if caller is None:
        # Signed in but refused a workspace (#31). Someone removed from one has
        # no session left (membership.remove_member), so they get the 401 above.
        raise invite_only()
    if found.renewed:
        # The app's middleware re-sets the cookie on whatever response goes
        # out, including problems and routes that return a Response.
        request.state.renewed_session = token
    return caller


CurrentCaller = Annotated[Caller, Depends(current_caller)]

public = APIRouter()
private = APIRouter(dependencies=[Depends(current_caller)])


# ── Google sign-in ───────────────────────────────────────────────────────────

def _safe_return_to(value: str) -> str:
    """Only app paths: no other origins, no protocol-relative tricks."""
    if (
        not value.startswith("/")
        or value.startswith("//")
        or value.startswith("/\\")
        or any(ord(c) < 0x20 or c == "\\" for c in value)
    ):
        raise Problem(400, "/problems/validation", "returnTo must be a path in this app")
    return value


def _sign_in_settings(request: Request) -> Settings:
    settings = settings_of(request)
    if settings.google is None or not settings.session_secret or settings.fetch_json is None:
        raise Problem(503, "/problems/unavailable", "Sign-in isn't set up")
    return settings


@public.get("/auth/google/start")
async def start_google_sign_in(request: Request, returnTo: str = "/"):
    settings = _sign_in_settings(request)
    assert settings.google is not None
    pending = sessions.PendingSignIn(sessions.new_state(), google.new_pkce_verifier(), _safe_return_to(returnTo))
    response = RedirectResponse(google.consent_url(settings.google, pending.state, pending.verifier), 302)
    sessions.set_state_cookie(response, sessions.seal_pending(settings.session_secret, pending))
    return response


@public.get("/auth/google/callback")
async def finish_google_sign_in(request: Request, state: str, code: str | None = None, error: str | None = None):
    settings = _sign_in_settings(request)
    assert settings.google is not None and settings.fetch_json is not None
    pending = sessions.open_pending(settings.session_secret, request.cookies.get(sessions.STATE_COOKIE))
    if pending is None or not _same(pending.state, state):
        raise Problem(400, "/problems/sign-in-failed", "This sign-in expired or wasn't started here; try again")
    if error is not None or not code:  # e.g. access_denied: cancelled at Google
        raise Problem(400, "/problems/sign-in-failed", "Sign-in was cancelled at Google")
    try:
        who = await google.identify(settings.google, settings.fetch_json, code, pending.verifier)
    except google.SignInFailed as e:
        raise Problem(400, "/problems/sign-in-failed", str(e)) from e

    async with db.connect(settings.database_url) as conn:
        user_id = await membership.sign_in(conn, who, settings.workspace_creators)
        token = await sessions.start_session(conn, user_id, request.headers.get("user-agent"))

    response = RedirectResponse(pending.return_to, 302)
    sessions.set_session_cookie(response, token)
    sessions.clear_state_cookie(response)
    return response


def _same(a: str, b: str) -> bool:
    import hmac

    return hmac.compare_digest(a.encode(), b.encode())


# Public, but needs a live session: someone signed in without a workspace (#31)
# must be able to sign out too.
@public.post("/auth/signout", status_code=204)
async def sign_out(token: Annotated[str, Depends(session_token)], conn: Conn):
    if await sessions.session_user(conn, token) is None:
        raise unauthenticated()
    await sessions.end_session(conn, token)
    response = Response(status_code=204)
    sessions.clear_session_cookie(response)
    return response


# ── The signed-in member ─────────────────────────────────────────────────────

@private.get("/me")
async def get_me(caller: CurrentCaller, conn: Conn):
    return {
        "member": await membership.member(conn, caller.workspace_id, caller.member_id),
        "workspace": await membership.workspace(conn, caller.workspace_id),
        "can": access.can(caller.role),
        "onboarding": await membership.onboarding_due(conn, caller),
        "personalOnboardedAt": await membership.personal_onboarded_at(conn, caller),
    }


@private.post("/me/onboarding")
async def finish_personal_onboarding(caller: CurrentCaller, conn: Conn):
    """Record that the caller finished their personal steps of Onboarding (#39); partners only."""
    _require(access.may_onboard_personally(caller.role))
    await membership.finish_personal_onboarding(conn, caller)
    return await get_me(caller, conn)


# ── Connected MCP clients (#20) ──────────────────────────────────────────────

@private.get("/me/connections")
async def list_connections(caller: CurrentCaller, conn: Conn):
    return await oauth.connections(conn, caller.user_id)


@private.delete("/me/connections/{connectionId}", status_code=204)
async def revoke_connection(connectionId: str, caller: CurrentCaller, conn: Conn):
    if not await oauth.revoke_connection(conn, caller.user_id, connectionId):
        raise not_found()
    return Response(status_code=204)


# ── The calendar feed (#22) ──────────────────────────────────────────────────

@private.get("/me/calendar-feed")
async def get_calendar_feed(caller: CurrentCaller, conn: Conn):
    found = await calendar_feed.link(conn, caller)
    # No link is 204, not 404: an ordinary state, not a missing resource.
    return found if found is not None else Response(status_code=204)


@private.post("/me/calendar-feed", status_code=201)
async def create_calendar_feed(request: Request, caller: CurrentCaller, conn: Conn):
    return await calendar_feed.make_link(conn, caller, f"{request.url.scheme}://{request.url.netloc}")


@private.delete("/me/calendar-feed", status_code=204)
async def revoke_calendar_feed(caller: CurrentCaller, conn: Conn):
    if not await calendar_feed.revoke_link(conn, caller):
        raise not_found()
    return Response(status_code=204)


@public.get("/calendar/feed/{token}.ics")
async def get_calendar_feed_ics(request: Request, token: str):
    # No session: the token is the credential. One that can't be a token
    # is a 404 before a connection is opened, so it costs no query (#19).
    if not ids.could_be_token(token):
        raise not_found()
    async with db.connect(settings_of(request).database_url) as conn:
        body = await calendar_feed.feed(conn, token)
    if body is None:
        raise not_found()
    return Response(body, media_type="text/calendar; charset=utf-8", headers={"Cache-Control": "private, no-store"})


# ── Email alerts (#64) ───────────────────────────────────────────────────────

AlertDays = Annotated[
    list[Annotated[int, Field(strict=True, ge=0, le=alerts.MAX_DAYS_AHEAD)]], Field(max_length=alerts.MAX_CHOICES)
]


class AlertDaysByKind(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task: AlertDays
    vendor_payment: AlertDays
    function: AlertDays
    shopping: AlertDays

    def by_kind(self) -> dict[access.AlertKind, list[int]]:
        return {"task": self.task, "vendor_payment": self.vendor_payment, "function": self.function, "shopping": self.shopping}


class AlertsInput(BaseModel):
    """docs/openapi.yaml AlertsInput: all of it, every time."""

    model_config = ConfigDict(extra="forbid")

    enabled: bool
    days: AlertDaysByKind
    toSelf: bool | None = None  # left out: as it was


class ItemAlertInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    days: AlertDays


@private.get("/me/alerts")
async def get_alerts(request: Request, caller: CurrentCaller, conn: Conn):
    return await _alerts(request, caller, conn)


async def _alerts(request: Request, caller: Caller, conn: asyncpg.Connection):
    return {**await alerts.get_alerts(conn, settings_of(request), caller), "recipients": await alert_recipients.listed(conn, caller)}


@private.put("/me/alerts")
async def save_alerts(request: Request, body: AlertsInput, caller: CurrentCaller, conn: Conn):
    if body.toSelf is False:
        _require(access.may_add_alert_recipients(caller.role))
    await alerts.save_alerts(conn, caller, body.enabled, body.days.by_kind(), body.toSelf)
    return await _alerts(request, caller, conn)


@private.put("/me/alerts/items/{kind}/{alertItemId}")
async def set_item_alert(kind: access.AlertKind, alertItemId: str, body: ItemAlertInput, caller: CurrentCaller, conn: Conn):
    saved = await alerts.set_item(conn, caller, kind, alertItemId, body.days)
    if saved is None:
        raise not_found()
    return saved


@private.delete("/me/alerts/items/{kind}/{alertItemId}", status_code=204)
async def clear_item_alert(kind: access.AlertKind, alertItemId: str, caller: CurrentCaller, conn: Conn):
    await alerts.clear_item(conn, caller, kind, alertItemId)
    return Response(status_code=204)


@private.post("/me/alerts/test", status_code=204)
async def send_test_alert(request: Request, caller: CurrentCaller, conn: Conn):
    settings = settings_of(request)
    if settings.alerts is None or settings.fetch_json is None:
        raise Problem(503, "/problems/unavailable", "Email alerts aren't set up")
    if not await alerts.claim_test(conn, caller):
        return problem(429, "/problems/rate-limited", "You asked for a test a moment ago; try again in a minute",
                       headers={"Retry-After": str(alerts.TEST_EVERY_SECONDS)})
    try:
        await alerts.send_test(conn, settings, caller)
    except alerts.EmailFailed as exc:
        raise Problem(502, "/problems/email-failed", "The email service didn't accept the test. Try again later.") from exc
    return Response(status_code=204)


# Who else a Partner's go to.

RecipientName = Annotated[str, AfterValidator(alert_recipients.tidy_name)]
RecipientEmail = Annotated[str, AfterValidator(alert_recipients.tidy_email)]


class AlertRecipientInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: RecipientName
    email: RecipientEmail


class AlertRecipientPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: RecipientName = ""
    email: RecipientEmail = ""
    paused: bool = False


def _too_soon(exc: alert_recipients.TooSoon):
    return problem(429, "/problems/rate-limited", exc.title, headers={"Retry-After": str(exc.seconds)})


@private.post("/me/alerts/recipients", status_code=201)
async def add_alert_recipient(request: Request, body: AlertRecipientInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_add_alert_recipients(caller.role))
    try:
        return await alert_recipients.add(conn, settings_of(request), caller, body.name, body.email)
    except alert_recipients.TooSoon as exc:
        return _too_soon(exc)


@private.patch("/me/alerts/recipients/{recipientId}")
async def update_alert_recipient(request: Request, recipientId: str, body: AlertRecipientPatch, caller: CurrentCaller, conn: Conn):
    _require(access.may_add_alert_recipients(caller.role))
    try:
        return await alert_recipients.change(conn, settings_of(request), caller, recipientId, body.model_dump(exclude_unset=True))
    except alert_recipients.TooSoon as exc:
        return _too_soon(exc)


@private.delete("/me/alerts/recipients/{recipientId}", status_code=204)
async def remove_alert_recipient(recipientId: str, caller: CurrentCaller, conn: Conn):
    _require(access.may_add_alert_recipients(caller.role))
    if not await alert_recipients.remove(conn, caller, recipientId):
        raise not_found()
    return Response(status_code=204)


@private.post("/me/alerts/recipients/{recipientId}/confirmation")
async def ask_alert_recipient_again(request: Request, recipientId: str, caller: CurrentCaller, conn: Conn):
    _require(access.may_add_alert_recipients(caller.role))
    try:
        return await alert_recipients.ask_again(conn, settings_of(request), caller, recipientId)
    except alert_recipients.TooSoon as exc:
        return _too_soon(exc)
    except alerts.EmailFailed as exc:
        raise Problem(502, "/problems/email-failed", "The email service didn't accept the email. Check the address, or try again later.") from exc


@private.get("/activity")
async def list_activity(
    caller: CurrentCaller, conn: Conn, limit: Annotated[int, Query(ge=1, le=200)] = 50, before: AwareDatetime | None = None,
):
    return await activity.recent(conn, caller, limit, before)


# ── Workspace and members ────────────────────────────────────────────────────

def _require(allowed: bool) -> None:
    if not allowed:
        raise forbidden()


@private.get("/workspace")
async def get_workspace(caller: CurrentCaller, conn: Conn):
    _require(access.may_read(caller.role, "workspace"))
    return await membership.workspace(conn, caller.workspace_id)


@private.get("/members")
async def list_members(caller: CurrentCaller, conn: Conn):
    _require(access.may_read(caller.role, "members"))
    return await membership.members(conn, caller.workspace_id)


class ScopeInput(BaseModel):
    sides: list[Literal["bride", "groom", "friends"]] = []
    functionIds: list[str] = []
    note: str | None = Field(default=None, max_length=200)


class WorkspaceInput(BaseModel):
    """docs/openapi.yaml WorkspaceInput. Fields left out keep their values;
    only The wedding can be unmarked, with null. Unknown fields are 400, so a
    caller still sending church or weddingDateTime (gone in #33) hears so."""

    model_config = ConfigDict(extra="forbid")

    weddingFunctionId: str | None = None
    place: str = Field(default="", max_length=200)
    tradition: str = Field(default="", max_length=200)
    tagline: str = Field(default="", max_length=300)


@private.patch("/workspace")
async def update_workspace(body: WorkspaceInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_edit(caller.role, "workspace"))
    return await membership.update_workspace(conn, caller.workspace_id, body.model_dump(exclude_unset=True))


class OnboardingInput(BaseModel):
    """docs/openapi.yaml OnboardingInput."""

    model_config = ConfigDict(extra="forbid")

    skipped: bool


@private.post("/workspace/onboarding")
async def finish_onboarding(body: OnboardingInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_edit(caller.role, "workspace"))
    return await membership.finish_onboarding(conn, caller.workspace_id, body.skipped)


class MemberInput(BaseModel):
    """docs/openapi.yaml MemberInput. Fields left out keep their values."""

    name: str = Field(default="", min_length=1, max_length=120)
    short: str = Field(default="", min_length=1, max_length=40)
    initials: str = Field(default="", min_length=1, max_length=2)
    color: str = Field(default="", pattern=r"^#[0-9A-Fa-f]{6}$")
    role: access.Role = "helper"
    scope: ScopeInput = ScopeInput()
    weddingSide: Literal["bride", "groom"] | None = None


@private.patch("/members/{memberId}")
async def update_member(memberId: str, body: MemberInput, caller: CurrentCaller, conn: Conn):
    if await membership.find_member(conn, caller.workspace_id, memberId) is None:
        raise not_found()
    changes = body.model_dump(exclude_unset=True)
    _require(access.may_update_member(caller.role, memberId == caller.member_id, changes))
    return await membership.update_member(conn, caller.workspace_id, memberId, changes)


@private.delete("/members/{memberId}", status_code=204)
async def remove_member(memberId: str, caller: CurrentCaller, conn: Conn):
    _require(access.may_manage_members(caller.role))
    await membership.remove_member(conn, caller.workspace_id, memberId)
    return Response(status_code=204)


# ── Invites ──────────────────────────────────────────────────────────────────

# Deliberately loose: Google is the real check, at sign-in.
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class InviteInput(BaseModel):
    email: str = Field(max_length=320)
    role: access.Role
    scope: ScopeInput = ScopeInput()

    @field_validator("email")
    @classmethod
    def looks_like_an_email(cls, value: str) -> str:
        if not EMAIL.match(value.strip()):
            raise ValueError("must be an email address")
        return value


def _require_member_manager(caller: Caller) -> None:
    _require(access.may_manage_members(caller.role))


@private.get("/invites")
async def list_invites(caller: CurrentCaller, conn: Conn):
    _require_member_manager(caller)
    return await membership.pending_invites(conn, caller.workspace_id)


@private.post("/invites", status_code=201)
async def create_invite(body: InviteInput, caller: CurrentCaller, conn: Conn):
    _require_member_manager(caller)
    return await membership.create_invite(
        conn, caller, body.email, body.role, list(body.scope.sides), body.scope.functionIds, body.scope.note
    )


@private.delete("/invites/{inviteId}", status_code=204)
async def revoke_invite(inviteId: str, caller: CurrentCaller, conn: Conn):
    _require_member_manager(caller)
    if not await membership.revoke_invite(conn, caller, inviteId):
        raise not_found()
    return Response(status_code=204)


# ── My space: goals (#7) ─────────────────────────────────────────────────────

class Milestone(BaseModel):
    label: str = Field(min_length=1, max_length=200)
    date: datetime.date | None = None
    done: bool


class GoalInput(BaseModel):
    """docs/openapi.yaml GoalInput. PATCH takes any subset; POST also needs
    title and period."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    period: myspace.Period | None = None
    startDate: datetime.date | None = None
    targetDate: datetime.date | None = None
    current: float | None = None
    target: float | None = None
    startValue: float | None = None
    unit: str | None = Field(default=None, max_length=40)
    shared: bool | None = None
    visibility: myspace.Visibility | None = None
    milestones: list[Milestone] | None = Field(default=None, max_length=50)

    def fields(self) -> dict[str, object]:
        """The fields the request set (null is a value only where the contract
        allows it)."""
        nullable = {"startDate", "targetDate", "target", "startValue", "unit"}
        changes = self.model_dump(exclude_unset=True)
        for field, value in changes.items():
            if value is None and field not in nullable:
                raise Problem(400, "/problems/validation", f"{field} can't be null")
        if self.milestones is not None:
            changes["milestones"] = [m.model_dump(mode="json", exclude_none=True) for m in self.milestones]
        return changes


def _require_my_space(caller: Caller) -> None:
    _require(access.may_use_my_space(caller.role))


@private.get("/me/goals")
async def list_my_goals(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await myspace.list_goals(conn, caller)


@private.post("/me/goals", status_code=201)
async def create_goal(body: GoalInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    fields = body.fields()
    missing = [f for f in ("title", "period") if f not in fields]
    if missing:
        raise Problem(400, "/problems/validation", f"A new goal needs {' and '.join(missing)}")
    return await myspace.create_goal(conn, caller, fields)


@private.patch("/me/goals/{goalId}")
async def update_goal(goalId: str, body: GoalInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    goal = await myspace.update_goal(conn, caller, goalId, body.fields())
    if goal is None:
        raise not_found()
    return goal


@private.delete("/me/goals/{goalId}", status_code=204)
async def delete_goal(goalId: str, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if not await myspace.delete_goal(conn, caller, goalId):
        raise not_found()
    return Response(status_code=204)


# ── Partner status (#7) ──────────────────────────────────────────────────────

async def _the_other_partner(conn: asyncpg.Connection, caller: Caller) -> str:
    """The other partner's member id, for a partner caller; 403 for anyone
    else, 404 while there's no other partner yet."""
    _require(access.may_see_partner_status(caller.role))
    partner_id = await membership.other_partner(conn, caller)
    if partner_id is None:
        raise Problem(404, "/problems/no-partner", "There's no other partner yet")
    return partner_id


@private.get("/partner/status")
async def get_partner_status(caller: CurrentCaller, conn: Conn):
    partner_id = await _the_other_partner(conn, caller)
    return await myspace.partner_status(conn, caller.workspace_id, partner_id, caller.member_id)


# The other partner's Visible items, read-only (#36, ADR 0006). There is no
# /partner/journal: the Journal goes to nobody but its owner.

@private.get("/partner/goals")
async def list_partner_goals(caller: CurrentCaller, conn: Conn):
    return await myspace.partner_goals(conn, caller.workspace_id, await _the_other_partner(conn, caller))


@private.get("/partner/habits")
async def list_partner_habits(caller: CurrentCaller, conn: Conn):
    return await habits.partner_habits(conn, caller.workspace_id, await _the_other_partner(conn, caller))


@private.get("/partner/grooming")
async def list_partner_grooming(caller: CurrentCaller, conn: Conn):
    return await grooming.partner_items(conn, caller.workspace_id, await _the_other_partner(conn, caller))


# ── Tasks (#8) ───────────────────────────────────────────────────────────────

class TaskInput(BaseModel):
    """docs/openapi.yaml TaskInput. PATCH takes any subset; POST also needs a
    title."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    owners: list[str] | None = Field(default=None, max_length=50)
    functionId: str | None = Field(default=None, max_length=100)
    due: datetime.date | None = None
    status: tasks.TaskStatus | None = None
    priority: Literal["high", "medium", "low"] | None = None
    bucket: tasks.Bucket | None = None
    module: str | None = Field(default=None, max_length=60)
    visibility: Literal["shared", "private"] | None = None

    def fields(self) -> dict[str, object]:
        nullable = {"description", "functionId", "due", "module"}
        changes = self.model_dump(exclude_unset=True)
        for field, value in changes.items():
            if value is None and field not in nullable:
                raise Problem(400, "/problems/validation", f"{field} can't be null")
        return changes


def _found[T](item: T | None) -> T:
    """A task, subtask or comment, or 404 if the caller can't reach it."""
    if item is None:
        raise not_found()
    return item


@private.get("/tasks")
async def list_tasks(
    caller: CurrentCaller, conn: Conn, smart: Annotated[tasks.SmartList | None, Query(alias="list")] = None,
    functionId: str | None = None, status: tasks.TaskStatus | None = None, ownerId: str | None = None,
):
    return await tasks.list_tasks(conn, caller, smart, functionId, status, ownerId)


@private.post("/tasks", status_code=201)
async def create_task(body: TaskInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_change_tasks(caller.role))
    fields = body.fields()
    if "title" not in fields:
        raise Problem(400, "/problems/validation", "A new task needs a title")
    return await tasks.create_task(conn, caller, fields)


@private.get("/tasks/{taskId}")
async def get_task(taskId: str, caller: CurrentCaller, conn: Conn):
    return _found(await tasks.get_task(conn, caller, taskId))


@private.patch("/tasks/{taskId}")
async def update_task(taskId: str, body: TaskInput, caller: CurrentCaller, conn: Conn):
    return _found(await tasks.update_task(conn, caller, taskId, body.fields()))


@private.delete("/tasks/{taskId}", status_code=204)
async def delete_task(taskId: str, caller: CurrentCaller, conn: Conn):
    if not await tasks.delete_task(conn, caller, taskId):
        raise not_found()
    return Response(status_code=204)


class SubtaskInput(BaseModel):
    """docs/openapi.yaml SubtaskInput. PATCH takes any subset; POST also needs
    a title."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    done: bool | None = None

    def fields(self) -> dict[str, object]:
        changes = self.model_dump(exclude_unset=True)
        if any(value is None for value in changes.values()):
            raise Problem(400, "/problems/validation", "Subtask fields can't be null")
        return changes


@private.post("/tasks/{taskId}/subtasks", status_code=201)
async def create_subtask(taskId: str, body: SubtaskInput, caller: CurrentCaller, conn: Conn):
    fields = body.fields()
    if "title" not in fields:
        raise Problem(400, "/problems/validation", "A new subtask needs a title")
    title, done = str(fields["title"]), bool(fields.get("done", False))
    return _found(await tasks.add_subtask(conn, caller, taskId, title, done))


@private.patch("/tasks/{taskId}/subtasks/{subtaskId}")
async def update_subtask(taskId: str, subtaskId: str, body: SubtaskInput, caller: CurrentCaller, conn: Conn):
    return _found(await tasks.update_subtask(conn, caller, taskId, subtaskId, body.fields()))


@private.delete("/tasks/{taskId}/subtasks/{subtaskId}", status_code=204)
async def delete_subtask(taskId: str, subtaskId: str, caller: CurrentCaller, conn: Conn):
    if not await tasks.delete_subtask(conn, caller, taskId, subtaskId):
        raise not_found()
    return Response(status_code=204)


class CommentInput(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


@private.post("/tasks/{taskId}/comments", status_code=201)
async def create_task_comment(taskId: str, body: CommentInput, caller: CurrentCaller, conn: Conn):
    return _found(await tasks.add_comment(conn, caller, taskId, body.text))


@private.delete("/tasks/{taskId}/comments/{commentId}", status_code=204)
async def delete_task_comment(taskId: str, commentId: str, caller: CurrentCaller, conn: Conn):
    if not await tasks.delete_comment(conn, caller, taskId, commentId):
        raise not_found()
    return Response(status_code=204)



# ── Functions, run-sheets and the calendar (#9) ──────────────────────────────

TIME = r"^([01][0-9]|2[0-3]):[0-5][0-9]$"
COLOR = r"^#[0-9A-Fa-f]{6}$"


def _changes(body: BaseModel, nullable: set[str]) -> dict[str, object]:
    """The fields a request set; null only where the contract allows it."""
    changes = body.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if value is None and field not in nullable:
            raise Problem(400, "/problems/validation", f"{field} can't be null")
    return changes


def _require_fields(fields: dict[str, object], *names: str) -> None:
    missing = [n for n in names if n not in fields]
    if missing:
        raise Problem(400, "/problems/validation", f"This needs {' and '.join(missing)}")


class FunctionInput(BaseModel):
    """docs/openapi.yaml WeddingFunctionInput. PATCH takes any subset; POST
    also needs a name. A date left out or null is not fixed yet."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    subtitle: str | None = Field(default=None, max_length=200)
    date: datetime.date | None = None
    time: str | None = Field(default=None, pattern=TIME)
    timeNote: str | None = Field(default=None, max_length=200)
    venue: str | None = Field(default=None, max_length=300)
    notes: str | None = Field(default=None, max_length=5000)
    color: str | None = Field(default=None, pattern=COLOR)
    dressCode: str | None = Field(default=None, max_length=200)
    swatches: list[Annotated[str, Field(pattern=COLOR)]] | None = Field(default=None, max_length=3)
    guestEvent: bool | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, {"subtitle", "date", "time", "timeNote", "venue", "notes", "color", "dressCode"})


@private.get("/functions")
async def list_functions(caller: CurrentCaller, conn: Conn):
    return await calendar.list_functions(conn, caller)


@private.post("/functions", status_code=201)
async def create_function(body: FunctionInput, caller: CurrentCaller, conn: Conn):
    fields = body.fields()
    _require_fields(fields, "name")
    return await calendar.create_function(conn, caller, fields)


@private.get("/functions/{functionId}")
async def get_function(functionId: str, caller: CurrentCaller, conn: Conn):
    return _found(await calendar.get_function(conn, caller, functionId))


@private.patch("/functions/{functionId}")
async def update_function(functionId: str, body: FunctionInput, caller: CurrentCaller, conn: Conn):
    return _found(await calendar.update_function(conn, caller, functionId, body.fields()))


@private.delete("/functions/{functionId}", status_code=204)
async def delete_function(functionId: str, caller: CurrentCaller, conn: Conn):
    if not await calendar.delete_function(conn, caller, functionId):
        raise not_found()
    return Response(status_code=204)



class RunSheetItemInput(BaseModel):
    """docs/openapi.yaml RunSheetItemInput. PATCH takes any subset; POST also
    needs a segment (time may be null, for untimed items)."""

    time: str | None = Field(default=None, pattern=TIME)
    segment: str | None = Field(default=None, min_length=1, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    ownerMemberId: str | None = Field(default=None, max_length=100)
    ownerLabel: str | None = Field(default=None, max_length=120)
    status: Literal["confirmed", "draft", "pending"] | None = None
    position: int | None = Field(default=None, ge=0)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"time", "note", "ownerMemberId", "ownerLabel"})


@private.get("/functions/{functionId}/run-sheet")
async def list_run_sheet(functionId: str, caller: CurrentCaller, conn: Conn):
    return _found(await calendar.list_run_sheet(conn, caller, functionId))


@private.post("/functions/{functionId}/run-sheet", status_code=201)
async def create_run_sheet_item(functionId: str, body: RunSheetItemInput, caller: CurrentCaller, conn: Conn):
    fields = body.fields()
    _require_fields(fields, "segment")
    return _found(await calendar.add_run_sheet_item(conn, caller, functionId, fields))


@private.patch("/run-sheet-items/{itemId}")
async def update_run_sheet_item(itemId: str, body: RunSheetItemInput, caller: CurrentCaller, conn: Conn):
    return _found(await calendar.update_run_sheet_item(conn, caller, itemId, body.fields()))


@private.delete("/run-sheet-items/{itemId}", status_code=204)
async def delete_run_sheet_item(itemId: str, caller: CurrentCaller, conn: Conn):
    if not await calendar.delete_run_sheet_item(conn, caller, itemId):
        raise not_found()
    return Response(status_code=204)



class EventInput(BaseModel):
    """docs/openapi.yaml CalendarEventInput. PATCH takes any subset; POST
    also needs title and date."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    date: datetime.date | None = None
    time: str | None = Field(default=None, pattern=TIME)
    timeNote: str | None = Field(default=None, max_length=200)
    place: str | None = Field(default=None, max_length=300)
    who: list[str] | None = Field(default=None, max_length=20)
    functionId: str | None = Field(default=None, max_length=100)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"time", "timeNote", "place", "functionId"})


@private.post("/events", status_code=201)
async def create_event(body: EventInput, caller: CurrentCaller, conn: Conn):
    fields = body.fields()
    _require_fields(fields, "title", "date")
    return await calendar.create_event(conn, caller, fields)


@private.patch("/events/{eventId}")
async def update_event(eventId: str, body: EventInput, caller: CurrentCaller, conn: Conn):
    return _found(await calendar.update_event(conn, caller, eventId, body.fields()))


@private.delete("/events/{eventId}", status_code=204)
async def delete_event(eventId: str, caller: CurrentCaller, conn: Conn):
    if not await calendar.delete_event(conn, caller, eventId):
        raise not_found()
    return Response(status_code=204)


@private.get("/calendar")
async def get_calendar(
    caller: CurrentCaller, conn: Conn,
    start: Annotated[datetime.date, Query(alias="from")],
    end: Annotated[datetime.date, Query(alias="to")],
):
    return await calendar.get_calendar(conn, caller, start, end)



# ── The budget sheet (#10) ───────────────────────────────────────────────────

Money = Annotated[int, Field(ge=0)]


def _budget_sheet(caller: Caller, *, write: bool = False) -> None:
    """The whole sheet is the partners' (403 for coordinators and helpers)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "budget"))


class CategoryInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    budget: Money | None = None
    total: Money | None = None
    totalNote: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    position: int | None = Field(default=None, ge=0)
    ownerId: str | None = Field(default=None, max_length=100)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"total", "totalNote", "note", "ownerId"})


class ItemInput(BaseModel):
    categoryId: str | None = Field(default=None, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    amount: Money | None = None
    total: Money | None = None
    position: int | None = Field(default=None, ge=0)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"total"})


class PaymentInput(BaseModel):
    spent: Money | None = None
    date: datetime.date | None = None
    note: str | None = Field(default=None, max_length=2000)
    sourceId: str | None = Field(default=None, max_length=100)
    custom: dict[str, Annotated[str, Field(max_length=2000)]] | None = Field(default=None, max_length=50)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"date", "note", "sourceId"})


@private.get("/budget")
async def get_budget(caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller)
    return await budget.get_budget(conn, caller)


class TargetsInput(BaseModel):
    """docs/openapi.yaml BudgetTargetsInput: null clears a Target. Unknown
    fields are 400, so a misspelt Target isn't taken as no change."""

    model_config = ConfigDict(extra="forbid")

    combined: Money | None = None
    personal: Money | None = None


@private.patch("/budget/targets")
async def update_budget_targets(body: TargetsInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    return await budget.update_targets(conn, caller, body.model_dump(exclude_unset=True))


@private.post("/budget/categories", status_code=201)
async def create_budget_category(body: CategoryInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "name")
    return await budget.create_category(conn, caller, fields)


@private.patch("/budget/categories/{categoryId}")
async def update_budget_category(categoryId: str, body: CategoryInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    return _found(await budget.update_category(conn, caller, categoryId, body.fields()))


@private.delete("/budget/categories/{categoryId}", status_code=204)
async def delete_budget_category(categoryId: str, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    if not await budget.delete_category(conn, caller, categoryId):
        raise not_found()
    return Response(status_code=204)


@private.post("/budget/categories/{categoryId}/items", status_code=201)
async def create_budget_item(categoryId: str, body: ItemInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "name")
    return _found(await budget.create_item(conn, caller, categoryId, fields))


@private.patch("/budget/items/{itemId}")
async def update_budget_item(itemId: str, body: ItemInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    return _found(await budget.update_item(conn, caller, itemId, body.fields()))


@private.delete("/budget/items/{itemId}", status_code=204)
async def delete_budget_item(itemId: str, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    if not await budget.delete_item(conn, caller, itemId):
        raise not_found()
    return Response(status_code=204)


@private.post("/budget/items/{itemId}/payments", status_code=201)
async def create_payment(itemId: str, body: PaymentInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "spent")
    return _found(await budget.create_payment(conn, caller, itemId, fields))


@private.patch("/budget/payments/{paymentId}")
async def update_payment(paymentId: str, body: PaymentInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    return _found(await budget.update_payment(conn, caller, paymentId, body.fields()))


@private.delete("/budget/payments/{paymentId}", status_code=204)
async def delete_payment(paymentId: str, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    if not await budget.delete_payment(conn, caller, paymentId):
        raise not_found()
    return Response(status_code=204)



class ColumnInput(BaseModel):
    key: Literal["amount", "spent", "total", "note", "source"] | None = None
    label: str | None = Field(default=None, min_length=1, max_length=60)
    visible: bool | None = None
    position: int | None = Field(default=None, ge=0)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


@private.post("/budget/columns", status_code=201)
async def create_budget_column(body: ColumnInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "label")
    return await budget.create_column(conn, caller, fields)


@private.patch("/budget/columns/{columnId}")
async def update_budget_column(columnId: str, body: ColumnInput, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    fields = body.fields()
    if "key" in fields:
        raise Problem(400, "/problems/validation", "A column's key can't change; rename it with label")
    return _found(await budget.update_column(conn, caller, columnId, fields))


@private.delete("/budget/columns/{columnId}", status_code=204)
async def delete_budget_column(columnId: str, caller: CurrentCaller, conn: Conn):
    _budget_sheet(caller, write=True)
    if not await budget.delete_column(conn, caller, columnId):
        raise not_found()
    return Response(status_code=204)


class SourceInput(BaseModel):
    """docs/openapi.yaml SourceInput. Unknown fields are 400 (a pledge is a Contribution)."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=100)
    position: int | None = Field(default=None, ge=0)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class ContributionInput(BaseModel):
    sourceId: str | None = Field(default=None, max_length=100)
    amount: Money | None = None
    note: str | None = Field(default=None, max_length=500)

    def fields(self) -> dict[str, object]:
        return _changes(self, {"amount", "note"})


def _contributions(caller: Caller) -> None:
    """Sources and contributions: partners and coordinators (scoped by side); helpers get 403."""
    _require(access.may_read(caller.role, "contributions"))


@private.get("/budget/sources")
async def list_sources(caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    return await budget.list_sources(conn, caller)


@private.post("/budget/sources", status_code=201)
async def create_source(body: SourceInput, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    fields = body.fields()
    _require_fields(fields, "name")
    return await budget.create_source(conn, caller, fields)


@private.patch("/budget/sources/{sourceId}")
async def update_source(sourceId: str, body: SourceInput, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    return _found(await budget.update_source(conn, caller, sourceId, body.fields()))


@private.delete("/budget/sources/{sourceId}", status_code=204)
async def delete_source(sourceId: str, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    if not await budget.delete_source(conn, caller, sourceId):
        raise not_found()
    return Response(status_code=204)


@private.get("/budget/contributions")
async def list_contributions(caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    return await budget.list_contributions(conn, caller)


@private.post("/budget/contributions", status_code=201)
async def create_contribution(body: ContributionInput, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    fields = body.fields()
    _require_fields(fields, "sourceId")
    return await budget.create_contribution(conn, caller, fields)


@private.patch("/budget/contributions/{contributionId}")
async def update_contribution(contributionId: str, body: ContributionInput, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    return _found(await budget.update_contribution(conn, caller, contributionId, body.fields()))


@private.delete("/budget/contributions/{contributionId}", status_code=204)
async def delete_contribution(contributionId: str, caller: CurrentCaller, conn: Conn):
    _contributions(caller)
    if not await budget.delete_contribution(conn, caller, contributionId):
        raise not_found()
    return Response(status_code=204)


# ── Guests and RSVPs (#11) ───────────────────────────────────────────────────

Side = Literal["bride", "groom", "friends"]
Rsvp = Literal["yes", "no", "maybe", "pending"]
Diet = Literal["Non-veg", "Veg", "Vegan", "No beef", "No pork"]


def _guests_area(caller: Caller) -> None:
    """Partners and coordinators (scoped by side); helpers get 403."""
    _require(access.may_read(caller.role, "guests"))


class HouseholdInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    side: Side | None = None
    city: str | None = Field(default=None, max_length=120)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class StayInput(BaseModel):
    """docs/openapi.yaml Accommodation: needed, then (optionally) where and when."""

    needed: bool
    hotelId: str | None = None
    room: str | None = Field(default=None, min_length=1, max_length=20)
    checkIn: datetime.date | None = None
    checkOut: datetime.date | None = None


class PickupInput(BaseModel):
    """docs/openapi.yaml Pickup: a mode is needed when a pickup is."""

    needed: bool
    mode: Literal["train", "flight", "bus", "car"] | None = None
    number: str | None = Field(default=None, max_length=40)
    date: datetime.date | None = None
    time: str | None = Field(default=None, pattern=TIME)
    at: str | None = Field(default=None, max_length=200)


class GuestInput(BaseModel):
    """docs/openapi.yaml GuestInput. `rsvp` is the whole invitation: guest
    functions left out are not invited."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    householdId: str | None = None
    headcount: int | None = Field(default=None, ge=1, le=50)
    relation: str | None = Field(default=None, max_length=120)
    parish: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    tags: list[Annotated[str, Field(min_length=1, max_length=40)]] | None = Field(default=None, max_length=20)
    diet: Diet | None = None
    allergies: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=2000)
    rsvp: dict[str, Rsvp] | None = None
    accommodation: StayInput | None = None
    pickup: PickupInput | None = None

    def fields(self) -> dict[str, object]:
        fields = _changes(self, set())
        for name in ("accommodation", "pickup"):
            if name in fields:
                fields[name] = getattr(self, name).model_dump(exclude_none=True)
        return fields


class RsvpInput(BaseModel):
    rsvp: Rsvp


@private.get("/households")
async def list_households(caller: CurrentCaller, conn: Conn, side: Side | None = None):
    _guests_area(caller)
    return await guests.list_households(conn, caller, side)


@private.post("/households", status_code=201)
async def create_household(body: HouseholdInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    fields = body.fields()
    _require_fields(fields, "name", "side")
    return await guests.create_household(conn, caller, fields)


@private.patch("/households/{householdId}")
async def update_household(householdId: str, body: HouseholdInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.update_household(conn, caller, householdId, body.fields()))


@private.delete("/households/{householdId}", status_code=204)
async def delete_household(householdId: str, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    if not await guests.delete_household(conn, caller, householdId):
        raise not_found()
    return Response(status_code=204)


@private.put("/households/{householdId}/rsvp/{functionId}")
async def set_household_rsvp(householdId: str, functionId: str, body: RsvpInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.set_household_rsvp(conn, caller, householdId, functionId, body.rsvp))


@private.get("/guests")
async def list_guests(
    caller: CurrentCaller, conn: Conn,
    side: Side | None = None, functionId: str | None = None, rsvp: Rsvp | None = None,
    tag: str | None = None, q: Annotated[str | None, Query(max_length=120)] = None,
):
    _guests_area(caller)
    return await guests.list_guests(conn, caller, side=side, function_id=functionId, rsvp=rsvp, tag=tag, q=q or None)


@private.post("/guests", status_code=201)
async def create_guest(body: GuestInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    fields = body.fields()
    _require_fields(fields, "name", "householdId")
    return await guests.create_guest(conn, caller, fields)


@private.get("/guests/summary")
async def guest_summary(caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return await guests.summary(conn, caller)


@private.get("/guests/{guestId}")
async def get_guest(guestId: str, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.get_guest(conn, caller, guestId))


@private.patch("/guests/{guestId}")
async def update_guest(guestId: str, body: GuestInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.update_guest(conn, caller, guestId, body.fields()))


@private.delete("/guests/{guestId}", status_code=204)
async def delete_guest(guestId: str, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    if not await guests.delete_guest(conn, caller, guestId):
        raise not_found()
    return Response(status_code=204)


@private.put("/guests/{guestId}/rsvp/{functionId}")
async def set_guest_rsvp(guestId: str, functionId: str, body: RsvpInput, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.set_rsvp(conn, caller, guestId, functionId, body.rsvp))


class ImportDecision(BaseModel):
    row: int
    action: Literal["create", "merge", "skip"]


class ImportCommit(BaseModel):
    decisions: list[ImportDecision] = Field(max_length=guests.MAX_IMPORT_ROWS)


@private.post("/guests/import", status_code=201)
async def start_guest_import(request: Request, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return await guests.start_import(conn, caller, await request.body())


@private.get("/guests/import/{jobId}")
async def get_guest_import(jobId: str, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.get_import(conn, caller, jobId))


@private.delete("/guests/import/{jobId}", status_code=204)
async def discard_guest_import(jobId: str, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    if not await guests.discard_import(conn, caller, jobId):
        raise not_found()
    return Response(status_code=204)


@private.post("/guests/import/{jobId}/commit")
async def commit_guest_import(jobId: str, body: ImportCommit, caller: CurrentCaller, conn: Conn):
    _guests_area(caller)
    return _found(await guests.commit_import(conn, caller, jobId, [d.model_dump() for d in body.decisions]))



# ── Guest logistics (#12) ────────────────────────────────────────────────────

def _logistics(caller: Caller) -> None:
    """Partners, and coordinators for their sides; helpers get 403."""
    _require(access.may_read(caller.role, "logistics"))


class HotelInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    totalRooms: int | None = Field(default=None, ge=0, le=10000)
    rooms: list[Annotated[str, Field(min_length=1, max_length=20)]] | None = Field(default=None, max_length=1000)
    distance: str | None = Field(default=None, max_length=120)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class TableInput(BaseModel):
    number: int | None = Field(default=None, ge=1, le=10000)
    label: str | None = Field(default=None, max_length=120)
    capacity: int | None = Field(default=None, ge=1, le=1000)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class SeatInput(BaseModel):
    tableId: str | None


class PickupAssignmentInput(BaseModel):
    car: str | None = Field(default=None, max_length=120)
    driver: str | None = Field(default=None, max_length=120)
    status: Literal["unassigned", "assigned", "en route", "done"] | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class ArrivedInput(BaseModel):
    arrived: bool
    headcount: int | None = Field(default=None, ge=0, le=1000)


@private.get("/hotels")
async def list_hotels(caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return await logistics.list_hotels(conn, caller)


@private.post("/hotels", status_code=201)
async def create_hotel(body: HotelInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    fields = body.fields()
    _require_fields(fields, "name")
    return await logistics.create_hotel(conn, caller, fields)


@private.patch("/hotels/{hotelId}")
async def update_hotel(hotelId: str, body: HotelInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return _found(await logistics.update_hotel(conn, caller, hotelId, body.fields()))


@private.delete("/hotels/{hotelId}", status_code=204)
async def delete_hotel(hotelId: str, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    if not await logistics.delete_hotel(conn, caller, hotelId):
        raise not_found()
    return Response(status_code=204)


@private.get("/pickups")
async def list_pickups(caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return await logistics.list_pickups(conn, caller)


@private.patch("/pickups/{guestId}")
async def update_pickup(guestId: str, body: PickupAssignmentInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return _found(await logistics.update_pickup(conn, caller, guestId, body.fields()))


@private.get("/tables")
async def list_tables(caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return await logistics.list_tables(conn, caller)


@private.post("/tables", status_code=201)
async def create_table(body: TableInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    fields = body.fields()
    _require_fields(fields, "number", "capacity")
    return await logistics.create_table(conn, caller, fields)


@private.patch("/tables/{tableId}")
async def update_table(tableId: str, body: TableInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    return _found(await logistics.update_table(conn, caller, tableId, body.fields()))


@private.delete("/tables/{tableId}", status_code=204)
async def delete_table(tableId: str, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    if not await logistics.delete_table(conn, caller, tableId):
        raise not_found()
    return Response(status_code=204)


@private.put("/households/{householdId}/seat")
async def seat_household(householdId: str, body: SeatInput, caller: CurrentCaller, conn: Conn):
    _logistics(caller)
    seated = _found(await logistics.seat_household(conn, caller, householdId, body.tableId))
    return seated if seated else Response(status_code=204)


@private.get("/checkin/{functionId}")
async def get_checkin(functionId: str, caller: CurrentCaller, conn: Conn):
    _require(access.may_read(caller.role, "checkin"))
    return await logistics.checkin_status(conn, caller, functionId)


@private.put("/checkin/{functionId}/households/{householdId}")
async def set_arrived(functionId: str, householdId: str, body: ArrivedInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_read(caller.role, "checkin"))
    return await logistics.set_arrived(conn, caller, functionId, householdId, body.arrived, body.headcount)



# ── Vendors (#13) ────────────────────────────────────────────────────────────

VendorStatus = Literal["researching", "contacted", "quote", "booked", "rejected"]
ShortText = Annotated[str, Field(max_length=200)]
LongText = Annotated[str, Field(max_length=4000)]


def _vendors_area(caller: Caller, write: bool = False) -> None:
    """Partners only: coordinators and helpers get 403 (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "vendors"))


class VendorInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    status: VendorStatus | None = None
    quote: Money | None = None
    rating: int | None = Field(default=None, ge=0, le=5)
    contact: ShortText | None = None
    phone: ShortText | None = None
    instagram: ShortText | None = None
    functionIds: list[str] | None = Field(default=None, max_length=50)
    nextStep: ShortText | None = None
    note: LongText | None = None
    inclusions: LongText | None = None
    deliverables: LongText | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


class VendorPaymentInput(BaseModel):
    instalment: str | None = Field(default=None, max_length=60)
    amount: Money | None = None
    due: datetime.date | None = None
    paidOn: datetime.date | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, {"paidOn"})


@private.get("/vendors")
async def list_vendors(caller: CurrentCaller, conn: Conn, status: VendorStatus | None = None, category: str | None = None):
    _vendors_area(caller)
    return await vendors.list_vendors(conn, caller, status, category)


@private.post("/vendors", status_code=201)
async def create_vendor(body: VendorInput, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "name", "category")
    return await vendors.create_vendor(conn, caller, fields)


@private.get("/vendors/summary")
async def vendor_summary(caller: CurrentCaller, conn: Conn):
    _vendors_area(caller)
    return await vendors.summary(conn, caller)


@private.get("/vendors/{vendorId}")
async def get_vendor(vendorId: str, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller)
    return _found(await vendors.get_vendor(conn, caller, vendorId))


@private.patch("/vendors/{vendorId}")
async def update_vendor(vendorId: str, body: VendorInput, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    return _found(await vendors.update_vendor(conn, caller, vendorId, body.fields()))


@private.delete("/vendors/{vendorId}", status_code=204)
async def delete_vendor(vendorId: str, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    if not await vendors.delete_vendor(conn, caller, vendorId):
        raise not_found()
    return Response(status_code=204)


@private.post("/vendors/{vendorId}/payments", status_code=201)
async def create_vendor_payment(vendorId: str, body: VendorPaymentInput, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "amount", "due")
    return _found(await vendors.create_payment(conn, caller, vendorId, fields))


@private.patch("/vendor-payments/{paymentId}")
async def update_vendor_payment(paymentId: str, body: VendorPaymentInput, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    return _found(await vendors.update_payment(conn, caller, paymentId, body.fields()))


@private.delete("/vendor-payments/{paymentId}", status_code=204)
async def delete_vendor_payment(paymentId: str, caller: CurrentCaller, conn: Conn):
    _vendors_area(caller, write=True)
    if not await vendors.delete_payment(conn, caller, paymentId):
        raise not_found()
    return Response(status_code=204)



# ── Files, documents and shopping (#14) ──────────────────────────────────────

def _store(request: Request) -> FileStore:
    store = settings_of(request).files
    if store is None:
        raise Problem(503, "/problems/no-storage", "File storage isn't set up here")
    return store


Store = Annotated[FileStore, Depends(_store)]


@private.post("/files", status_code=201)
async def upload_file(request: Request, caller: CurrentCaller, conn: Conn, store: Store):
    _require(access.may_upload(caller.role))
    form = await request.form(max_part_size=files.MAX_BYTES + 1)
    upload = form.get("file")
    if not isinstance(upload, UploadFile):
        raise Problem(400, "/problems/validation", "Send the file as the multipart field `file`")
    data = await upload.read()
    return await files.upload(conn, store, caller, upload.filename or "file", upload.content_type or "", data)


@private.get("/files/{fileId}")
async def download_file(fileId: str, caller: CurrentCaller, conn: Conn, store: Store):
    got = await files.download(conn, store, caller, fileId)
    quoted = re.sub(r'[^A-Za-z0-9 ._-]', "_", got.name)
    return Response(got.data, media_type=got.content_type, headers={
        "Content-Disposition": f'{"inline" if got.inline else "attachment"}; filename="{quoted}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",  # access can change: a surprise, a private document
    })


@private.delete("/files/{fileId}", status_code=204)
async def delete_file(fileId: str, caller: CurrentCaller, conn: Conn, store: Store):
    await files.delete_unattached(conn, store, caller, fileId)
    return Response(status_code=204)


DocumentFolder = Literal["Contracts", "Receipts", "IDs", "Church", "Registration", "Other"]


class DocumentInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    folder: DocumentFolder | None = None
    fileId: str | None = None
    visibility: Literal["shared", "private"] | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


def _documents_area(caller: Caller, write: bool = False) -> None:
    """Partners only (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "documents"))


@private.get("/documents")
async def list_documents(caller: CurrentCaller, conn: Conn, folder: DocumentFolder | None = None):
    _documents_area(caller)
    return await documents.list_documents(conn, caller, folder)


@private.post("/documents", status_code=201)
async def create_document(body: DocumentInput, caller: CurrentCaller, conn: Conn):
    _documents_area(caller, write=True)
    fields = {"visibility": "shared", **body.fields()}
    _require_fields(fields, "name", "folder", "fileId")
    return await documents.create_document(conn, caller, fields)


@private.patch("/documents/{documentId}")
async def update_document(documentId: str, body: DocumentInput, caller: CurrentCaller, conn: Conn):
    _documents_area(caller, write=True)
    fields = body.fields()
    if "fileId" in fields:
        raise Problem(400, "/problems/validation", "A document's file can't be swapped: add a new document")
    return _found(await documents.update_document(conn, caller, documentId, fields))


@private.delete("/documents/{documentId}", status_code=204)
async def delete_document(documentId: str, caller: CurrentCaller, conn: Conn, store: Store):
    _documents_area(caller, write=True)
    if not await documents.delete_document(conn, store, caller, documentId):
        raise not_found()
    return Response(status_code=204)


ShoppingStage = Literal["idea", "ordered", "trial", "alteration", "ready"]
ShoppingList = Literal["Outfits", "Jewellery", "Gifts", "Church & ceremony", "Return gifts"]


class RentalInput(BaseModel):
    pickup: datetime.date
    return_: datetime.date = Field(alias="return")
    deposit: Money | None = None


class ShoppingItemInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    list: ShoppingList | None = None
    forMember: str | None = Field(default=None, max_length=120)
    functionId: str | None = None
    price: Money | None = None
    stage: ShoppingStage | None = None
    store: str | None = Field(default=None, max_length=200)
    tint: str | None = Field(default=None, max_length=40)
    photoFileId: str | None = None
    receiptFileId: str | None = None
    receiptAmount: Money | None = None
    hiddenFrom: str | None = None
    hiddenUntil: datetime.date | None = None
    pickupDate: datetime.date | None = None
    trialDate: datetime.date | None = None
    rental: RentalInput | None = None

    def fields(self) -> dict[str, object]:
        fields = _changes(self, {"functionId", "photoFileId", "receiptFileId", "hiddenFrom", "hiddenUntil", "pickupDate", "trialDate", "rental"})
        if "rental" in fields:
            rental = self.rental
            if rental is not None and rental.return_ < rental.pickup:
                raise Problem(400, "/problems/validation", "A rental can't be returned before it's picked up")
            del fields["rental"]
            fields["rentalPickup"] = rental.pickup if rental else None
            fields["rentalReturn"] = rental.return_ if rental else None
            fields["rentalDeposit"] = rental.deposit if rental else None
        return fields


def _shopping_area(caller: Caller, write: bool = False) -> None:
    """Partners only (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "shopping"))


@private.get("/shopping")
async def list_shopping(caller: CurrentCaller, conn: Conn, stage: ShoppingStage | None = None, list: ShoppingList | None = None):
    _shopping_area(caller)
    return await shopping.list_items(conn, caller, stage, list)


@private.post("/shopping", status_code=201)
async def create_shopping_item(body: ShoppingItemInput, caller: CurrentCaller, conn: Conn):
    _shopping_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "title", "list")
    return await shopping.create_item(conn, caller, fields)


@private.patch("/shopping/{shoppingItemId}")
async def update_shopping_item(shoppingItemId: str, body: ShoppingItemInput, request: Request, caller: CurrentCaller, conn: Conn):
    _shopping_area(caller, write=True)
    # The store only deletes a replaced photo or receipt, which needed it to upload.
    return _found(await shopping.update_item(conn, settings_of(request).files, caller, shoppingItemId, body.fields()))


@private.delete("/shopping/{shoppingItemId}", status_code=204)
async def delete_shopping_item(shoppingItemId: str, caller: CurrentCaller, conn: Conn, store: Store):
    _shopping_area(caller, write=True)
    if not await shopping.delete_item(conn, store, caller, shoppingItemId):
        raise not_found()
    return Response(status_code=204)



# ── Our Journey (#16) ────────────────────────────────────────────────────────

class MemoryInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    date: str | None = None
    place: str | None = Field(default=None, max_length=200)
    story: str | None = Field(default=None, max_length=20000)
    tint: str | None = Field(default=None, max_length=40)
    photoFileId: str | None = None

    def fields(self) -> dict[str, object]:
        fields = _changes(self, {"photoFileId"})
        if "date" in fields and not journey.is_memory_date(str(fields["date"])):
            raise Problem(400, "/problems/validation", "date must be 2023, 2023-05 or 2023-05-14")
        return fields


def _journey_area(caller: Caller, write: bool = False) -> None:
    """Partners only (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "journey"))


@private.get("/memories")
async def list_memories(caller: CurrentCaller, conn: Conn):
    _journey_area(caller)
    return await journey.list_memories(conn, caller)


@private.post("/memories", status_code=201)
async def create_memory(body: MemoryInput, caller: CurrentCaller, conn: Conn):
    _journey_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "title", "date")
    return await journey.create_memory(conn, caller, fields)


@private.patch("/memories/{memoryId}")
async def update_memory(memoryId: str, body: MemoryInput, request: Request, caller: CurrentCaller, conn: Conn):
    _journey_area(caller, write=True)
    # The store only deletes a replaced photo, which needed it to upload.
    return _found(await journey.update_memory(conn, settings_of(request).files, caller, memoryId, body.fields()))


@private.delete("/memories/{memoryId}", status_code=204)
async def delete_memory(memoryId: str, caller: CurrentCaller, conn: Conn, store: Store):
    _journey_area(caller, write=True)
    if not await journey.delete_memory(conn, store, caller, memoryId):
        raise not_found()
    return Response(status_code=204)


# ── Decisions (#64) ──────────────────────────────────────────────────────────

Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class DecisionOptionInput(BaseModel):
    id: str | None = None
    label: Label


class DecisionLinkInput(BaseModel):
    type: Literal["vendor", "function", "task", "budgetCategory"]
    id: str


class DecisionInput(BaseModel):
    question: Label | None = None
    options: list[DecisionOptionInput] | None = Field(default=None, max_length=20)
    chosenOptionId: str | None = None
    chosenIndex: int | None = Field(default=None, ge=0)
    deciders: list[str] | None = Field(default=None, max_length=10)
    date: datetime.date | None = None
    reason: str | None = Field(default=None, max_length=5000)
    link: DecisionLinkInput | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, {"chosenOptionId", "date", "link"})


class DecisionEdit(DecisionInput):
    ifUpdatedAt: AwareDatetime | None = None


def _decisions_area(caller: Caller, write: bool = False) -> None:
    """Partners only (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "decisions"))


@private.get("/decisions")
async def list_decisions(caller: CurrentCaller, conn: Conn):
    _decisions_area(caller)
    return await decisions.list_decisions(conn, caller)


@private.post("/decisions", status_code=201)
async def create_decision(body: DecisionInput, caller: CurrentCaller, conn: Conn):
    _decisions_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "question")
    return await decisions.create_decision(conn, caller, fields)


@private.patch("/decisions/{decisionId}")
async def update_decision(decisionId: str, body: DecisionEdit, caller: CurrentCaller, conn: Conn):
    _decisions_area(caller, write=True)
    return _found(await decisions.update_decision(conn, caller, decisionId, body.fields()))


@private.delete("/decisions/{decisionId}", status_code=204)
async def delete_decision(decisionId: str, caller: CurrentCaller, conn: Conn):
    _decisions_area(caller, write=True)
    if not await decisions.delete_decision(conn, caller, decisionId):
        raise not_found()
    return Response(status_code=204)


# ── The honeymoon (#16) ──────────────────────────────────────────────────────

class TripInput(BaseModel):
    destination: str | None = Field(default=None, max_length=200)
    decided: bool | None = None
    from_: datetime.date | None = Field(default=None, alias="from")
    to: datetime.date | None = None
    budget: Money | None = None

    def fields(self) -> dict[str, object]:
        fields = _changes(self, {"from_", "to"})
        if "from_" in fields:
            fields["from"] = fields.pop("from_")
        return fields


ResearchKind = Literal["destination", "stay", "activity", "flight", "other"]
ResearchStatus = Literal["idea", "shortlisted", "booked", "dropped"]


class ResearchItemInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    kind: ResearchKind | None = None
    link: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=20000)
    price: Money | None = None
    status: ResearchStatus | None = None

    def fields(self) -> dict[str, object]:
        fields = _changes(self, {"link", "price"})
        link = fields.get("link")
        if link is not None:
            # The page renders it as a link: a web address, never javascript:.
            parsed = urllib.parse.urlsplit(str(link))
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                raise Problem(400, "/problems/validation", "link must be an http or https address")
        return fields


class VoteInput(BaseModel):
    vote: honeymoon.Vote | None


def _honeymoon_area(caller: Caller, write: bool = False) -> None:
    """Partners only (docs/access.md)."""
    _require((access.may_edit if write else access.may_read)(caller.role, "honeymoon"))


@private.get("/trip")
async def get_trip(caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller)
    return await honeymoon.get_trip(conn, caller)


@private.patch("/trip")
async def update_trip(body: TripInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    return await honeymoon.update_trip(conn, caller, body.fields())


@private.post("/trip/research", status_code=201)
async def create_research_item(body: ResearchItemInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "title", "kind")
    return await honeymoon.create_research(conn, caller, fields)


@private.patch("/trip/research/{researchId}")
async def update_research_item(researchId: str, body: ResearchItemInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    return _found(await honeymoon.update_research(conn, caller, researchId, body.fields()))


@private.delete("/trip/research/{researchId}", status_code=204)
async def delete_research_item(researchId: str, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    if not await honeymoon.delete_research(conn, caller, researchId):
        raise not_found()
    return Response(status_code=204)


@private.put("/trip/research/{researchId}/vote")
async def vote_research_item(researchId: str, body: VoteInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    return _found(await honeymoon.vote(conn, caller, researchId, body.vote))


class TripDayInput(BaseModel):
    date: datetime.date | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    items: list[Annotated[str, Field(min_length=1, max_length=500)]] | None = Field(default=None, max_length=100)

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


@private.post("/trip/days", status_code=201)
async def create_trip_day(body: TripDayInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "date", "title")
    return await honeymoon.create_day(conn, caller, fields)


@private.patch("/trip/days/{dayId}")
async def update_trip_day(dayId: str, body: TripDayInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    return _found(await honeymoon.update_day(conn, caller, dayId, body.fields()))


@private.delete("/trip/days/{dayId}", status_code=204)
async def delete_trip_day(dayId: str, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    if not await honeymoon.delete_day(conn, caller, dayId):
        raise not_found()
    return Response(status_code=204)


class PackingItemInput(BaseModel):
    item: str | None = Field(default=None, min_length=1, max_length=200)
    list: Literal["shared", "mine"] | None = None
    packed: bool | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, set())


@private.post("/trip/packing", status_code=201)
async def create_packing_item(body: PackingItemInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "item", "list")
    return await honeymoon.create_packing(conn, caller, fields)


@private.patch("/trip/packing/{packingId}")
async def update_packing_item(packingId: str, body: PackingItemInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    return _found(await honeymoon.update_packing(conn, caller, packingId, body.fields()))


@private.delete("/trip/packing/{packingId}", status_code=204)
async def delete_packing_item(packingId: str, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    if not await honeymoon.delete_packing(conn, caller, packingId):
        raise not_found()
    return Response(status_code=204)


class TripDocumentInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    done: bool | None = None
    fileId: str | None = None

    def fields(self) -> dict[str, object]:
        return _changes(self, {"fileId"})


@private.post("/trip/documents", status_code=201)
async def create_trip_document(body: TripDocumentInput, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    fields = body.fields()
    _require_fields(fields, "name")
    return await honeymoon.create_document(conn, caller, fields)


@private.patch("/trip/documents/{tripDocumentId}")
async def update_trip_document(tripDocumentId: str, body: TripDocumentInput, request: Request, caller: CurrentCaller, conn: Conn):
    _honeymoon_area(caller, write=True)
    # The store only deletes a replaced file, which needed it to upload.
    return _found(await honeymoon.update_document(conn, settings_of(request).files, caller, tripDocumentId, body.fields()))


@private.delete("/trip/documents/{tripDocumentId}", status_code=204)
async def delete_trip_document(tripDocumentId: str, caller: CurrentCaller, conn: Conn, store: Store):
    _honeymoon_area(caller, write=True)
    if not await honeymoon.delete_document(conn, store, caller, tripDocumentId):
        raise not_found()
    return Response(status_code=204)


# ── The rest of My space (#15): challenge, grooming, habits, journal ─────────
# Every route acts on the caller's own My space; the other partner reads it
# only through /partner/* (status, and their Visible items).

class ChallengeInput(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    startDate: datetime.date | None = None
    length: int | None = Field(default=None, ge=7, le=365)
    mode: challenge.Mode | None = None


class ChallengeRuleInput(BaseModel):
    """`mandatory` isn't here: only the three seeded rules are mandatory."""
    label: str | None = Field(default=None, min_length=1, max_length=120)
    detail: str | None = Field(default=None, max_length=300)
    kind: Literal["check", "water"] | None = None


class DayLogInput(BaseModel):
    done: dict[str, bool] | None = Field(default=None, max_length=50)
    waterMl: int | None = Field(default=None, ge=0, le=20000)
    weightKg: float | None = Field(default=None, gt=0, lt=500)
    note: str | None = Field(default=None, max_length=2000)


class WeeklyPhotoInput(BaseModel):
    fileId: str


@private.get("/me/challenge")
async def get_my_challenge(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.get_challenge(conn, caller)


@private.patch("/me/challenge")
async def update_my_challenge(body: ChallengeInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.update_challenge(conn, caller, _changes(body, set()))


@private.post("/me/challenge/rules", status_code=201)
async def create_challenge_rule(body: ChallengeRuleInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    fields = _changes(body, {"detail"})
    _require_fields(fields, "label")
    return await challenge.create_rule(conn, caller, fields)


@private.patch("/me/challenge/rules/{ruleId}")
async def update_challenge_rule(ruleId: str, body: ChallengeRuleInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.update_rule(conn, caller, ruleId, _changes(body, {"detail"}))


@private.delete("/me/challenge/rules/{ruleId}", status_code=204)
async def delete_challenge_rule(ruleId: str, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    await challenge.delete_rule(conn, caller, ruleId)
    return Response(status_code=204)


@private.get("/me/challenge/days/{date}")
async def get_challenge_day(date: datetime.date, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.get_day(conn, caller, date)


@private.put("/me/challenge/days/{date}")
async def log_challenge_day(date: datetime.date, body: DayLogInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.log_day(conn, caller, date, _changes(body, {"weightKg"}))


# ── The Slack check-in (#64) ─────────────────────────────────────────────────

class SlackCheckinInput(BaseModel):
    askHour: int = Field(ge=0, le=23)


@private.get("/me/slack")
async def get_my_slack(request: Request, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await slack.status(conn, caller, settings_of(request).checkins is not None)


@private.patch("/me/slack")
async def update_my_slack(body: SlackCheckinInput, request: Request, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    await slack.set_ask_hour(conn, caller, body.askHour)
    return await slack.status(conn, caller, settings_of(request).checkins is not None)


@private.delete("/me/slack", status_code=204)
async def unlink_my_slack(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if not await slack.unlink(conn, caller.member_id):
        raise not_found()
    return Response(status_code=204)


@private.post("/me/slack/code", status_code=201)
async def create_slack_code(request: Request, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if settings_of(request).checkins is None:
        raise Problem(503, "/problems/unavailable", "The Slack check-in isn't set up")
    return await slack.make_code(conn, caller)


@public.post("/slack/events")
async def receive_slack_event(request: Request, background: BackgroundTasks):
    # No session: Slack's signature is the credential, checked before anything
    # else. No database here either: Slack wants its answer in three seconds, so
    # the work, down to noticing a retry, comes after it.
    settings = settings_of(request)
    if settings.checkins is None or settings.fetch_json is None:
        raise Problem(503, "/problems/unavailable", "The Slack check-in isn't set up")
    body = await request.body()
    if not slack.signed_by_slack(settings.checkins.slack_signing_secret, request.headers, body):
        raise Problem(401, "/problems/bad-signature", "This request wasn't signed by Slack")
    try:
        payload = json.loads(body)
    except ValueError:
        payload = None
    if not isinstance(payload, dict):
        raise Problem(400, "/problems/validation", "The body must be a JSON object")
    if payload.get("type") == "url_verification":
        return {"challenge": str(payload.get("challenge", ""))}
    message = slack.direct_message(payload)
    if message is not None:
        if settings.defer is not None:
            settings.defer(checkins.on_message(settings, message))
        else:
            background.add_task(checkins.on_message, settings, message)
    return {"ok": True}


@private.put("/me/challenge/photos/{week}")
async def set_weekly_photo(week: Annotated[int, Path(ge=1)], body: WeeklyPhotoInput, request: Request, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await challenge.set_photo(conn, settings_of(request).files, caller, week, body.fileId)


@private.delete("/me/challenge/photos/{week}", status_code=204)
async def delete_weekly_photo(week: Annotated[int, Path(ge=1)], caller: CurrentCaller, conn: Conn, store: Store):
    _require_my_space(caller)
    await challenge.delete_photo(conn, store, caller, week)
    return Response(status_code=204)


# Grooming fields that may be cleared with null.
GROOMING_NULLABLE = {"date", "time", "when", "place"}


class GroomingItemInput(BaseModel):
    kind: Literal["routine", "appointment"] | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    when: str | None = Field(default=None, max_length=120)
    date: datetime.date | None = None
    time: str | None = Field(default=None, pattern=TIME)
    place: str | None = Field(default=None, max_length=200)
    done: bool | None = None
    visibility: myspace.Visibility | None = None


@private.get("/me/grooming")
async def list_grooming(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await grooming.list_items(conn, caller)


@private.post("/me/grooming", status_code=201)
async def create_grooming_item(body: GroomingItemInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    fields = _changes(body, GROOMING_NULLABLE)
    _require_fields(fields, "kind", "title")
    return await grooming.create_item(conn, caller, fields)


@private.patch("/me/grooming/{groomingId}")
async def update_grooming_item(groomingId: str, body: GroomingItemInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return _found(await grooming.update_item(conn, caller, groomingId, _changes(body, GROOMING_NULLABLE)))


@private.delete("/me/grooming/{groomingId}", status_code=204)
async def delete_grooming_item(groomingId: str, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if not await grooming.delete_item(conn, caller, groomingId):
        raise not_found()
    return Response(status_code=204)


class HabitInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    cadence: habits.Cadence | None = None
    startDate: datetime.date | None = None
    visibility: myspace.Visibility | None = None


class HabitLogInput(BaseModel):
    done: bool


@private.get("/me/habits")
async def list_habits(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await habits.list_habits(conn, caller)


@private.post("/me/habits", status_code=201)
async def create_habit(body: HabitInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    fields = _changes(body, set())
    _require_fields(fields, "title", "cadence")
    return await habits.create_habit(conn, caller, fields)


@private.patch("/me/habits/{habitId}")
async def update_habit(habitId: str, body: HabitInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return _found(await habits.update_habit(conn, caller, habitId, _changes(body, set())))


@private.delete("/me/habits/{habitId}", status_code=204)
async def delete_habit(habitId: str, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if not await habits.delete_habit(conn, caller, habitId):
        raise not_found()
    return Response(status_code=204)


@private.put("/me/habits/{habitId}/history/{date}")
async def log_habit(habitId: str, date: datetime.date, body: HabitLogInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await habits.log_habit(conn, caller, habitId, date, body.done)


class JournalEntryInput(BaseModel):
    date: datetime.date | None = None
    text: str | None = Field(default=None, min_length=1, max_length=20000)


@private.get("/me/journal")
async def list_journal(caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return await journal.list_entries(conn, caller)


@private.post("/me/journal", status_code=201)
async def create_journal_entry(body: JournalEntryInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    fields = _changes(body, set())
    _require_fields(fields, "text")
    return await journal.create_entry(conn, caller, fields)


@private.patch("/me/journal/{entryId}")
async def update_journal_entry(entryId: str, body: JournalEntryInput, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    return _found(await journal.update_entry(conn, caller, entryId, _changes(body, set())))


@private.delete("/me/journal/{entryId}", status_code=204)
async def delete_journal_entry(entryId: str, caller: CurrentCaller, conn: Conn):
    _require_my_space(caller)
    if not await journal.delete_entry(conn, caller, entryId):
        raise not_found()
    return Response(status_code=204)
