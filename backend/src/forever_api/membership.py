"""Who belongs to which workspace: sign-in resolution, members and invites.

Plain functions over an asyncpg connection, so they hold the rules (one
workspace per person, at most two partners, invites by verified email) and the
routes stay thin.
"""

from dataclasses import dataclass
from typing import Any

import asyncpg

from forever_api.access import Role
from forever_api.google import GoogleIdentity
from forever_api.ids import ist, new_id
from forever_api.problems import Problem, not_found

MAX_PARTNERS = 2
_PENDING = "revoked_at IS NULL AND accepted_at IS NULL"
# Assigned in join order; members can change theirs later.
COLORS = ("#2F6F73", "#7B4B7A", "#8A6A2E", "#55654B", "#C77B5A", "#4F6D8C")


@dataclass(frozen=True)
class Via:
    """The MCP client a request came through (#20): its name for "via
    Claude Desktop", and the grant, for per-connection limits."""

    client_name: str
    grant_id: str


@dataclass(frozen=True)
class Caller:
    """The signed-in member making a request."""

    user_id: str
    member_id: str
    workspace_id: str
    role: Role
    # None in the app; set on calls through /mcp.
    via: Via | None = None


def initials_of(name: str) -> str:
    words = [w for w in name.split() if w[:1].isalpha()]
    if not words:
        return (name.strip()[:1] or "?").upper()
    first, last = words[0][0], words[-1][0] if len(words) > 1 else ""
    return (first + last).upper()


async def sign_in(conn: asyncpg.Connection, who: GoogleIdentity, creators: frozenset[str]) -> str:
    """Record the Google account and settle its membership; return the user id.

    A member signs straight in. Otherwise a pending invite for the verified
    email joins its workspace in the invited role. Without one, an email on
    `creators` (lower-cased, Settings.workspace_creators) gets a new workspace
    as its first partner, and anyone else gets none (#31): they're signed in,
    but every member route answers invite_only().
    """
    try:
        async with conn.transaction():
            user_id = str(await conn.fetchval(
                "INSERT INTO users (id, google_sub, email, name, avatar_url) VALUES ($1, $2, $3, $4, $5)"
                " ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name,"
                " avatar_url = EXCLUDED.avatar_url, updated_at = now()"
                " RETURNING id",
                new_id(), who.sub, who.email, who.name, who.avatar_url,
            ))
            if await conn.fetchval("SELECT 1 FROM members WHERE user_id = $1", user_id):
                return user_id

            invite = await conn.fetchrow(
                f"SELECT * FROM invites WHERE lower(email) = lower($1) AND {_PENDING}"
                " ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
                who.email,
            )
            if invite is not None:
                await _lock_workspace(conn, invite["workspace_id"])
                await _add_member(
                    conn, invite["workspace_id"], user_id, who.name, invite["role"],
                    invite["scope_sides"], invite["scope_function_ids"], invite["scope_note"],
                )
                await conn.execute(
                    "UPDATE invites SET accepted_at = now(), updated_at = now() WHERE id = $1", invite["id"]
                )
            elif who.email.lower() in creators:
                workspace_id = new_id()
                await conn.execute("INSERT INTO workspaces (id) VALUES ($1)", workspace_id)
                await _add_member(conn, workspace_id, user_id, who.name, "partner", [], [], None)
                from forever_api import budget  # imports Caller from here

                await budget.seed_columns(conn, workspace_id)
                await budget.seed_sources(conn, workspace_id)
            return user_id
    except asyncpg.UniqueViolationError as e:
        # Another Google account already holds this email.
        raise Problem(409, "/problems/email-in-use", "Another account already uses this email") from e


async def _one(conn: asyncpg.Connection, sql: str, *args: object) -> asyncpg.Record:
    row = await conn.fetchrow(sql, *args)
    if row is None:
        raise LookupError(sql)
    return row


async def _lock_workspace(conn: asyncpg.Connection, workspace_id: str) -> None:
    """Serialise membership changes in one workspace (the partner limit)."""
    await conn.execute("SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE", workspace_id)


async def _add_member(
    conn: asyncpg.Connection, workspace_id: str, user_id: str, name: str, role: Role,
    sides: list[str], function_ids: list[str], note: str | None,
) -> None:
    count = await conn.fetchval("SELECT count(*) FROM members WHERE workspace_id = $1", workspace_id) or 0
    await conn.execute(
        "INSERT INTO members (id, workspace_id, user_id, role, name, short, initials, color,"
        " scope_sides, scope_function_ids, scope_note)"
        " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
        new_id(), workspace_id, user_id, role, name, name.split()[0] if name.split() else name,
        initials_of(name), COLORS[count % len(COLORS)], sides, function_ids, note,
    )


# A workspace's partners, earliest-joined first. The first is the one who
# created the Workspace (whose Onboarding it is, #37). $1 is the workspace.
PARTNERS_BY_JOINING = "FROM members WHERE workspace_id = $1 AND role = 'partner' ORDER BY joined_at, id"


async def workspace_creator(conn: asyncpg.Connection, workspace_id: str) -> str | None:
    """The member id of the Partner who created the workspace: its earliest-joined."""
    return await conn.fetchval(f"SELECT id {PARTNERS_BY_JOINING} LIMIT 1", workspace_id)


async def other_partner(conn: asyncpg.Connection, caller: Caller) -> str | None:
    """The workspace's other partner's member id, if there is one yet."""
    return await conn.fetchval(
        "SELECT id FROM members WHERE workspace_id = $1 AND role = 'partner' AND id <> $2 LIMIT 1",
        caller.workspace_id, caller.member_id,
    )


async def caller_for(conn: asyncpg.Connection, user_id: str) -> Caller | None:
    row = await conn.fetchrow("SELECT id, workspace_id, role FROM members WHERE user_id = $1", user_id)
    if row is None:
        return None
    return Caller(user_id, row["id"], row["workspace_id"], row["role"])


# ── Wire shapes (docs/openapi.yaml) ──────────────────────────────────────────

_MEMBER_SELECT = (
    "SELECT m.*, u.email, u.avatar_url FROM members m JOIN users u ON u.id = m.user_id"
)


def _scope(row: asyncpg.Record) -> dict[str, Any]:
    scope: dict[str, Any] = {"sides": list(row["scope_sides"]), "functionIds": list(row["scope_function_ids"])}
    if row["scope_note"]:
        scope["note"] = row["scope_note"]
    return scope


def _member_json(row: asyncpg.Record) -> dict[str, Any]:
    member: dict[str, Any] = {
        "id": row["id"],
        "name": row["name"],
        "initials": row["initials"],
        "color": row["color"],
        "role": row["role"],
        "scope": _scope(row),
        "email": row["email"],
        "avatarUrl": row["avatar_url"],
        "joinedAt": ist(row["joined_at"]),
        "weddingSide": row["wedding_side"],
    }
    if row["short"]:
        member["short"] = row["short"]
    return member


async def member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> dict[str, Any]:
    row = await _one(conn, f"{_MEMBER_SELECT} WHERE m.workspace_id = $1 AND m.id = $2", workspace_id, member_id)
    return _member_json(row)


async def members(conn: asyncpg.Connection, workspace_id: str) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"{_MEMBER_SELECT} WHERE m.workspace_id = $1 ORDER BY m.joined_at, m.id", workspace_id)
    return [_member_json(r) for r in rows]


async def workspace(conn: asyncpg.Connection, workspace_id: str) -> dict[str, Any]:
    row = await _one(
        conn,
        "SELECT w.*, f.id AS wedding_function_id,"
        " (f.date + coalesce(f.time, '00:00')::time) AT TIME ZONE 'Asia/Kolkata' AS wedding_date_time"
        " FROM workspaces w LEFT JOIN functions f ON f.workspace_id = w.id AND f.is_wedding WHERE w.id = $1",
        workspace_id,
    )
    partner_ids = await conn.fetch(f"SELECT id {PARTNERS_BY_JOINING}", workspace_id)
    body: dict[str, Any] = {
        "id": row["id"],
        "partnerIds": [r["id"] for r in partner_ids],
        "weddingFunctionId": row["wedding_function_id"],
        "weddingDateTime": ist(row["wedding_date_time"]),
        "onboardedAt": ist(row["onboarded_at"]),
        "onboardingSkipped": row["onboarding_skipped"],
    }
    for column, field in (("place", "place"), ("tradition", "tradition"), ("tagline", "tagline")):
        if row[column] is not None:
            body[field] = row[column]
    return body


# ── Onboarding (#37) ─────────────────────────────────────────────────────────


async def onboarding_due(conn: asyncpg.Connection, caller: Caller) -> str | None:
    """Which Onboarding the caller should see now (Me.onboarding): the
    workspace's own, for its earliest-joined partner while it isn't over;
    the personal steps (#39), for the other partner until they finish them."""
    if caller.role != "partner":
        return None
    row = await conn.fetchrow(
        "SELECT w.onboarded_at, (SELECT personal_onboarded_at FROM members WHERE id = $2) AS personal_onboarded_at"
        " FROM workspaces w WHERE w.id = $1",
        caller.workspace_id, caller.member_id,
    )
    if row is None:
        return None
    if await workspace_creator(conn, caller.workspace_id) == caller.member_id:
        return "workspace" if row["onboarded_at"] is None else None
    return "personal" if row["personal_onboarded_at"] is None else None


async def personal_onboarded_at(conn: asyncpg.Connection, caller: Caller) -> str | None:
    """When the caller finished their personal steps (Me.personalOnboardedAt)."""
    return ist(await conn.fetchval("SELECT personal_onboarded_at FROM members WHERE id = $1", caller.member_id))


async def finish_personal_onboarding(conn: asyncpg.Connection, caller: Caller) -> None:
    """Record that the caller finished their personal steps; the first time stays."""
    await conn.execute(
        "UPDATE members SET personal_onboarded_at = now(), updated_at = now()"
        " WHERE id = $1 AND personal_onboarded_at IS NULL",
        caller.member_id,
    )


async def finish_onboarding(conn: asyncpg.Connection, workspace_id: str, skipped: bool) -> dict[str, Any]:
    """End the workspace's Onboarding; the first answer stays."""
    await conn.execute(
        "UPDATE workspaces SET onboarded_at = now(), onboarding_skipped = $2, updated_at = now()"
        " WHERE id = $1 AND onboarded_at IS NULL",
        workspace_id, skipped,
    )
    return await workspace(conn, workspace_id)


# ── Invites ──────────────────────────────────────────────────────────────────


def _invite_json(row: asyncpg.Record) -> dict[str, Any]:
    return {
        "id": row["id"],
        "email": row["email"],
        "role": row["role"],
        "scope": _scope(row),
        "invitedBy": row["invited_by"],
        "createdAt": ist(row["created_at"]),
    }


async def require_functions(conn: asyncpg.Connection, workspace_id: str, function_ids: list[str]) -> None:
    """400 unless every id names a function in this workspace."""
    wanted = set(function_ids)
    if wanted and await conn.fetchval(
        "SELECT count(*) FROM functions WHERE workspace_id = $1 AND id = ANY($2::text[])", workspace_id, list(wanted)
    ) != len(wanted):
        raise Problem(400, "/problems/validation", "Every function id must name a function in this workspace")


async def require_members(conn: asyncpg.Connection, workspace_id: str, member_ids: list[str], field: str) -> None:
    """400 unless every id names a member of this workspace."""
    wanted = set(member_ids)
    if wanted and await conn.fetchval(
        "SELECT count(*) FROM members WHERE workspace_id = $1 AND id = ANY($2::text[])", workspace_id, list(wanted)
    ) != len(wanted):
        raise Problem(400, "/problems/validation", f"Everyone in {field} must be a member of this workspace")


async def pending_invites(conn: asyncpg.Connection, workspace_id: str) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"SELECT * FROM invites WHERE workspace_id = $1 AND {_PENDING} ORDER BY created_at, id", workspace_id
    )
    return [_invite_json(r) for r in rows]


async def create_invite(
    conn: asyncpg.Connection, by: Caller, email: str, role: Role,
    sides: list[str], function_ids: list[str], note: str | None,
) -> dict[str, Any]:
    """Invite an email to the caller's workspace. Partners ignore scope."""
    email = email.strip().lower()
    if role == "partner":
        sides, function_ids, note = [], [], None
    await require_functions(conn, by.workspace_id, function_ids)
    try:
        async with conn.transaction():
            await _lock_workspace(conn, by.workspace_id)
            if await conn.fetchval(
                "SELECT 1 FROM members m JOIN users u ON u.id = m.user_id WHERE lower(u.email) = $1", email
            ):
                raise Problem(409, "/problems/already-a-member", "This person already belongs to a workspace")
            if role == "partner":
                partners = await conn.fetchval(
                    "SELECT (SELECT count(*) FROM members WHERE workspace_id = $1 AND role = 'partner')"
                    f" + (SELECT count(*) FROM invites WHERE workspace_id = $1 AND role = 'partner' AND {_PENDING})",
                    by.workspace_id,
                ) or 0
                if partners >= MAX_PARTNERS:
                    raise Problem(409, "/problems/partner-limit", "A workspace has at most two partners")
            row = await _one(
                conn,
                "INSERT INTO invites (id, workspace_id, email, role, scope_sides, scope_function_ids,"
                " scope_note, invited_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *",
                new_id(), by.workspace_id, email, role, sides, function_ids, note, by.member_id,
            )
    except asyncpg.UniqueViolationError as e:
        raise Problem(409, "/problems/duplicate-invite", "This email already has a pending invite") from e
    return _invite_json(row)


async def revoke_invite(conn: asyncpg.Connection, by: Caller, invite_id: str) -> bool:
    """Revoke a pending invite in the caller's workspace; False if there's none."""
    revoked = await conn.fetchval(
        f"UPDATE invites SET revoked_at = now(), updated_at = now()"
        f" WHERE id = $1 AND workspace_id = $2 AND {_PENDING} RETURNING id",
        invite_id, by.workspace_id,
    )
    return revoked is not None


# ── Editing the workspace and its members ────────────────────────────────────

_WORKSPACE_COLUMNS = {
    "place": "place",
    "tradition": "tradition",
    "tagline": "tagline",
}


async def update_workspace(conn: asyncpg.Connection, workspace_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Set the given WorkspaceInput fields; the ones left out keep their values."""
    changes = dict(changes)
    if "weddingFunctionId" in changes:
        await mark_the_wedding(conn, workspace_id, changes.pop("weddingFunctionId"))
    if changes:
        columns = [_WORKSPACE_COLUMNS[field] for field in changes]
        assignments = ", ".join(f"{column} = ${i}" for i, column in enumerate(columns, start=2))
        await conn.execute(
            f"UPDATE workspaces SET {assignments}, updated_at = now() WHERE id = $1",
            workspace_id, *changes.values(),
        )
    return await workspace(conn, workspace_id)


async def mark_the_wedding(conn: asyncpg.Connection, workspace_id: str, function_id: str | None) -> None:
    """Mark this function as The wedding (None: none is), unmarking the last."""
    if function_id is not None:
        await require_functions(conn, workspace_id, [function_id])
    async with conn.transaction():
        # Two steps: the one-wedding index is checked row by row.
        await conn.execute(
            "UPDATE functions SET is_wedding = false, updated_at = now() WHERE workspace_id = $1 AND is_wedding",
            workspace_id,
        )
        if function_id is not None:
            await conn.execute(
                "UPDATE functions SET is_wedding = true, updated_at = now() WHERE workspace_id = $1 AND id = $2",
                workspace_id, function_id,
            )


async def find_member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> dict[str, Any] | None:
    """A member of this workspace, or None: other workspaces' members don't exist here."""
    row = await conn.fetchrow(f"{_MEMBER_SELECT} WHERE m.workspace_id = $1 AND m.id = $2", workspace_id, member_id)
    return _member_json(row) if row is not None else None


async def _partner_count(conn: asyncpg.Connection, workspace_id: str, *, pending: bool) -> int:
    sql = "SELECT count(*) FROM members WHERE workspace_id = $1 AND role = 'partner'"
    if pending:  # a pending partner invite holds its slot
        sql = f"SELECT ({sql}) + (SELECT count(*) FROM invites WHERE workspace_id = $1 AND role = 'partner' AND {_PENDING})"
    return await conn.fetchval(sql, workspace_id) or 0


async def update_member(
    conn: asyncpg.Connection, workspace_id: str, member_id: str, changes: dict[str, Any]
) -> dict[str, Any]:
    """Apply MemberInput changes (access already checked), keeping one or two
    partners. A partner has no scope, so becoming one clears it."""
    async with conn.transaction():
        await _lock_workspace(conn, workspace_id)
        row = await conn.fetchrow(
            "SELECT role FROM members WHERE workspace_id = $1 AND id = $2 FOR UPDATE", workspace_id, member_id
        )
        if row is None:
            raise not_found()
        role = changes.get("role", row["role"])
        if role != row["role"]:
            if role == "partner" and await _partner_count(conn, workspace_id, pending=True) >= MAX_PARTNERS:
                raise Problem(409, "/problems/partner-limit", "A workspace has at most two partners")
            if row["role"] == "partner" and await _partner_count(conn, workspace_id, pending=False) <= 1:
                raise Problem(409, "/problems/last-partner", "A workspace needs at least one partner")

        columns: dict[str, object] = {
            field: changes[field] for field in ("name", "short", "initials", "color", "role") if field in changes
        }
        if role == "partner":
            columns |= {"scope_sides": [], "scope_function_ids": [], "scope_note": None}
        elif row["role"] == "partner":
            # Personal budgets are partners' (#35): their lines go back to
            # shared, still on the sheet, and their personal Target goes.
            columns |= {"target": None, "wedding_side": None}
            await conn.execute("UPDATE budget_categories SET owner_id = NULL WHERE owner_id = $1", member_id)
            # The Slack check-in is too (#64). Both import Caller from here, so import them at call time.
            from forever_api import alert_recipients, slack

            await slack.unlink(conn, member_id)
            await alert_recipients.forget_member(conn, member_id)
        if "weddingSide" in changes:
            if role != "partner":
                raise Problem(400, "/problems/validation", "Only a partner has a weddingSide")
            columns |= {"wedding_side": changes["weddingSide"]}
        if role != "partner" and "scope" in changes:
            scope = changes["scope"]
            await require_functions(conn, workspace_id, scope.get("functionIds", []))
            columns |= {
                "scope_sides": scope.get("sides", []),
                "scope_function_ids": scope.get("functionIds", []),
                "scope_note": scope.get("note"),
            }
        if columns:
            assignments = ", ".join(f"{column} = ${i}" for i, column in enumerate(columns, start=3))
            await conn.execute(
                f"UPDATE members SET {assignments}, updated_at = now() WHERE workspace_id = $1 AND id = $2",
                workspace_id, member_id, *columns.values(),
            )
    return await member(conn, workspace_id, member_id)


async def remove_member(conn: asyncpg.Connection, workspace_id: str, member_id: str) -> None:
    """Remove a non-partner from the workspace and end their sessions. The
    invites they sent that are still pending are revoked with them."""
    async with conn.transaction():
        await _lock_workspace(conn, workspace_id)
        row = await conn.fetchrow(
            "SELECT user_id, role FROM members WHERE workspace_id = $1 AND id = $2 FOR UPDATE",
            workspace_id, member_id,
        )
        if row is None:
            raise not_found()
        if row["role"] == "partner":
            raise Problem(409, "/problems/partner-not-removable", "Partners can't be removed")
        await conn.execute(
            f"UPDATE invites SET revoked_at = now(), updated_at = now() WHERE invited_by = $1 AND {_PENDING}",
            member_id,
        )
        await conn.execute("DELETE FROM sessions WHERE user_id = $1", row["user_id"])
        # These modules import Caller from here, so import them at call time.
        from forever_api import calendar, myspace, tasks

        await myspace.forget_member(conn, workspace_id, member_id)
        await tasks.forget_member(conn, workspace_id, member_id)
        await calendar.forget_member(conn, workspace_id, member_id)
        await conn.execute("DELETE FROM members WHERE workspace_id = $1 AND id = $2", workspace_id, member_id)
