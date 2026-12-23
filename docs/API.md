# Shared API

Every UI variant (`apps/variant-*`, `design/variant-*`) talks to the same API. A variant may lay things out differently, but it reads and writes only what is defined here. If a variant needs new data, add it to the contract first, so all variants can use it.

The contract is three documents:

| Document | What it holds |
|---|---|
| [`openapi.yaml`](openapi.yaml) | Every route, request and response (OpenAPI 3.1). The TypeScript client is generated from it. Lint with `npm run lint:api` at the repo root. |
| [`data-model.md`](data-model.md) | Every stored entity, its fields and relationships. |
| [`access.md`](access.md) | What partner, coordinator and helper may see and change, and the My space rule. |

## Principles

- **One workspace per couple.** Every row belongs to a workspace, and the workspace comes from the session; no route takes a workspace id.
- **Access is data the server enforces.** The access-policy module decides, per member and item, full / scoped / read / status / none ([`access.md`](access.md)). A variant can never show more than the API returns.
- **My space is the owner's to share (ADR 0006).** Each goal, habit and grooming item is `visible` (the other partner reads it in full, read-only, through `GET /partner/goals`, `/partner/habits` and `/partner/grooming`) or `private` (it only counts in `GET /partner/status`, whose schema has no text fields at all). New items are `visible`. The Journal goes to nobody but its owner, and coordinators and helpers get nothing of My space.
- **Money is integer rupees**; formatting (`₹9,95,000`, `₹9.95L`) is the UI's job.
- **Dates are ISO** (`2027-01-30`); instants carry the Asia/Kolkata offset. "53 days to forever" is computed in the UI from `workspace.weddingDateTime`, which the server derives from the Function marked as **The wedding** (`workspace.weddingFunctionId`): its date at its time, or at 00:00 when the time is not fixed yet. It is null while no Function is marked or The wedding has no date, and then the UI asks the couple to set their wedding date. A Function's date and time may both be null ("not fixed yet"). A workspace is created at its first partner's first sign-in.
- **Totals are computed by the server** (budget, vendor balances, headcounts, readiness, streaks), so every variant shows the same numbers.
- **camelCase on the wire**, matching `shared/mock/types.ts`; snake_case in the database. Enum values also match the mock (`'Final month'`, `"Bride's family"`), so the apps change as little as possible.
- **Times are `HH:MM`** (24-hour IST); `timeNote` covers "Sunday Mass".
- **Invite-only.** A first sign-in joins the workspace a pending invite is for. Without one, only an email on the server's `WORKSPACE_CREATORS` list gets a new workspace; anyone else is signed in with no workspace, and every member route answers 403 `/problems/invite-only` (401 still means signed out).
- **Rate limited.** Sign-in, writes, calendar-feed fetches and the pages behind links in alert emails may return 429 `/problems/rate-limited` with `Retry-After`, counted per client IP.
- **A calendar feed for Google and Apple Calendar.** Each member can make one private `.ics` link (`POST /me/calendar-feed`) and paste it into Google Calendar (Other calendars → From URL) or Apple Calendar (File → New Calendar Subscription). It holds what `GET /calendar` gives them, from 60 days ago to 60 days after the wedding (a year ahead while there's no wedding date). It's one-way, and only a hash of its token is stored, so the URL is shown once; making a new link replaces the old one.
- **Email alerts, off until asked for (#64).** Each member can turn on one email a day, around 08:00 IST, about dated tasks, instalments to vendors, functions and shopping, and choose how many days ahead for each kind (`PUT /me/alerts`) or for one item (`PUT /me/alerts/items/{kind}/{id}`). An email holds only what the member may see. `available` in `GET /me/alerts` says whether the server is set up to send. A Partner can also add up to five people (`/me/alerts/recipients`), each asked by email to confirm first (at most three times); they get the same dates less any surprise, and every alert to them has an unsubscribe link. The pages behind those links (`/alerts/confirm/{token}`, `/alerts/unsubscribe/{token}`) need no session: opening one only shows a button, so a mail scanner changes nothing.
- **Also an MCP server.** `/mcp` serves the same data, under the same access rules, to Claude Desktop and other MCP clients, with OAuth scopes on top. Its tools, scopes and limits are in [`api/mcp.md`](api/mcp.md), not in `openapi.yaml`.
- **A Slack check-in for the Forever Challenge (#64).** A Partner links their own Slack account with a one-time code (`POST /me/slack/code`, sent to the bot as `link CODE`), and the bot asks about their day in a direct message at their hour (`PATCH /me/slack`). `POST /slack/events` is for Slack only: it has no session and checks Slack's signature. What is sent to the language model, and how to set it up, are in [`slack-check-in.md`](slack-check-in.md).
- **Unexpected errors** are 500 `/problems/internal` with no details; the details are in the server's logs.

## Modules

| Module | Routes (under `/api/v1`) |
|---|---|
| Health | `/health` (no session) |
| Auth | `/auth/google/start`, `/auth/google/callback`, `/auth/signout`, `/me`, `/me/connections` (MCP clients the caller connected), `/me/alerts` (the caller's email alerts, `/items/{kind}/{id}` for one item, `/test`, `/recipients` for who else gets them), `/alerts/confirm/{token}` and `/alerts/unsubscribe/{token}` (web pages, no session) |
| Workspace, members, invites | `/workspace`, `/members`, `/invites` |
| Home | `/home`, `/activity` |
| Functions, calendar, run-sheets | `/functions`, `/functions/{id}/run-sheet`, `/run-sheet-items/{id}`, `/calendar`, `/events`, `/me/calendar-feed` (the caller's private feed link) and `/calendar/feed/{token}.ics` (the feed itself, no session) |
| Tasks | `/tasks` (filters `list=today\|overdue\|mine\|partner\|week`), subtasks, comments |
| Budget | `/budget`, categories, items, payments, columns, `/budget/sources`, contributions |
| Guests | `/households`, `/households/{id}/rsvp/{functionId}`, `/guests`, `/guests/{id}/rsvp/{functionId}`, `/guests/summary`, `/guests/import` |
| Logistics | `/hotels`, `/pickups`, `/tables`, `/households/{id}/seat`, `/checkin/{functionId}` |
| Vendors | `/vendors`, `/vendors/summary`, `/vendors/{id}/payments`, `/vendor-payments/{id}` |
| Files | `/files` (upload: JPEG, PNG, HEIC, WebP, PDF, up to 15 MB), `/files/{id}` (download, authorised by the owning item) |
| Documents | `/documents`, `/registration` |
| Shopping | `/shopping` |
| My space | `/me/challenge` (rules, days, weekly photos), `/me/slack` (the caller's Slack check-in), `/slack/events` (from Slack, signed, no session), `/me/grooming`, `/me/goals`, `/me/habits`, `/me/journal`, `/partner/status`, `/partner/goals`, `/partner/habits`, `/partner/grooming` (the other partner's Visible items) |
| Journey | `/memories` |
| Honeymoon | `/trip`, `/trip/research` (+ votes), `/trip/days`, `/trip/packing`, `/trip/documents` |
| Decisions | `/decisions` (Partners only; options, the chosen one, who decided, when, why and a linked item) |

The Google OAuth redirect URI is `{origin}/api/v1/auth/google/callback`; the credentials setup (#2) must register exactly that path.

## Targets and personal budgets (#35)

- The **Workspace** has an optional combined **Target** for the whole wedding, and each **Partner** an optional personal Target. Both are budget data, so they are read only inside `GET /budget` (`targets`) and written only with `PATCH /budget/targets`, both partner-only. They are not on `Workspace` or `Member`, so Coordinators and Helpers, who can read those, see no more of the budget than before.
- A Partner sets the combined Target and their own personal Target; `null` clears either.
- A budget category's planned amount is its `budget`. A category may have an `ownerId`, a Partner: that Partner's personal budget. Owned categories are on the sheet like any other, so both Partners see them and they count in every total.
- `targets.combined` compares the combined Target with what's planned across the whole sheet (owned categories included). `targets.partners[]` compares each Partner's personal Target with the planned amounts of the categories they own.

## Parts of the budget (#64)

- A Partner's part is the categories they own; categories with no `ownerId` are Shared. Each category's `totals` are the server's, and every category is in exactly one part, so the parts add up to the sheet's `totals`.
- `Member.weddingSide` (`bride`, `groom` or null) names the parts. Either Partner sets it for either Partner with `PATCH /members/{memberId}`; Coordinators and Helpers can't. When it is null, or the same for both, the app goes by names.
- A Source is on a payment, and a pledge is the Source's for the whole wedding, so a part has an amount paid per Source but no pledge of its own. Vendor payments have no category, so they belong to no part.

## Onboarding (#37)

- The **Partner** who created the **Workspace** (its earliest-joined Partner) goes through **Onboarding** the first time they sign in. `GET /me` says so: `onboarding` is `workspace` for them until it is over, and null for everyone else (the invited Partner, Coordinators and Helpers). The app sends whoever gets `workspace` to its Onboarding screen.
- Each step saves through the ordinary endpoints as it is completed (step 1 creates Functions and marks The wedding with `PATCH /workspace`; step 2 sets their dates, times and venues with `PATCH /functions/{id}`, null date and time for "not fixed yet"), so leaving halfway keeps what was entered.
- `POST /workspace/onboarding` with `{"skipped": false}` at the end, or `{"skipped": true}` on Skip, ends it for the Workspace: `Workspace.onboardedAt` and `onboardingSkipped` record when and how. Partners only; once set it stays, and a second call changes nothing.
- Workspaces that already had Functions before #37 count as onboarded.

### Personal steps (#39)

- The creating Partner's Onboarding gains step 5, inviting their partner (`POST /invites` with `role: partner`, skippable), and step 6, personal prep: each pick (Fitness, Skin, ...) becomes a Visible goal in their My space (`POST /me/goals`), which they can edit or delete afterwards like any other.
- Each **Partner** records when they finished their personal steps: `POST /me/onboarding` (no body) sets `Me.personalOnboardedAt`. Partners only; once set it stays. The creating Partner's app calls it after step 6, before ending the Workspace's Onboarding.
- The invited Partner (any Partner but the Workspace's earliest-joined) gets `Me.onboarding: personal` until their `personalOnboardedAt` is set, whether or not the Workspace's own Onboarding is over. The app shows them two steps: their personal Target (`PATCH /budget/targets` with `personal`), then personal prep. Skipping also calls `POST /me/onboarding`, so it is shown once.
- The creating Partner never gets `personal`, even after skipping the Workspace's Onboarding. Coordinators and Helpers never get either, and `POST /me/onboarding` is 403 for them.
- Partners of a Workspace already onboarded before #39 count as having finished their personal steps.

## Differences from `shared/mock`

The apps still run on `shared/mock`. These are the places the contract differs from it. Each is resolved when an app's data layer switches to the API (#8 for Variant A, #17 and #18 for B and C), not by editing the mock now, so the wireframes keep working.

| Mock | Contract | Why |
|---|---|---|
| `Member.role`: `owner \| family_coordinator \| helper` | `partner \| coordinator \| helper` | The spec's names. The apps' role labels (`Owner`, `Family coordinator`) change with them. |
| `MemberId` is a fixed union (`'thomas' \| 'helena' \| …`) | Opaque string ids | Real members come from sign-in. |
| `Member.scope` is a sentence | `scope { sides[], functionIds[], note }` | The server enforces scope, so it has to be structured. `note` keeps the sentence. |
| `Workspace.couple`, `weddingDate`, `weddingTime`, `today` | `partnerIds`, `weddingDateTime` only | Date and time derive from `weddingDateTime`; `today` is the real clock. |
| `Workspace.church`, `receptionVenue` (until #33) | Gone; `weddingFunctionId` marks The wedding, and venues live on Functions | A wedding is any set of Functions, not always a church and a reception (#33). |
| `Guest.household` is a name; seating groups by that name (Variant C) | `Household` entity; `Guest.householdId`; `household` kept as a read-only display name | Seating and check-in work on households (spec stories 37, 42, 43). |
| No seating type; Variant C keeps `tables` and `TABLE_CAP` in `src/data/extra` | `SeatingTable { number, label, capacity }`, capacity per table, 409 when full | Capacity is enforced by the server. |
| `Transport { guestId, car, driver, status }` separate from `Guest.pickup` | `PickupAssignment` (`/pickups/{guestId}`) joins the guest's pickup with car, driver and status | One record per pickup. |
| `Vendor.paid`, `Vendor.functions` | `paid` computed from `payments[]`; `functionIds` | Payments and balances per vendor (story 46). |
| `UpcomingPayment` list | `VendorPayment`s with `paidOn: null`, on Home as `upcomingPayments` | Same data, one source. |
| `Contribution { source, amount }`, `Payment.source` as free text | `Source { id, name, position, side, totals { pledged, paid } }` from `/budget/sources`; `Contribution { id, sourceId, amount \| null, note }`; `Payment.sourceId` | Sources are an editable list (#34). Removing one in use is 409 `/problems/source-in-use`. |
| `time: '10:30 AM'`, `'Sunday Mass'` (functions, calendar, run-sheets, grooming, pickups) | `time: 'HH:MM' \| null` + `timeNote` | Times are data; "10:30 AM" is UI formatting. |
| `Guest.accommodation.nights: '28–31 Jan'` | `checkIn`, `checkOut` dates | Dates are ISO (story 40). |
| `Guest.side` editable | Read-only, from the household | A household has one side. |
| `Guest.rsvp` only per guest | Also `PUT /households/{id}/rsvp/{functionId}` and `Household.rsvp` (`mixed` when guests differ) | RSVPs per function per household (story 37). |
| `runSheets: Record<functionId, item[]>`, items without ids | `RunSheetItem { id, functionId, position, … }` from `/functions/{id}/run-sheet` | Items are edited and reordered one at a time. The mock's items have `id` and `position` too since #54. |
| `grooming { routines[], appointments[] }` (`GroomingRoutine`, `Appointment`) | One `GroomingItem` with `kind: routine \| appointment` | One list, one route. |
| `Memory.photo`, `weeklyPhotos[].url` as URLs | `FileRef`, written via `photoFileId` / `PUT /me/challenge/photos/{week}` | Real uploads with access checks. |
| Top-level `activity: { by, text, ago }[]` | `ActivityEntry { actorId, verb, object, change, at }` | Structured, so it can be filtered by access. |
| `Trip.documents`, `packing` items without ids | `TripDocument { id, name, done, file }`, `PackingItem { id, item, list, packed }` | Edited one at a time. |
| `BudgetCategory`, `BudgetItem` have no stored Total | `total` (and `totalNote` on the line) as typed in the Sheet | The template's Total column is entered by hand. |
| `Task.comments[].ago`, `Task.activity: string[]` | `Comment.at` instant; `ActivityEntry` objects | "2h ago" is computed in the UI. |
| `Task.subtasks[]` without ids | `Subtask` with `id` | Subtasks are edited one at a time. |
| `Challenge.modeHelp` | Not in the API | UI copy. |
| `Challenge.partnerSummary` | `GET /partner/status` → `PartnerStatus` | Partner data never rides inside your own challenge. |
| `Challenge.weightKg[]` | `DayLog.weightKg` | Logged per day. |
| `Goal.owner: MemberId \| 'both'`, `Goal.visibility: 'shared'` | `Goal.shared: boolean`; `owner` null for shared goals; `period: date \| week \| month`; `startValue` is where `current` was when the goal was set (null when not known; the mock's `start`); `target` may be null; `visibility: visible \| private` for the rest | Shared goals belong to both; the owner picks Visible or Private for everything else. |
| `Doc.size: string`, no file | `Document.file: FileRef` (`size` in bytes) | Real uploads. |
| `ShoppingItem.photo`, `receipt.url` (URLs or data URLs) | `photo`, `receipt.file` as `FileRef`; written via `photoFileId`, `receiptFileId` | Upload first, then attach (story 18). |
| `ShoppingItem.hiddenFrom: MemberId` | `hiddenFrom` + `hiddenUntil` | Surprise until a reveal date. |
| `Trip.packing { mine, partner, shared }` with full partner items | `packing { shared, mine, partner: { packed, total } }` | The other partner's personal list is status only. |
| `Decision.link { type, id }` | `Decision.link { type, id, label }` | The server names the item, so the page needn't load every vendor, task and budget line. |
| `Visibility: private \| summary \| shared` | `shared \| private` on Our space items; `visible \| private` (`MySpaceVisibility`) on My space items; status is a separate schema, not a value | Status-only must not be a flag a client could ignore. |
| `RunSheetItem.owner: MemberId \| string` | `ownerMemberId` or `ownerLabel` | Separates members from free text. |

### Carried over from the mock

Not named in #1's module list, but kept because the wireframes already use them and they fit inside a named module: the registration checklist (Documents), budget contributions (Budget; Amma's scope is "Bride's side guests and contribution"), itinerary days (Honeymoon), `hiddenUntil` reveal dates (Shopping), and `Me.can` (lets the UI hide what the server would refuse).

### Not in the contract yet

In the mock or the old draft, but out of scope for #1 or not named in it. They stay in the mock for design work:

- `presence`, `notifications`: real-time collaboration and in-app notifications are out of scope (email alerts are `/me/alerts`).
- `insights`, `ai`: the AI assistant backend is out of scope. When it comes, it reads Our space only.
- `boards` (Inspiration), `search` (⌘K), `homeSpace` (Life after the wedding), grooming `outfits`, `readiness.change`, `onThisDay`, `palette`.
