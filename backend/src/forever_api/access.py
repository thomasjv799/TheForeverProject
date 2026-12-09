"""Area-level access per role, from docs/access.md's table.

This is the seed of the access-policy module (#7): every route asks it, none
checks roles itself. Item-level scope (sides, functions, task owners) arrives
with the areas that need it.
"""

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
