# Access rules

Who may see and change what. The server enforces every rule here in one access-policy module; a variant can never show more than the API returns. Every operation in [`openapi.yaml`](openapi.yaml) names its row in this table with `x-access-area`, and `scripts/validate-contract.sh` checks that the two agree.

## Roles

| Role | Who | In short |
|---|---|---|
| `partner` | Thomas and Helena, the two people getting married | Everything in Our space; their own My space; the other partner's My space as status only |
| `coordinator` | Family members such as Helena's mother | Only the sides (bride, groom, friends) and functions in their scope, plus their side's contribution if granted |
| `helper` | Cousins and friends such as Jerin | Only tasks assigned to them, and what those tasks need |

A coordinator's scope is `Member.scope`: `sides[]`, `functionIds[]` and `contribution` (boolean). Partners set it when they invite or edit the member. Helpers have no scope beyond their assigned tasks.

## Levels

| Level | Meaning |
|---|---|
| full | Read and change everything in the area |
| scoped | Read, and where the note says so change, only the items inside the member's scope; everything else is invisible |
| read | Read everything in the area, change nothing |
| status | Only counts, rings and streaks; never the entries behind them |
| none | Nothing. Lists leave the items out and direct requests return 404 |

In the ticket's terms (full / status-only / none): `scoped` is full inside the member's scope and none outside it, `read` is full visibility without changes, and `status` is status-only.

## Access table

Each area is one `x-access-area` value.

| Area | Partner | Coordinator | Helper | Notes |
|---|---|---|---|---|
| `auth` | full | full | full | Own session only. Sign-in, sign-out, invite preview. |
| `workspace` | full | read | read | Wedding date and time, church, venue, place, tradition. Only partners edit. |
| `members` | full | read | read | Coordinators and helpers see names, avatars, colours and roles, not emails. Only partners change roles or remove members. Partners can't be removed. Anyone may edit their own name, short name and colour. |
| `invites` | full | none | none | List, create and revoke invites. Only one partner invite can exist. The public invite preview is under `auth`. |
| `functions` | full | scoped | scoped | Coordinator: reads every function, edits the ones in `functionIds`. Helper: reads functions linked to their tasks. |
| `calendar` | full | scoped | scoped | Coordinator: their functions, events they're in, their tasks. Helper: their tasks' dates and the linked functions. Coordinators may add calendar events for their functions. |
| `run-sheets` | full | scoped | scoped | Coordinator: reads and edits run-sheets of their functions. Helper: reads run-sheets of functions linked to their tasks; no edits. |
| `tasks` | full | scoped | scoped | Coordinator: tasks they own or that belong to their functions; may create and edit those. Helper: only tasks where they are an owner; may change status, tick subtasks and comment; can't create, delete, or edit other fields (403). |
| `budget` | full | none | none | The sheet, items, payments and columns. |
| `contributions` | full | scoped | none | Coordinator with `contribution: true`: reads and edits their own side's row (`bride_family` or `groom_family`); otherwise none. |
| `guests` | full | scoped | none | Coordinator: guests and households on their sides only, full edit including RSVPs. Summaries count only what they can see. A request for another side returns an empty list. |
| `guest-import` | full | scoped | none | Coordinator: may import; rows on other sides are flagged invalid and never saved. |
| `logistics` | full | scoped | none | Coordinator: pickups and room assignments for their sides' guests; reads hotels. |
| `seating` | full | scoped | none | Coordinator: reads tables, seats and unseats their sides' households. Capacity is enforced for everyone (409). |
| `check-in` | full | scoped | none | Coordinator: marks arrivals for their sides' households at their functions; sees the whole function's live headcount as numbers. |
| `vendors` | full | none | none | Vendors, payment schedules, upcoming payments and the category summary. |
| `documents` | full | none | none | Shared vault and the registration checklist. A document with `visibility: private` is in its owner's private vault: the other partner gets none, not even status. |
| `shopping` | full | none | none | An item with `hiddenFrom` set to a partner is none for that partner (left out of lists and counts, 404 directly) until `hiddenUntil`. |
| `my-space` | full | none | none | Own My space only: challenge, day logs, weekly photos, grooming, habits, private goals, journal. Every `/me/...` route reads the caller's own data; there is no route that takes another member's id. |
| `partner-status` | status | none | none | `GET /partner/status`: the other partner's challenge day, rules done today, streak and mode, plus habit and goal counts. Never rules, logs, notes, photos, goal names or journal entries. |
| `couple-goals` | full | none | none | Shared goals with `owner: both`. |
| `journey` | full | none | none | Our Journey memories. |
| `honeymoon` | full | none | none | Research, votes, decision, days, packing (shared and personal; both partners see both), trip documents. A vote is always the caller's own. |
| `files` | scoped | none | none | Upload, metadata and download. A file follows the item it is attached to: a weekly or outfit photo is the owner's only; a private vault document is the owner's only; a shopping photo is hidden along with its item. Unattached files are visible only to the uploader. |

## The My space rule

| Who asks | Their own My space | The other partner's My space |
|---|---|---|
| Partner | full | status (via `partner-status` only) |
| Coordinator | none (they have no My space) | none |
| Helper | none (they have no My space) | none |

## How the server answers

- **Invisible means 404.** Reading something outside your access (a partner's journal entry, a surprise shopping item, a guest on another side) returns 404 with no body detail, so private items don't reveal that they exist. Lists leave such items out, and totals and counts are computed over what the caller can see, except the budget and partner status, which are computed in full for partners.
- **Visible but not yours to change means 403.** For example a helper editing a task's title, or a coordinator changing the workspace.
- **Rule breaks mean 409.** A locked mandatory challenge rule, a table over capacity, a built-in budget column, removing a partner.
- **Files follow their item.** A download is checked against the item the file is attached to, never against the file alone.
- **No client-side trust.** Filters such as `side` narrow results further; they never widen them. The server ignores fields a role may not write and returns 403 when a request only contains such fields.
- **The AI assistant** (out of scope for now) may read Our space only; `private` and `summary` items and journal entries are never sent to it.

## Visibility values

`Visibility` on tasks, goals and similar items: `private` (owner only), `summary` (owner full, other partner status only), `shared` (everyone the area's row allows). The table above is the ceiling: an item's visibility can narrow access, never widen it beyond the row.
