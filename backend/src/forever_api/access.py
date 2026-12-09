"""Area-level access per role, from docs/access.md's table.

This is the seed of the access-policy module (#7): every route asks it, none
checks roles itself. Item-level scope (sides, functions, task owners) arrives
with the areas that need it.
"""

from collections.abc import Iterable
from typing import Literal

Role = Literal["partner", "coordinator", "helper"]
Level = Literal["full", "scoped", "read", "status", "none"]

AREAS = (
    "workspace", "members", "functions", "runSheets", "calendar", "tasks", "budget",
    "contributions", "guests", "logistics", "checkin", "vendors", "documents",
    "shopping", "journey", "honeymoon", "mySpace", "partnerStatus",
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
    """Their own My space (goals, and later challenge, habits, grooming)."""
    return _CAN[role]["mySpace"] == "full"


# Which My space rows a member reaches through /me/*: their own, plus the
# couple's shared ones, in their workspace. Never the other partner's own,
# whatever their visibility (the partner gets those only as numbers, through
# /partner/status). SQL over a table with workspace_id, owner_id and shared;
# $1 is the caller's workspace, $2 their member id.
OWN_OR_SHARED = "workspace_id = $1 AND ((NOT shared AND owner_id = $2) OR shared)"


def may_see_partner_status(role: Role) -> bool:
    """The other partner's My space, as status only."""
    return _CAN[role]["partnerStatus"] == "status"


# What a member may change on themselves, whatever their role.
OWN_DETAILS = frozenset({"name", "short", "initials", "color"})
# What only someone who manages members may change, on anyone.
MEMBERSHIP = frozenset({"role", "scope"})


def may_update_member(role: Role, is_self: bool, fields: Iterable[str]) -> bool:
    """Whether the caller may change these fields of a member: their own
    display details, and anyone's role or scope if they manage members.
    All or nothing, so a request that mixes in one refused field is refused."""
    for field in fields:
        if field in OWN_DETAILS:
            if not is_self:
                return False
        elif field in MEMBERSHIP:
            if not may_manage_members(role):
                return False
        else:
            return False
    return True
