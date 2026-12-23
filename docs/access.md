# Access rules

What each role may see and change, area by area. The server enforces every line of this through one access-policy module that every route calls; no route does its own checks, and the UI never gets more than the API returns. Routes are in [`openapi.yaml`](openapi.yaml); entities in [`data-model.md`](data-model.md).

## Roles

| Role | Who | Count |
|---|---|---|
| **partner** | The couple (in the demo, Joel and Tara). Full access to Our space; owner of their own My space. | At most 2 per workspace; can't be removed. |
| **coordinator** | A family member managing part of the wedding (e.g. Susan, Tara's mother, for the bride's side). Scoped by `scope.sides` and `scope.functionIds`. | Any number. |
| **helper** | Someone given specific jobs (e.g. Nevin for the reception). Scoped by the tasks assigned to them. | Any number. |

## Levels

| Level (`Me.can` value) | Meaning |
|---|---|
| **full** (`full`) | See every field; create, change and delete. |
| **edit (scoped)** (`scoped`) | Full, but only for items inside the member's scope. Items outside it are **none**. |
| **read** (`read`) | See every field; change nothing. |
| **status** (`status`) | Counts, rings and streaks only, through a dedicated status schema (`PartnerStatus`, `Trip.packing.partner`). No titles, notes, logs, photos or text, ever. |
| **none** (`none`) | The area doesn't exist for this member. Lists come back empty or 403; single items come back 404, so their existence doesn't leak. |

## The table

| Area (`Me.can` key) | Partner | Coordinator | Helper |
|---|---|---|---|
| Workspace details (`workspace`) | full | read | read |
| Onboarding (`Me.onboarding`, `POST /workspace/onboarding`) | the Partner who created the Workspace goes through it; either Partner may end it | never shown; 403 | never shown; 403 |
| Personal steps of Onboarding (`Me.personalOnboardedAt`, `POST /me/onboarding`) | each Partner records their own; the invited Partner is shown them until then | never shown; 403 | never shown; 403 |
| Members list: name, avatar, role (`members`) | full: invite, change role or scope, remove, revoke invites | read | read |
| Home | full | filtered: only areas below they may see | filtered: their tasks and the functions they belong to |
| Activity feed | full, plus the changes they made themselves | entries about items they may see, plus their own changes | entries about their tasks, plus their own changes |
| Functions (`functions`) | full | **edit (scoped)**: functions in `scope.functionIds`; can't create or delete. Other guest functions: listed with name, date, time and their sides' RSVP counts only, to label RSVP columns (#11); no editing, no run-sheet. Other functions: none | read the functions linked to their tasks |
| Run-sheets (`runSheets`) | full | **edit (scoped)**: functions in scope; others none | read items they own (`ownerMemberId`), and those items' functions |
| Calendar (`calendar`) | full; only partners add, edit or delete appointments | read: functions in scope, appointments linked to them or where they are in `who`, and the dated tasks they may see | read: their tasks' due dates, those tasks' functions, and appointments where they are in `who` |
| Calendar feed (`/me/calendar-feed`, the `.ics` link) | their own link only; the feed holds exactly their Calendar row | the same | the same |
| Email alerts (`/me/alerts`) | their own settings only, and up to five other people to send theirs to (`/me/alerts/recipients`); emails about tasks they own or nobody owns, functions, unpaid instalments and shopping dates, each only if their row here lets them see it | their own, to their own address only; tasks they own, functions in scope | their own, to their own address only; tasks they own, those tasks' functions |
| Tasks (`tasks`) | full (except other partner's `private` tasks: none) | **edit (scoped)**: tasks linked to functions in scope or owned by them; may only create or edit a task so that it stays in scope | only tasks they own: read, change `status`, tick subtasks, comment |
| Budget sheet: categories, items, payments, columns (`budget`) | full | none (403) | none (403) |
| Budget Targets: the combined Target, personal Targets, owned lines (part of `budget`) | full: set the combined Target and their own personal Target; see and edit both Partners' owned lines | none (403; not on `Workspace` or `Member` either) | none (403; not on `Workspace` or `Member` either) |
| A Partner's wedding side (`Member.weddingSide`, `PATCH /members/{memberId}`) | full: either Partner sets it for either Partner | read (it is on the members list); setting it is 403 | read; setting it is 403 |
| Budget sources and contributions (`contributions`) | full: add, rename, reorder and remove sources; record contributions | **edit (scoped)**: only the source whose `side` is in their `scope.sides` (seeded as Bride's family / Groom's family, kept through renames): read it with its pledged and paid totals, rename or reorder it, and manage its contributions; can't add or remove sources | none |
| Households, guests, RSVPs (`guests`) | full | **edit (scoped)**: households whose side is in `scope.sides` | none |
| Guest summary | full | computed over their sides only | none |
| CSV import | full | **edit (scoped)**: rows must be on their sides | none |
| Hotels, pickups, seating (`logistics`) | full | **edit (scoped)**: guests on their sides; hotels read | none |
| Seating (part of `logistics`) | full | **edit (scoped)**: seat households on their sides; tables read, with their real fill | none |
| Check-in (`checkin`) | full | mark households on their sides arrived; live headcount for the whole function | none |
| Vendors and vendor payments (`vendors`) | full | none | none |
| Documents vault and registration (`documents`) | full for `shared` (only a document's owner renames, moves, shares or deletes it); own `private` documents only | none | none |
| Shopping (`shopping`) | full, except items with `hiddenFrom` = them until `hiddenUntil` (none); only who added an item makes it a surprise | none | none |
| Our Journey (`journey`) | full | none | none |
| Honeymoon research, votes, trip, days, shared packing, documents (`honeymoon`) | full | none | none |
| Decisions (`decisions`) | full; a link to the other Partner's `private` task reads as no link, and stays until the reader sets another link, which replaces it | none | none |
| Honeymoon personal packing | own list: full; other partner's list: **status** (`packed/total`) | none | none |
| Files | follow the item the file is attached to; unattached files: uploader only | same | same |

## The My space rule

My space (`mySpace` for your own, `partnerStatus` for the other partner's) is Forever Challenge, grooming, goals, habits and journal. The owner decides, per item, what the other partner sees (ADR 0006, superseding the status-only rule of #7). Goals, habits and grooming items have `visibility`:

- `visible` (the default for new items): the other partner reads it in full, read-only, through `GET /partner/goals`, `/partner/habits` or `/partner/grooming`.
- `private`: the other partner never sees its title or details. It still counts in their `GET /partner/status`.

| Who | Level |
|---|---|
| Owner | full |
| The other partner | **read** for `visible` goals, habits and grooming items; **status** over all of them, `private` included, through `GET /partner/status`; nothing of the Journal |
| Coordinator, helper | none (403), whatever the visibility |

The Slack check-in (`/me/slack`, #64) is part of the owner's own My space: each Partner sees, changes and unlinks only their own link, and neither the other partner nor anyone else is told about it. A Partner who stops being one is unlinked.

What `status` shows per area:

| Area | Partner sees | Never shown in status |
|---|---|---|
| Forever Challenge | day, length, rules done today / total today, streak, joint streak | rule names, day logs, water, weight, notes, weekly photos, mode |
| Goals | goals done / total, and average progress (one ring), over all their own goals | titles, each goal's progress values, milestones, dates |
| Habits | habits kept in their current period (today, this week or this month, by cadence) / total, over all their habits | titles, history |
| Grooming | items done / total, over all their items | titles, dates, places |
| Journal | nothing | everything |

- An area with nothing in it is `null`.
- The challenge always shows as status only.
- The Journal has no visibility setting. It is never returned to anyone but its owner.
- Nothing the other partner can read is editable by them: `PATCH` and `DELETE` on another partner's item answer 404.

`/me/*` routes always act on the caller's own My space; there's no route that takes another member's id for My space, and `/partner/*` routes always mean the one other partner. Shared goals (`shared: true`) are the exception: both partners see and edit them in full, because they belong to both. They never count in status and aren't repeated in `/partner/goals`.

The status rules are in [the partner-status design](superpowers/specs/2026-12-09-partner-status-design.md), amended by ADR 0006: status now counts every item, and `visible` items are readable in full.

## Enforcement notes

- **Server-side, always.** A helper calling `GET /vendors` gets 403, not a hidden button. Tests in #6 and #7 try exactly this and must be refused.
- **Not found beats forbidden for single items.** Asking for a private item you may not see returns 404, so ids don't confirm existence.
- **Filters can't widen scope.** `GET /guests?side=groom` from a bride's-side coordinator returns an empty list, not the groom's side.
- **Function readiness and calendar tasks follow task access.** Both are computed over the tasks the caller may see, so another member's private tasks never show as a calendar row or move a readiness figure.
- **Totals follow scope.** Computed numbers (guest summary, budget totals) are computed over what the caller may see, except check-in's live headcount, which is whole-function by design so the caterer gets one number.
- **Private tasks are their creator's.** A `private` task is seen only by the member who created it, whatever their role; it can have no other owner (#8).
- **Comments are their author's.** Anyone who can see a task may comment; only the author may delete a comment, partners included.
- **Files inherit.** Downloading a file runs the same check as reading its owning item.
- **AI scope (future).** When the assistant exists it reads Our space only; My space (Visible items included) and `private` items are never sent to it.
- **The Slack check-in is the one exception, and each Partner turns it on themselves (#64).** Once they link their Slack account, what they type to the bot goes to a language model with the labels and ids of their own challenge rules, today's water so far and the water target. Nothing else of My space, and no names, are sent. The bot answers only in a direct message, never a channel, since answers hold what a Partner may keep Private (ADR 0006).
- **Slack messages are the member, narrowed to their challenge.** `POST /slack/events` needs no session: Slack's signature is the credential, and the Slack account decides the member, whose role is looked up again on every message. An account that isn't linked gets linking instructions and nothing else.
- **A calendar feed is the member, read-only.** The `.ics` link needs no session: its token is the credential. Each fetch runs as the member the link belongs to, looked up again every time, so it shows exactly their Calendar row as it is now and never another member's private items. Each member makes, sees and revokes only their own link; removing a member revokes it.
- **An email alert is the member, read-only.** Each morning's email is gathered as the member it goes to, with their role looked up again and the same visibility rules as the API: a surprise in Shopping stays out of the email of the partner it's hidden from. It goes to the address they sign in with, and holds nothing from My space. A member may also ask for alerts on one task they can see but don't own; losing sight of the item ends them.
- **Someone a Partner adds to their alerts hears what that Partner hears, less any surprise.** That includes the Partner's own `private` tasks, since adding someone is the Partner's choice. A shopping item hidden from anyone goes only to the Partner's own address, even when the added address is another member's, until it's revealed. Nothing is sent to an address before its owner confirms, and unsubscribing (no sign-in) stops it at once. Coordinators and Helpers can't add anyone, and the people a Partner added are deleted if the Partner becomes one.
- **MCP is the member, narrowed.** A call through `/mcp` runs as the member who connected the client, with these same rules, and the member and role are looked up again on every call. The OAuth scopes they granted can only take away (`workspace:delete` is off by default), and members, roles, invites and workspace settings are never reachable there. Each member sees and revokes only their own connections (`/me/connections`). See [`api/mcp.md`](api/mcp.md).
