# 6. Partners choose what of My space the other partner sees

- Status: **Accepted** (Thomas, 2026-12-21)
- Date: 2026-12-21
- Supersedes: the "status only" rule for My space in `CLAUDE.md` and `docs/access.md` (#7)

## Context

Until now a partner saw only counts of the other partner's My space ("4/5 done"), never titles or details. Planning the onboarding's personal-prep step, Thomas decided My space should work as a partnership: the couple decide between themselves what they show each other.

## Decision

- **The owner decides, per item.** Each goal, habit and grooming item in My space is either **Visible** (the other partner sees it, read-only) or **Private** (the other partner sees only that it counts towards progress, never its title or details).
- **Shared goals** stay as before: owned, seen and edited by both partners.
- **The Journal is always private.** The other partner sees nothing of it.
- **Only the couple.** Coordinators and helpers never see any of My space, whatever its setting.

## Consequences

- `docs/access.md`, `docs/API.md` and `CLAUDE.md` change with it: "never show one partner's private details to the other" now reads "never show what its owner keeps Private".
- Existing items are `summary` or `private` today. Both become **Private**, so nothing is shown that its owner hasn't chosen to show; owners open items up themselves. A `private` item today doesn't count in the other partner's progress at all; once migrated, it does.
