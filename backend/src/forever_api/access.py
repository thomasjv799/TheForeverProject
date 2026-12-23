"""Area-level access per role, from docs/access.md's table.

This is the seed of the access-policy module (#7): every route asks it, none
checks roles itself. Item-level scope (sides, functions, task owners) arrives
with the areas that need it.
"""

from collections.abc import Iterable
from typing import Literal

from forever_api.db import IST_TODAY as _IST_TODAY

Role = Literal["partner", "coordinator", "helper"]
Level = Literal["full", "scoped", "read", "status", "none"]

AREAS = (
    "workspace", "members", "functions", "runSheets", "calendar", "tasks", "budget",
    "contributions", "guests", "logistics", "checkin", "vendors", "documents",
    "shopping", "journey", "honeymoon", "decisions", "mySpace", "partnerStatus",
)


def _table(default: Level, **levels: Level) -> dict[str, Level]:
    table: dict[str, Level] = {area: default for area in AREAS}
    assert set(levels) <= set(AREAS), set(levels) - set(AREAS)
    table.update(levels)
    return table


_PARTNER = _table("full", partnerStatus="status")

_COORDINATOR = _table(
    "none",
    workspace="read",
    members="read",
    functions="scoped",
    runSheets="scoped",
    calendar="scoped",
    tasks="scoped",
    contributions="scoped",
    guests="scoped",
    logistics="scoped",
    checkin="scoped",
)

_HELPER = _table(
    "none",
    workspace="read",
    members="read",
    functions="read",
    runSheets="read",
    calendar="read",
    tasks="scoped",
)

_CAN: dict[Role, dict[str, Level]] = {"partner": _PARTNER, "coordinator": _COORDINATOR, "helper": _HELPER}


def can(role: Role) -> dict[str, Level]:
    """What Me.can reports for this role."""
    return dict(_CAN[role])


def may_read(role: Role, area: str) -> bool:
    """Whether the role sees the area at all (anything but none or status)."""
    return _CAN[role][area] in ("full", "scoped", "read")


def may_manage_members(role: Role) -> bool:
    """Invite, revoke, change roles: the members area at full."""
    return _CAN[role]["members"] == "full"


def may_edit(role: Role, area: str) -> bool:
    """Whether the role may change anything in the area: the area at full."""
    return _CAN[role][area] == "full"


def may_use_my_space(role: Role) -> bool:
    """Their own My space: goals, challenge, grooming, habits, journal."""
    return _CAN[role]["mySpace"] == "full"


# Which My space rows a member reaches through /me/*: their own, plus the
# couple's shared ones, in their workspace. Never the other partner's own,
# whatever their visibility (the partner reads those through /partner/*, never
# to change). SQL over a table with workspace_id, owner_id and shared;
# $1 is the caller's workspace, $2 their member id.
OWN_OR_SHARED = "workspace_id = $1 AND ((NOT shared AND owner_id = $2) OR shared)"
# The rest of My space (#15: challenge, grooming, habits, journal) has no
# shared items: the owner's alone. Same parameters.
OWN = "workspace_id = $1 AND owner_id = $2"


def may_onboard_personally(role: Role) -> bool:
    """Personal steps of Onboarding (#39): a Partner's own Target and prep.
    Coordinators and Helpers have none."""
    return role == "partner"


def may_see_partner_status(role: Role) -> bool:
    """The other partner's My space: status over every item, and their
    Visible goals, habits and grooming items read-only (ADR 0006). Only a
    partner has one to see."""
    return _CAN[role]["partnerStatus"] == "status"


# The other partner's Visible items (ADR 0006), for reading only. $1 is the
# workspace, $2 the *other partner's* member id (never one the caller chose).
# Shared goals are excluded where the table has them: /me/goals has those.
PARTNER_VISIBLE = "workspace_id = $1 AND owner_id = $2 AND visibility = 'visible'"


# What a member may change on themselves, whatever their role.
OWN_DETAILS = frozenset({"name", "short", "initials", "color"})
# What only someone who manages members may change, on anyone.
MEMBERSHIP = frozenset({"role", "scope"})
# What a partner may change on either partner (#64).
COUPLE = frozenset({"weddingSide"})


def may_update_member(role: Role, is_self: bool, fields: Iterable[str]) -> bool:
    """Whether the caller may change these fields of a member: their own
    display details, anyone's role or scope if they manage members, and
    either partner's wedding side if they are one.
    All or nothing, so a request that mixes in one refused field is refused."""
    for field in fields:
        if field in OWN_DETAILS:
            if not is_self:
                return False
        elif field in MEMBERSHIP:
            if not may_manage_members(role):
                return False
        elif field in COUPLE:
            if role != "partner":
                return False
        else:
            return False
    return True


# ── Tasks (#8) ───────────────────────────────────────────────────────────────
# Which tasks a member sees: SQL over `tasks t`, with $1 the caller's workspace
# and $2 their member id. A private task is its creator's alone, whatever
# their role. Past that, partners see every task; coordinators the tasks
# linked to a function in their scope, plus those they own; helpers only
# those they own.


def task_owned_by(member: str) -> str:
    """SQL: `member` (a placeholder such as $2) is one of task t's owners."""
    return f"EXISTS (SELECT 1 FROM task_owners o WHERE o.task_id = t.id AND o.member_id = {member}::text)"


# coalesce makes the subquery an array expression, not ANY (subquery).
def in_function_scope(column: str) -> str:
    """SQL: `column` names a function in the caller's ($2) scope.functionIds."""
    return f"{column} = ANY(coalesce((SELECT m.scope_function_ids FROM members m WHERE m.id = $2), '{{}}'))"


_TASK_SCOPE: dict[Role, str] = {
    "partner": "true",
    "coordinator": f"({in_function_scope('t.function_id')} OR {task_owned_by('$2')})",
    "helper": task_owned_by("$2"),
}


def tasks_visible(role: Role) -> str:
    return (
        "t.workspace_id = $1 AND (t.visibility = 'shared' OR t.created_by = $2)"
        f" AND {_TASK_SCOPE[role]}"
    )


# SQL, true when task $1 breaks the private-task rule: a private task has no
# owner but its creator. Checked after every write that could break it.
PRIVATE_TASK_HAS_OTHER_OWNER = (
    "SELECT EXISTS (SELECT 1 FROM tasks t JOIN task_owners o ON o.task_id = t.id"
    " WHERE t.id = $1 AND t.visibility = 'private' AND o.member_id <> t.created_by)"
)


def may_change_tasks(role: Role) -> bool:
    """Create, edit any field, delete, add or remove subtasks: partners, and
    coordinators (whose writes must leave the task in scope: tasks_visible
    is checked again after the write). The table can't say this alone, since
    helpers are `scoped` too but only tick (see below)."""
    return role in ("partner", "coordinator")


# What a helper may change on a task they own, and on its subtasks.
HELPER_TASK_FIELDS = frozenset({"status"})
HELPER_SUBTASK_FIELDS = frozenset({"done"})


def may_edit_task(role: Role, fields: Iterable[str]) -> bool:
    """On a task the caller can see: all or nothing, like may_update_member."""
    return may_change_tasks(role) or set(fields) <= HELPER_TASK_FIELDS


def may_edit_subtask(role: Role, fields: Iterable[str]) -> bool:
    return may_change_tasks(role) or set(fields) <= HELPER_SUBTASK_FIELDS


def may_delete_comment(caller_id: str, author_id: str) -> bool:
    """Only its author, partners included (docs/access.md)."""
    return caller_id == author_id


# ── Functions, run-sheets and the calendar (#9) ──────────────────────────────
# SQL over `functions f`, with $1 the caller's workspace and $2 their member
# id. Partners see every function; coordinators those in scope.functionIds;
# helpers those linked to a task they may see or holding a run-sheet item they own.

_FUNCTION_SCOPE: dict[Role, str] = {
    "partner": "true",
    "coordinator": in_function_scope("f.id"),
    "helper": (
        f"(EXISTS (SELECT 1 FROM tasks t WHERE t.function_id = f.id AND {tasks_visible('helper')})"
        " OR EXISTS (SELECT 1 FROM run_sheet_items i WHERE i.function_id = f.id AND i.owner_member_id = $2))"
    ),
}


def functions_visible(role: Role) -> str:
    # `$2::text IS NOT NULL` types $2 for the partner rule, which doesn't use it.
    return f"f.workspace_id = $1 AND $2::text IS NOT NULL AND {_FUNCTION_SCOPE[role]}"


def function_in_scope(role: Role) -> str:
    """SQL over `functions f`: the caller sees the whole function, not only its label."""
    return _FUNCTION_SCOPE[role]


def may_add_or_delete_functions(role: Role) -> bool:
    """Create or delete a function: partners only."""
    return _CAN[role]["functions"] == "full"


def may_edit_function(role: Role) -> bool:
    """Edit a function the caller sees: partners, and coordinators (who see
    only their scope)."""
    return role in ("partner", "coordinator")


def run_sheet_items_visible(role: Role) -> str:
    """SQL over `run_sheet_items i JOIN functions f`: items of the functions
    the caller sees; a helper sees only the items they own."""
    own = " AND i.owner_member_id = $2" if role == "helper" else ""
    return f"{functions_visible(role)}{own}"


def may_edit_run_sheets(role: Role) -> bool:
    """Add, edit, delete items of a function the caller sees: partners and
    coordinators (who see only their scope). Helpers only read."""
    return role in ("partner", "coordinator")


# Appointments, over `calendar_events e`: partners see all; coordinators those
# linked to a function in scope or listing them in `who`; helpers those listing
# them in `who`. Only partners change them.
_EVENT_SCOPE: dict[Role, str] = {
    "partner": "true",
    "coordinator": f"({in_function_scope('e.function_id')} OR $2 = ANY(e.who))",
    "helper": "$2 = ANY(e.who)",
}


def events_visible(role: Role) -> str:
    return f"e.workspace_id = $1 AND $2::text IS NOT NULL AND {_EVENT_SCOPE[role]}"


def may_change_events(role: Role) -> bool:
    return role == "partner"


# ── Budget sources and contributions (#10, #34) ──────────────────────────────
# The sheet itself is the partners' (may_read/may_edit "budget"). Sources and
# their contributions are scoped: $1 the workspace, $2 the member. A
# coordinator reaches the source whose `side` is one they cover (seeded as
# Bride's family / Groom's family, kept through renames); `friends` has none.

_COORDINATOR_SIDES = "(SELECT unnest(m.scope_sides) FROM members m WHERE m.id = $2)"
_SOURCE_SCOPE: dict[Role, str] = {
    "partner": "true",
    "coordinator": f"s.side IN {_COORDINATOR_SIDES}",
    "helper": "false",
}


def sources_visible(role: Role) -> str:
    """SQL over `sources s`."""
    return f"s.workspace_id = $1 AND $2::text IS NOT NULL AND {_SOURCE_SCOPE[role]}"


def contributions_visible(role: Role) -> str:
    """SQL over `contributions c`: those of the sources the member reaches."""
    return f"c.workspace_id = $1 AND c.source_id IN (SELECT s.id FROM sources s WHERE {sources_visible(role)})"


def may_change_contributions(role: Role) -> bool:
    """Partners for every source; coordinators for the ones they see."""
    return _CAN[role]["contributions"] in ("full", "scoped")


def may_add_or_remove_sources(role: Role) -> bool:
    return _CAN[role]["contributions"] == "full"


# ── Guests and RSVPs (#11) ───────────────────────────────────────────────────
# SQL over `households h`, $1 the workspace, $2 the member. A coordinator
# reaches the households on their scope.sides; helpers none. Guests follow
# their household; totals are computed over what this rule lets through.

_IN_SIDE_SCOPE = "h.side = ANY(coalesce((SELECT m.scope_sides FROM members m WHERE m.id = $2), '{}'))"
_HOUSEHOLD_SCOPE: dict[Role, str] = {
    "partner": "true",
    "coordinator": _IN_SIDE_SCOPE,
    "helper": "false",
}


def households_visible(role: Role) -> str:
    return f"h.workspace_id = $1 AND $2::text IS NOT NULL AND {_HOUSEHOLD_SCOPE[role]}"


_SIDES_MANAGED: dict[Role, str] = {
    "partner": "ARRAY['bride', 'groom', 'friends']",
    "coordinator": "coalesce((SELECT m.scope_sides FROM members m WHERE m.id = $1), '{}')",
    "helper": "'{}'::text[]",
}


def sides_managed(role: Role) -> str:
    """SQL, with $1 the member: the sides whose households the caller may add to."""
    # `WHERE $1::text IS NOT NULL` types $1 for the rules that don't use it.
    return f"SELECT {_SIDES_MANAGED[role]} WHERE $1::text IS NOT NULL"


def may_change_guests(role: Role) -> bool:
    """Add, edit and delete households, guests and RSVPs the caller sees:
    partners, and coordinators (whose writes must stay on their sides:
    households_visible is checked again after the write)."""
    return _CAN[role]["guests"] in ("full", "scoped")


def functions_labelled(role: Role) -> str:
    """SQL over `functions f`: the functions a caller may list. Beyond those
    they see, a coordinator gets the name and date of every other guest
    function, to label RSVP columns; nothing else of it."""
    extra = " OR f.guest_event" if role == "coordinator" else ""
    return f"f.workspace_id = $1 AND $2::text IS NOT NULL AND ({_FUNCTION_SCOPE[role]}{extra})"


# ── Guest logistics (#12) ────────────────────────────────────────────────────
# Rooms, pickups and seats belong to guests and households, so they follow
# households_visible. Hotels and tables are the workspace's: partners change
# them, coordinators read them. Check-in lists the caller's households, but its
# headcount is the whole function's, so the caterer gets one number.

def may_change_hotels_and_tables(role: Role) -> bool:
    """The workspace's hotels and tables: partners only."""
    return may_edit(role, "logistics")


def households_anywhere() -> str:
    """Every household in the workspace, $2 typed: for counts that must be
    whole (a table's fill, the caterer's headcount), never for listing."""
    return "h.workspace_id = $1 AND $2::text IS NOT NULL"


def may_change_logistics(role: Role) -> bool:
    """Rooms, pickups and seats of the guests and households the caller sees."""
    return _CAN[role]["logistics"] in ("full", "scoped")


def may_check_in(role: Role) -> bool:
    """Mark the households the caller sees arrived."""
    return _CAN[role]["checkin"] in ("full", "scoped")


# ── Documents, shopping and their files (#14) ────────────────────────────────
# Partners only (docs/access.md). A document is both partners' when shared and
# its owner's when private; a shopping item is hidden from `hidden_from` until
# `hidden_until` (for good when that's empty). A file follows the item it is
# attached to, and an unattached file is its uploader's alone.

_NOTHING = "false AND $1::text IS NOT NULL AND $2::text IS NOT NULL"


def may_upload(role: Role) -> bool:
    """Only partners own anything a file can belong to."""
    return any(may_edit(role, area) for area in ("documents", "shopping", "journey", "honeymoon")) or may_use_my_space(role)


def may_change_document(caller_id: str, owner_id: str) -> bool:
    """Rename, move, share or delete: the owner only, shared or not."""
    return caller_id == owner_id


def may_hide_shopping_item(caller_id: str, created_by: str, hidden_from: str | None) -> bool:
    """Only who added an item makes it a surprise, and never from themselves."""
    return caller_id == created_by and hidden_from != caller_id


def documents_visible(role: Role) -> str:
    """SQL over `d`, with $1 the workspace and $2 the member."""
    if not may_read(role, "documents"):
        return _NOTHING
    return "d.workspace_id = $1 AND (d.visibility = 'shared' OR d.owner_id = $2)"


def shopping_visible(role: Role) -> str:
    """SQL over `s`, with $1 the workspace and $2 the member."""
    if not may_read(role, "shopping"):
        return _NOTHING
    return (f"s.workspace_id = $1 AND (s.hidden_from IS DISTINCT FROM $2"
            f" OR (s.hidden_until IS NOT NULL AND s.hidden_until <= {_IST_TODAY}))")


def weekly_photos_visible(role: Role) -> str:
    """SQL over `c` (challenges), with $1 the workspace and $2 the member: a
    weekly photo is its challenge owner's alone, never the partner's."""
    if not may_use_my_space(role):
        return _NOTHING
    return "c.workspace_id = $1 AND c.owner_id = $2"


def journey_visible(role: Role) -> str:
    """SQL over `m` (memories), with $1 the workspace and $2 the member: both
    partners', nobody else's."""
    if not may_read(role, "journey"):
        return _NOTHING
    return "m.workspace_id = $1 AND $2::text IS NOT NULL"


def decisions_visible(role: Role) -> str:
    """SQL over `d` (decisions), with $1 the workspace and $2 the member: both
    partners', nobody else's."""
    if not may_read(role, "decisions"):
        return _NOTHING
    return "d.workspace_id = $1 AND $2::text IS NOT NULL"


def honeymoon_visible(role: Role) -> str:
    """SQL over `t` (the trip and its research, days, packing and documents),
    with $1 the workspace and $2 the member: both partners', nobody else's.
    Packing rows go through packing_visible instead."""
    if not may_read(role, "honeymoon"):
        return _NOTHING
    return "t.workspace_id = $1 AND $2::text IS NOT NULL"


def packing_visible(role: Role) -> str:
    """SQL over `p` (packing_items), with $1 the workspace and $2 the member:
    the shared list and the caller's own. The other partner's personal list
    reaches them only as packed/total."""
    if not may_read(role, "honeymoon"):
        return _NOTHING
    return "p.workspace_id = $1 AND (p.owner_id IS NULL OR p.owner_id = $2)"


def partner_packing_visible(role: Role) -> str:
    """SQL over `p` (packing_items), with $1 the workspace and $2 the member:
    the other partner's personal list, which the caller may only count
    (packed/total), never list."""
    if not may_read(role, "honeymoon"):
        return _NOTHING
    return "p.workspace_id = $1 AND p.owner_id IS NOT NULL AND p.owner_id <> $2"


def files_visible(role: Role) -> str:
    """SQL over `f`, with $1 the workspace and $2 the member: the files the
    caller may download."""
    return f"""f.workspace_id = $1 AND (
        (f.owner_type IS NULL AND f.uploaded_by = $2)
     OR (f.owner_type = 'document' AND EXISTS (SELECT 1 FROM documents d WHERE d.id = f.owner_id AND {documents_visible(role)}))
     OR (f.owner_type IN ('shopping_photo', 'shopping_receipt')
         AND EXISTS (SELECT 1 FROM shopping_items s WHERE s.id = f.owner_id AND {shopping_visible(role)}))
     OR (f.owner_type = 'weekly_photo'
         AND EXISTS (SELECT 1 FROM challenges c WHERE c.id = f.owner_id AND {weekly_photos_visible(role)}))
     OR (f.owner_type = 'memory' AND EXISTS (SELECT 1 FROM memories m WHERE m.id = f.owner_id AND {journey_visible(role)}))
     OR (f.owner_type = 'trip_document'
         AND EXISTS (SELECT 1 FROM trip_documents t WHERE t.id = f.owner_id AND {honeymoon_visible(role)})))"""


# ── Email alerts (#64) ───────────────────────────────────────────────────────
# An alert is about something the member can see, by the area's own rule.

AlertKind = Literal["task", "vendor_payment", "function", "shopping"]
_ALERT_AREA: dict[AlertKind, str] = {
    "task": "tasks", "vendor_payment": "vendors", "function": "functions", "shopping": "shopping",
}


def alert_kinds(role: Role) -> list[AlertKind]:
    """What a role can be alerted about: the areas it reads."""
    return [kind for kind, area in _ALERT_AREA.items() if may_read(role, area)]


def vendor_payments_visible(role: Role) -> str:
    """SQL over `v` (the payment's vendor), with $1 the workspace and $2 the member."""
    if not may_read(role, "vendors"):
        return _NOTHING
    return "v.workspace_id = $1 AND $2::text IS NOT NULL"


def tasks_alerted(role: Role) -> str:
    """SQL over `tasks t`: of the tasks the member sees, those that are theirs
    to be reminded of. One nobody owns is the Partners'."""
    unowned = " OR NOT EXISTS (SELECT 1 FROM task_owners o WHERE o.task_id = t.id)" if role == "partner" else ""
    return f"({task_owned_by('$2')}{unowned})"


def may_add_alert_recipients(role: Role) -> bool:
    """Send their alerts to other people too, or not to themselves: Partners
    only. Everyone else's go to the address they sign in with."""
    return role == "partner"


def shopping_surprise() -> str:
    """SQL over `s`: hidden from someone now. Only the member's own address
    hears of one, never an added recipient, whoever that is."""
    return f"(s.hidden_from IS NOT NULL AND (s.hidden_until IS NULL OR s.hidden_until > {_IST_TODAY}))"
