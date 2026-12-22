# Partner status and My space visibility

- Date: 2026-12-09
- Issue: #7 (spec #1, stories 13, 14, 57, 59)
- Status: approved by Thomas, 2026-12-09; goal progress now runs from a goal's start value (#52; rules in `docs/data-model.md`, "Goal progress"); partly superseded by ADR 0006 (2026-12-21): items are `visible` or `private` instead of `summary` or `private`, the partner reads Visible items in full, and status counts every item, Private ones included.

## Problem

My space is private to each partner. The other partner should be able to encourage them by seeing their progress ("4/5 done", rings, streaks), but never their entries. Until now the contract fixed what the partner sees and gave the owner no say. It also had no answer for areas that aren't built yet, or that have nothing to share.

This design settles three things:

- what the partner sees;
- who decides what they see;
- how `GET /partner/status` reports each area.

#7 builds it for goals. Challenge, habits and grooming follow the same rules when their modules land.

## Decisions

1. **The owner decides, per item.**
   - Every goal, and later every habit and grooming item, has `visibility` set to `private` or `summary`. The default is `summary`.
   - A `summary` item counts in the partner's status.
   - A `private` item counts for nobody but its owner. To the partner it is indistinguishable from an item that doesn't exist.
   - The partner never sees titles, notes, logs, dates, photos or journal text, whatever the visibility.
2. **Shared couple goals stay as they are.** A goal with `shared: true` belongs to both partners. Both see it and edit it in full. It ignores `visibility` and never counts in either partner's status.
3. **An area with nothing to show is `null`.** This covers four cases: the area isn't built, the partner hasn't started it, it has no items, or every item is private. The UI shows "nothing shared yet" rather than a misleading 0/0 ring.
4. **Status is computed on read.** There is no status table to drift. Each My space area exposes one function returning its status object (or `null`) for a member, and `/partner/status` combines them. Only those functions read the other partner's rows for status, and they return numbers only.
5. **Goals report a progress ring as well as counts.** See the next section.
6. **Nudge and the joint challenge streak are designed now and built later.** Nudge waits for a notification channel; the joint streak waits for the challenge module.

## `PartnerStatus`

```yaml
PartnerStatus:
  required: [memberId, challenge, goals, habits, grooming]
  memberId: string                       # the other partner
  challenge: null | {day, length, doneToday, totalToday, streak, jointStreak}
  goals:     null | {done, total, progress}
  habits:    null | {doneToday, total}
  grooming:  null | {done, total}
```

### `goals` (built in #7)

Over the partner's own goals where `shared` is false and `visibility` is `summary`:

- **`total`**: how many of those goals there are. If it would be 0, `goals` is `null` instead.
- **`done`**: how many of them are done. Whether a goal is done depends on what it has:
  - **A target** (`target` not null): the target alone decides; it is done when `current >= target`. Milestones don't count.
  - **No target, but milestones**: it is done when every milestone is done.
  - **Neither**: it is not done.
- **`progress`**: the average of each goal's own progress, rounded to two decimals. A goal's progress is:
  - **With a target**: `min(current / target, 1)`, or for a target of 0, `1` if done and `0` if not.
  - **No target, but milestones**: the share of its milestones that are done.
  - **Neither**: `0`.

### The other areas (built with their modules)

- **`challenge`**: `jointStreak` counts the consecutive days on which both partners completed their challenge day. Its rules (which rules count, missed days) are part of the challenge module's design.
- **`habits`**: counts only habits with `visibility: summary`.
- **`grooming`**: counts only grooming items with `visibility: summary`.
- **Journal**: never appears in `PartnerStatus`.

## Access

All checks go through `forever_api/access.py`.

| Route | Partner | Coordinator, helper |
|---|---|---|
| `GET`, `POST /me/goals`; `PATCH`, `DELETE /me/goals/{goalId}` | Their own goals and shared goals. The other partner's goal ids are 404. | 403 (`mySpace: none`) |
| `GET /partner/status` | 200. 404 `/problems/no-partner` while they are the only partner. | 403 |
| `POST /partner/nudge` (later) | 204. At most one a day per sender, otherwise 429 with `Retry-After`. 404 with no partner. | 403 |

Two more rules for goals:

- `GET /me/goals` returns the caller's own goals plus all shared goals of the workspace. It never returns the other partner's own goals, whatever their visibility.
- On the wire a shared goal has `owner: null`. Either partner may edit or delete it. Setting `shared` to false makes it the caller's own goal, so it never lands in the other partner's My space.

## Data

- **`goals` table**, following `docs/data-model.md`: `id`, `workspace_id`, `owner_id` (→ member), `shared`, `visibility` (`private` | `summary`, default `summary`), `title`, `period` (`date` | `week` | `month`), `start_date`, `target_date`, `current`, `target`, `unit`, `milestones` (jsonb), `created_at`, `updated_at`.
  - For a shared goal, `owner_id` is the member who created it. It is kept for history and not sent on the wire.
  - Deleting a member deletes their own goals but keeps the shared goals they created.
- **`nudges` table (later)**: `id`, `workspace_id`, `from_member_id`, `to_member_id`, `at`.

## Contract changes

- **`GoalInput`**: add `visibility` (`private` | `summary`, default `summary`, ignored when `shared`).
- **`PartnerStatus`**: make each area nullable, and add `goals.progress` and `challenge.jointStreak`.
- **`/partner/status`**: document 404 `/problems/no-partner`.
- **New route**: add `POST /partner/nudge`, marked as not yet built.
- **`docs/access.md`**: replace the open question with this per-item rule.
- **`docs/data-model.md`**: add `visibility` to goal, habit and grooming; add `nudge`.

## Testing

All tests sit at the HTTP API seam: pytest against a real Postgres, signing in as each member with the fake Google from #6.

- **Owner CRUD:** the owner can create, list, edit and delete goals with each period (date, week, month), including progress and milestones. Validation errors are 400.
- **Shared goals:** a shared goal appears in full for both partners, with `owner: null`, and either partner can edit it.
- **The partner can't see goals:** the partner's `GET /me/goals` never includes the owner's `private` or `summary` goals.
- **The partner can't change goals:** the partner's `PATCH` and `DELETE` on the owner's goal ids are 404, and the goals are unchanged afterwards.
- **What status counts:** `/partner/status` counts only `summary`, non-shared goals; adding a `private` goal changes nothing. `done` and `progress` follow the rules above, checked against worked examples.
- **Status never leaks:** the raw response body contains none of the owner's goal titles, units or milestone labels.
- **Empty status:** `goals` is `null` when the partner has no summary goals. `challenge`, `habits` and `grooming` are `null` in #7.
- **Roles:** coordinators and helpers get 403 on `/me/goals*` and `/partner/status`.
- **No partner:** `/partner/status` is 404 while there is only one partner.

## Out of scope for #7

- Nudge delivery and the `nudges` table.
- The challenge, habits and grooming modules.
- Item-level scope for coordinators and helpers. Per #7's decision, #7 enforces area-level access, and each area enforces its own scope through `access.py` when it is built.
