# Access rules

What each role may see and change, area by area. The server enforces every line of this through one access-policy module that every route calls; no route does its own checks, and the UI never gets more than the API returns. Routes are in [`openapi.yaml`](openapi.yaml); entities in [`data-model.md`](data-model.md).

## Roles

| Role | Who | Count |
|---|---|---|
| **partner** | The couple (Thomas and Helena). Full access to Our space; owner of their own My space. | At most 2 per workspace; can't be removed. |
| **coordinator** | A family member managing part of the wedding (e.g. Amma for the bride's side). Scoped by `scope.sides` and `scope.functionIds`. | Any number. |
| **helper** | Someone given specific jobs (e.g. Jerin for the reception). Scoped by the tasks assigned to them. | Any number. |

## Levels

| Level | Meaning |
|---|---|
| **full** | See every field; create, change and delete. |
| **edit (scoped)** | Full, but only for items inside the member's scope. Items outside it are **none**. |
| **read** | See every field; change nothing. |
| **status** | Counts, rings and streaks only, through a dedicated status schema (`PartnerStatus`, `Trip.packing.partner`). No titles, notes, logs, photos or text, ever. |
| **none** | The area doesn't exist for this member. Lists come back empty or 403; single items come back 404, so their existence doesn't leak. |

## The table

| Area | Partner | Coordinator | Helper |
|---|---|---|---|
| Workspace details | full | read | read |
| Members list (name, avatar, role) | full: invite, change role or scope, remove, revoke invites | read | read |
| Home | full | filtered: only areas below they may see | filtered: their tasks and the functions they belong to |
| Activity feed | full | entries about items they may see | entries about their tasks |
| Functions | full | read all; **edit (scoped)** functions in `scope.functionIds` | read the functions linked to their tasks |
| Run-sheets | full | **edit (scoped)** for functions in scope; read the rest | read items they own |
| Calendar | full | read functions; appointments where they are in `who` | their tasks' due dates and functions |
| Tasks | full (except other partner's `private` tasks: none) | **edit (scoped)**: tasks linked to functions in scope or owned by them | only tasks they own: read, change `status`, tick subtasks, comment |
| Budget sheet (categories, items, payments, columns) | full | none | none |
| Budget contributions | full | **edit (scoped)**: their side's source only | none |
| Households, guests, RSVPs | full | **edit (scoped)**: households whose side is in `scope.sides` | none |
| Guest summary | full | computed over their sides only | none |
| CSV import | full | **edit (scoped)**: rows must be on their sides | none |
| Hotels, pickups | full | **edit (scoped)**: guests on their sides; hotels read | none |
| Seating | full | **edit (scoped)**: seat households on their sides; tables read | none |
| Check-in | full | mark households on their sides arrived; live headcount for the whole function | none |
| Vendors and vendor payments | full | none | none |
| Documents vault | full for `shared`; own `private` documents only | none | none |
| Registration checklist | full | none | none |
| Shopping | full, except items with `hiddenFrom` = them until `hiddenUntil` (none) | none | none |
| Our Journey | full | none | none |
| Honeymoon research, votes, trip, days, shared packing, documents | full | none | none |
| Honeymoon personal packing | own list: full; other partner's list: **status** (`packed/total`) | none | none |
| Files | follow the item the file is attached to; unattached files: uploader only | same | same |

## The My space rule

My space is Forever Challenge, grooming, goals, habits and journal. For every item there:

| Who | Level |
|---|---|
| Owner | full |
| The other partner | **status**, only through `GET /partner/status` |
| Coordinator, helper | none |

What `status` shows per area:

| Area | Partner sees | Never shown |
|---|---|---|
| Forever Challenge | day, length, rules done today / total today, streak | rule names, day logs, water, weight, notes, weekly photos, mode |
| Goals | goals done / total | titles, progress values, milestones, dates |
| Habits | done today / total | titles, history |
| Grooming | done / total | titles, dates, places |
| Journal | nothing | everything |

`/me/*` routes always act on the caller's own My space; there's no route that takes another member's id for My space. Shared couple goals (`shared: true`) are the one exception: both partners see and edit them in full, because they belong to both.

## Enforcement notes

- **Server-side, always.** A helper calling `GET /vendors` gets 403, not a hidden button. Tests in #6 and #7 try exactly this and must be refused.
- **Not found beats forbidden for single items.** Asking for a private item you may not see returns 404, so ids don't confirm existence.
- **Filters can't widen scope.** `GET /guests?side=groom` from a bride's-side coordinator returns an empty list, not the groom's side.
- **Totals follow scope.** Computed numbers (guest summary, budget totals) are computed over what the caller may see, except check-in's live headcount, which is whole-function by design so the caterer gets one number.
- **Files inherit.** Downloading a file runs the same check as reading its owning item.
- **AI scope (future).** When the assistant exists it reads Our space only; My space and `private` items are never sent to it.
