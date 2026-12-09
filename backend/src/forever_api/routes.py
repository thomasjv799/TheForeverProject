"""Sign-in, session and membership routes (#6).

Every route on `private` needs a live session: the router-level dependency
refuses anything else with 401, so a route added later can't forget it. Only
health and the two Google routes are public.
"""

import datetime
import re
from collections.abc import AsyncIterator
from typing import Annotated, Literal

import asyncpg
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import AwareDatetime, BaseModel, Field, field_validator

from forever_api import access, db, google, membership, myspace, sessions
from forever_api.config import Settings
from forever_api.membership import Caller
from forever_api.problems import Problem, forbidden, not_found, unauthenticated


def settings_of(request: Request) -> Settings:
    return request.app.state.settings_for(request)


async def connection(request: Request) -> AsyncIterator[asyncpg.Connection]:
    async with db.connect(settings_of(request).database_url) as conn:
        yield conn


Conn = Annotated[asyncpg.Connection, Depends(connection)]


def session_token(request: Request) -> str:
    """The session cookie, checked before any database connection is opened."""
    token = request.cookies.get(sessions.SESSION_COOKIE)
    if not token:
        raise unauthenticated()
    return token


async def current_caller(
    request: Request, token: Annotated[str, Depends(session_token)], conn: Conn
) -> Caller:
    found = await sessions.session_user(conn, token)
    if found is None:
        raise unauthenticated()
    caller = await membership.caller_for(conn, found.user_id)
    if caller is None:  # removed from the workspace
        raise unauthenticated()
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
        user_id = await membership.sign_in(conn, who)
        token = await sessions.start_session(conn, user_id, request.headers.get("user-agent"))

    response = RedirectResponse(pending.return_to, 302)
    sessions.set_session_cookie(response, token)
    sessions.clear_state_cookie(response)
    return response


def _same(a: str, b: str) -> bool:
    import hmac

    return hmac.compare_digest(a.encode(), b.encode())


@private.post("/auth/signout", status_code=204)
async def sign_out(request: Request, conn: Conn):
    await sessions.end_session(conn, request.cookies.get(sessions.SESSION_COOKIE, ""))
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
    }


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
    only the wedding time can be cleared, with null."""

    weddingDateTime: AwareDatetime | None = None
    church: str = Field(default="", max_length=200)
    receptionVenue: str = Field(default="", max_length=200)
    place: str = Field(default="", max_length=200)
    tradition: str = Field(default="", max_length=200)
    tagline: str = Field(default="", max_length=300)


@private.patch("/workspace")
async def update_workspace(body: WorkspaceInput, caller: CurrentCaller, conn: Conn):
    _require(access.may_edit(caller.role, "workspace"))
    return await membership.update_workspace(conn, caller.workspace_id, body.model_dump(exclude_unset=True))


class MemberInput(BaseModel):
    """docs/openapi.yaml MemberInput. Fields left out keep their values."""

    name: str = Field(default="", min_length=1, max_length=120)
    short: str = Field(default="", min_length=1, max_length=40)
    initials: str = Field(default="", min_length=1, max_length=2)
    color: str = Field(default="", pattern=r"^#[0-9A-Fa-f]{6}$")
    role: access.Role = "helper"
    scope: ScopeInput = ScopeInput()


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
    unit: str | None = Field(default=None, max_length=40)
    shared: bool | None = None
    visibility: myspace.Visibility | None = None
    milestones: list[Milestone] | None = Field(default=None, max_length=50)

    def fields(self) -> dict[str, object]:
        """The fields the request set (null is a value only where the contract
        allows it)."""
        nullable = {"startDate", "targetDate", "target", "unit"}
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

@private.get("/partner/status")
async def get_partner_status(caller: CurrentCaller, conn: Conn):
    _require(access.may_see_partner_status(caller.role))
    partner_id = await membership.other_partner(conn, caller)
    if partner_id is None:
        raise Problem(404, "/problems/no-partner", "There's no other partner yet")
    return await myspace.partner_status(conn, caller.workspace_id, partner_id)
