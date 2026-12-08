# Data model

Every entity the API stores, its fields and how entities relate. The wire format is [`openapi.yaml`](openapi.yaml); who may see what is in [`access.md`](access.md). `scripts/validate-contract.sh` checks that this document has a section for every entity and names every field.

## Conventions

These decisions apply everywhere and replace the older notes in `docs/API.md`.

- **One workspace per couple.** Every entity belongs to the workspace of the signed-in member. The workspace comes from the session, so paths never carry a workspace id (`/api/v1/tasks`, not `/workspaces/{id}/tasks`).
- **camelCase field names**, matching `shared/mock` and the generated TypeScript client. The snake_case names in the first draft of `docs/API.md` (`amount_inr`, `owner_ids`, `event_id`) are superseded.
- **Money** is `Money`: an integer number of rupees, never a float. Fields that can go negative (balances, amount left) are `MoneyDelta`. Lakh formatting (`₹9,95,000`, `₹9.95L`) is the UI's job.
- **Dates** are ISO dates (`2027-01-30`) in Asia/Kolkata. **Times of day** are 24-hour `HH:MM` (`LocalTime`); when there is no clock time (`Sunday Mass`) the time is null and `timeNote` carries the text. **Instants** (`createdAt`, `weddingDateTime`, `arrivedAt`) are `DateTimeIST`, always with the `+05:30` offset.
- **Ids** are opaque strings. Fixture ids from `shared/mock` (`thomas`, `t1`, `wedding`) are valid.
- **Members are referenced by id** (`MemberRef`). Fields keep the mock's names (`owner`, `owners`, `forMember`, `who`); some also accept free text where the person may be outside the app (run-sheet `owner`, shopping `forMember`).
- **Computed values are read-only** and come from the server, so every variant shows the same numbers: budget totals and subtotals, vendor `paid` and `balance`, the vendor category summary, function `invited`, `confirmed` and `readiness`, guest summaries, headcounts, task `bucket`, challenge `day`, `streak`, `best` and day `status`, habit `streak`.
- **Files** are uploaded once with `POST /files` and attached to an item by `fileId`. Items return a `FileRef`; the bytes come from `GET /files/{id}/content`, which is authorised against the owning item.
- **Write shapes.** Each entity has an `…Input` schema for create and update. Updates are partial (PATCH): send only what changes. Attachments are written as `…FileId` and read back as a `FileRef`.
- **Deletes** are hard deletes of the item and its children (a category's items and payments, a task's subtasks and comments). Nightly backups and point-in-time recovery cover mistakes.

## Relationships

```mermaid
erDiagram
  Workspace ||--|{ Member : has
  Workspace ||--o{ Invite : has
  Workspace ||--o{ WeddingFunction : has
  WeddingFunction ||--o{ RunSheetItem : "run-sheet"
  WeddingFunction ||--o{ CalendarEvent : "linked events"
  WeddingFunction ||--o{ Task : "linked tasks"
  Task ||--o{ Comment : has
  Member }o--o{ Task : owns
  Workspace ||--o{ BudgetCategory : has
  BudgetCategory ||--o{ BudgetItem : has
  BudgetItem ||--o{ BudgetPayment : has
  Workspace ||--o{ BudgetColumn : has
  Workspace ||--o{ Contribution : has
  Household ||--|{ Guest : groups
  Guest }o--o{ WeddingFunction : "RSVP per guest event"
  Guest }o--o| Hotel : "room"
  Guest ||--o| Pickup : "arrival"
  SeatingTable ||--o{ Household : seats
  Household }o--o{ WeddingFunction : "check-in"
  Vendor ||--o{ VendorPayment : schedule
  Vendor }o--o{ WeddingFunction : serves
  VendorPayment }o--o| BudgetItem : "recorded as"
  Member ||--o{ Document : uploads
  Workspace ||--o| Registration : has
  ShoppingItem }o--o| WeddingFunction : for
  Member ||--o| Challenge : "My space"
  Challenge ||--|{ ChallengeRule : has
  Challenge ||--o{ ChallengeDayLog : "one per day"
  Member ||--o{ GroomingRoutine : "My space"
  Member ||--o{ GroomingAppointment : "My space"
  Member ||--o{ OutfitPlan : "My space"
  OutfitPlan }o--|| WeddingFunction : for
  Member ||--o{ Habit : "My space"
  Member ||--o{ Goal : "My space or couple"
  Member ||--o{ JournalEntry : "My space"
  Workspace ||--o{ Memory : "Our Journey"
  Workspace ||--o| Trip : honeymoon
  Trip ||--o{ ResearchItem : research
  Trip ||--o{ TripDay : itinerary
  Trip ||--o{ PackingItem : packing
  Trip ||--o{ TripDocument : documents
  FileRef }o--|| Member : "uploaded by"
  FileRef }o--o| Document : "attached to (one item of any kind)"
```

In words:

- A **Workspace** has two partners and any number of coordinators and helpers (**Member**). **Invites** become members when accepted.
- A **WeddingFunction** has a run-sheet (**RunSheetItem**), calendar entries (**CalendarEvent**) and tasks. Guest events (`guestEvent: true`) collect RSVPs.
- A **Task** has owners (members), optional function, subtasks, **Comments** and an activity history.
- The **budget** is categories → items → payments, plus a workspace-wide column list and **Contributions**. A **VendorPayment** can be linked to a **BudgetItem**; marking it paid records a **BudgetPayment**.
- A **Household** groups **Guest** rows. RSVPs are stored per guest per guest event, and can be set for a whole household at once. Rooms come from **Hotel**; each guest who needs a pickup has a **Pickup**. A **SeatingTable** seats households up to its capacity. Check-in marks households arrived per function.
- A **Vendor** has a payment schedule (**VendorPayment**) and serves functions.
- A **Document** is in the shared vault or its owner's private vault. **Registration** is one checklist per workspace. A **ShoppingItem** may be for a function and may be hidden from one partner.
- Each partner has their own My space: one **Challenge** (rules, day logs, weekly photos), **GroomingRoutine**, **GroomingAppointment**, **OutfitPlan**, **Habit**, private **Goal** and **JournalEntry**. A Goal with `owner: both` is a shared couple goal in Our space.
- **Memory** items make up Our Journey. The **Trip** has research (with one vote per partner), days, packing items and documents.
- **FileRef** points to a stored file, uploaded by a member and attached to at most one item (`attachedTo {kind, id}`: a document, shopping item, budget payment, challenge weekly photo, outfit plan, memory, vendor contract or trip document). Downloads are authorised against that item.

### Session

Stored server-side; not a schema of its own. One row per signed-in device: member id, created and last-seen times (`DateTimeIST`), expiry, and a hashed token sent as the `fp_session` HttpOnly cookie. `POST /auth/signout` deletes the row. `GET /session` returns the member, the workspace and the partner's id.

## Entities

Shared types: `Id`, `MemberRef`, `Date`, `LocalTime`, `DateTimeIST`, `Money`, `MoneyDelta`, `Visibility`, `Side`, `Role` (see `schemas/common.yaml`). Nested value types (`Accommodation`, `PickupNeed`, `Period`, `Subtask`, `WeeklyPhoto`, `BudgetTotals`) are defined in the module schemas.

### Workspace, members and files

#### Workspace

One per couple. Created by the first partner's first sign-in.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `couple` | MemberRef[] | required; The two partners' member ids (one until the partner accepts). |
| `weddingDate` | Date | required |
| `weddingDateTime` | DateTimeIST | required; Start of the wedding; drives the live countdown. |
| `church` | string |  |
| `receptionVenue` | string |  |
| `place` | string |  |
| `tradition` | string |  |
| `createdAt` | DateTimeIST | computed by server |

#### Member

| Field | Type | Notes |
|---|---|---|
| `id` | MemberRef | required |
| `name` | string | required |
| `short` | string | required; Short display name |
| `email` | string | Visible to partners only. |
| `avatar` | string or null | Avatar image from Google, or an uploaded file. |
| `color` | string | Identity colour |
| `role` | Role | required |
| `scope` | MemberScope | required |
| `scopeSummary` | string | required; computed by server; Human summary of the scope, written by the server. |
| `joinedAt` | DateTimeIST | computed by server |

#### Invite

An email invitation. Accepted by signing in with Google as that email.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `email` | string | required |
| `role` | Role | required |
| `scope` | MemberScope |  |
| `status` | pending / accepted / revoked / expired | required; computed by server |
| `invitedBy` | MemberRef | computed by server |
| `createdAt` | DateTimeIST | computed by server |
| `expiresAt` | DateTimeIST | computed by server |

#### FileRef

A stored file. Download through GET /files/{fileId}/content; access follows the owning item.

| Field | Type | Notes |
|---|---|---|
| `fileId` | Id | required |
| `name` | string | required |
| `contentType` | string | required |
| `sizeBytes` | integer |  |
| `purpose` | document / shopping_photo / receipt / weekly_photo / outfit_photo / memory_photo / vendor_contract / trip_document / budget_receipt | computed by server; Set on upload; decides access until the file is attached. |
| `uploadedBy` | MemberRef | computed by server |
| `attachedTo` | object or null | computed by server; The item the file belongs to; downloads are authorised against it. Null until attached. |
| `createdAt` | DateTimeIST | computed by server |

### Functions, calendar, run-sheets and tasks

#### WeddingFunction

A wedding function or church milestone. guestEvent = guests are invited and RSVP to it.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `subtitle` | string |  |
| `date` | Date | required |
| `time` | LocalTime or null | Start time, or null when only a label fits (see timeNote). |
| `timeNote` | string | Free text when there is no clock time |
| `venue` | string |  |
| `notes` | string |  |
| `color` | string |  |
| `dressCode` | string |  |
| `guestEvent` | boolean | required |
| `invited` | integer | computed by server; Headcount invited (sum of guest headcounts). |
| `confirmed` | integer | computed by server; Headcount with RSVP yes. |
| `readiness` | integer | computed by server; Percent of linked tasks done. |
| `status` | done / upcoming | computed by server; Computed from the date. |

#### CalendarEvent

An appointment or milestone on the shared calendar (a function's own entry is generated).

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `date` | Date | required |
| `time` | LocalTime or null |  |
| `timeNote` | string |  |
| `place` | string |  |
| `who` | MemberRef[] | required |
| `functionId` | Id or null |  |

#### RunSheetItem

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `functionId` | Id | required |
| `time` | LocalTime | required |
| `segment` | string | required |
| `note` | string |  |
| `owner` | string | A member id, or free text for someone outside the app (e.g. "Parish priest"). |
| `status` | confirmed / draft / pending | required |
| `position` | integer | required; Order within the run-sheet. |

#### Task

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `description` | string |  |
| `owners` | MemberRef[] | required |
| `functionId` | Id or null |  |
| `due` | Date or null |  |
| `status` | TaskStatus | required |
| `priority` | high / medium / low | required |
| `bucket` | TaskBucket | computed by server |
| `module` | string | Area the task belongs to (Vendors, Guests, Shopping...). |
| `visibility` | Visibility | required |
| `subtasks` | Subtask[] |  |
| `commentCount` | integer | computed by server |
| `comments` | Comment[] | computed by server; Present on GET /tasks/{id}; omitted in lists. |
| `activity` | TaskActivity[] | computed by server; Present on GET /tasks/{id}; omitted in lists. |
| `createdAt` | DateTimeIST | computed by server |
| `updatedAt` | DateTimeIST | computed by server |

#### Comment

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `authorId` | MemberRef | required |
| `body` | string | required |
| `mentions` | MemberRef[] | computed by server; Member ids parsed from @mentions in the body. |
| `createdAt` | DateTimeIST | required; computed by server |

### Budget

#### BudgetCategory

A budget line with its own budget, items and subtotal.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `budget` | Money | required |
| `note` | string | Note on the category's total row |
| `position` | integer |  |
| `items` | BudgetItem[] | required |
| `totals` | BudgetTotals | required |

#### BudgetItem

An expense line ("Amount" column) under a category.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `categoryId` | Id | required |
| `name` | string | required |
| `amount` | Money | required |
| `position` | integer |  |
| `custom` | map of string |  |
| `vendorId` | Id or null | Optional link to a vendor. |
| `payments` | BudgetPayment[] | required |
| `spentTotal` | Money | required; computed by server; Sum of payments. |

#### BudgetPayment

One "Amount spent" entry against an item. custom holds values for user-added columns.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `itemId` | Id | required |
| `spent` | Money | required |
| `paidOn` | Date or null |  |
| `note` | string |  |
| `source` | string | Where the money came from |
| `custom` | map of string | Column key -> cell text, for custom columns only. |
| `receipt` | FileRef or null |  |

#### BudgetColumn

A sheet column. Built-in keys are amount, spent, total, note and source (custom false; can be renamed or hidden, not removed). Custom columns are added, renamed, hidden and removed by the couple; their values live in the custom maps.

| Field | Type | Notes |
|---|---|---|
| `key` | string | required |
| `label` | string | required |
| `visible` | boolean | required |
| `custom` | boolean | required; computed by server |
| `level` | item / payment | Whether a custom column's cells sit on item rows or payment rows. |
| `position` | integer |  |

#### Contribution

Who funds the wedding. A coordinator with contribution scope sees only their side's row.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `source` | couple / bride_family / groom_family | required |
| `amount` | Money | required |
| `note` | string |  |

### Guests and logistics

#### Household

Groups guest rows. RSVPs can be set for the whole household; seating and check-in work per household.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `side` | Side | required |
| `guestIds` | Id[] | required; computed by server |
| `headcount` | integer | required; computed by server |
| `tableId` | Id or null | computed by server |

#### Guest

A guest row. headcount counts the people the row stands for (a couple, a family with kids). Every field is editable.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `householdId` | Id | required |
| `household` | string | required; computed by server; Household name. |
| `headcount` | integer | required |
| `side` | Side | required |
| `relation` | string |  |
| `parish` | string |  |
| `city` | string |  |
| `tags` | string[] | Free tags; VIP, Elder, Kids and Clergy are suggested. |
| `diet` | Diet |  |
| `allergies` | string |  |
| `phone` | string |  |
| `rsvp` | map of RSVP | required; functionId (guest events only) -> RSVP. Missing means pending. |
| `accommodation` | Accommodation | required |
| `pickup` | PickupNeed | required |
| `notes` | string |  |
| `createdAt` | DateTimeIST | computed by server |
| `updatedAt` | DateTimeIST | computed by server |

#### GuestImport

A CSV import waiting for review. Nothing is saved to the guest list until commit.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `status` | review / committed / discarded | required; computed by server |
| `fileName` | string |  |
| `rows` | GuestImportRow[] | required |
| `counts` | object | required; computed by server |
| `createdBy` | MemberRef | computed by server |
| `createdAt` | DateTimeIST | computed by server |

#### Hotel

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `totalRooms` | integer | required |
| `rooms` | string[] | required; Room numbers held for guests. |
| `distance` | string |  |
| `occupancy` | object[] | computed by server; Which guest is in which room (from guest accommodation). |

#### Pickup

Transport for one guest who needs a pickup. Arrival details come from the guest's pickup need.

| Field | Type | Notes |
|---|---|---|
| `guestId` | Id | required |
| `guestName` | string | computed by server |
| `arrival` | PickupNeed | computed by server |
| `car` | string |  |
| `driver` | string |  |
| `driverPhone` | string |  |
| `status` | unassigned / assigned / en route / done | required |

#### SeatingTable

A reception table. The sum of seated households' headcounts never exceeds capacity.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `functionId` | Id |  |
| `name` | string | required |
| `capacity` | integer | required |
| `householdIds` | Id[] | required; computed by server |
| `seated` | integer | required; computed by server |

### Vendors

#### Vendor

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `category` | string | required |
| `name` | string | required |
| `status` | VendorStatus | required |
| `position` | integer | Order within its status column. |
| `quote` | Money or null |  |
| `paid` | Money | required; computed by server; Sum of paid vendor payments. |
| `balance` | MoneyDelta | required; computed by server; quote - paid (0 without a quote). |
| `rating` | integer | Our own rating. |
| `contact` | string |  |
| `phone` | string |  |
| `instagram` | string |  |
| `functions` | Id[] | required |
| `nextStep` | string |  |
| `note` | string |  |
| `inclusions` | string |  |
| `deliverables` | string |  |
| `contract` | FileRef or null |  |

#### VendorPayment

An instalment on a vendor's payment schedule.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `vendorId` | Id | required |
| `instalment` | string | required |
| `amount` | Money | required |
| `due` | Date or null |  |
| `status` | due / paid | required |
| `paidOn` | Date or null |  |
| `budgetItemId` | Id or null | Budget item that records this payment when paid, if linked. |

### Documents and shopping

#### Document

A stored document. visibility shared = the shared vault; private = the owner's private vault (no one else, not even the partner, sees it or its status).

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `folder` | DocumentFolder | required |
| `name` | string | required |
| `file` | FileRef | required |
| `sizeBytes` | integer | computed by server |
| `added` | Date | required; computed by server |
| `owner` | MemberRef | required; computed by server |
| `visibility` | private / shared | required |

#### Registration

Church and civil registration checklist (one per workspace).

| Field | Type | Notes |
|---|---|---|
| `route` | string | required |
| `parish` | string |  |
| `office` | string |  |
| `steps` | object[] | required |
| `documents` | object[] | required |
| `witnesses` | string[] | required |

#### ShoppingItem

Something to buy or rent. hiddenFrom keeps a surprise from one partner: to them the item does not exist (404, left out of lists and totals) until hiddenUntil.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `list` | Outfits / Jewellery / Gifts / Church & ceremony / Return gifts | required |
| `forMember` | string | required; A member id, "both", or free text such as "Guests". |
| `functionId` | Id or null |  |
| `price` | Money | required |
| `stage` | ShoppingStage | required |
| `store` | string |  |
| `photo` | FileRef or null |  |
| `hiddenFrom` | MemberRef or null |  |
| `hiddenUntil` | Date or null |  |
| `receipt` | object or null |  |
| `pickupDate` | Date or null |  |
| `trialDate` | Date or null |  |
| `rental` | object or null |  |

### My space (private to the owner)

#### Challenge

The owner's Forever Challenge. Only the owner can read it.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `owner` | MemberRef | required; computed by server |
| `name` | string | required |
| `length` | integer | required |
| `startDate` | Date | required |
| `endDate` | Date | required; computed by server |
| `mode` | ChallengeMode | required |
| `rules` | ChallengeRule[] | required |
| `waterTargetMl` | 2500 | required; computed by server; Mandatory 2.5 L. |
| `day` | integer | required; computed by server; Today's day number. |
| `streak` | integer | required; computed by server |
| `best` | integer | required; computed by server |
| `restarts` | integer | required; computed by server |
| `graceLeft` | integer | required; computed by server |
| `log` | ChallengeDayLog[] | computed by server; One entry per challenge day, from startDate to endDate. |
| `weeklyPhotos` | WeeklyPhoto[] | computed by server |
| `weightKg` | object[] |  |

#### ChallengeRule

walk (30 min walk), sleep (sleep by 11 PM) and water (2.5 L) are mandatory for everyone: they can't be edited or removed (409). All other rules belong to the owner.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `label` | string | required |
| `detail` | string |  |
| `kind` | check / water | required |
| `mandatory` | boolean | required; computed by server |
| `position` | integer |  |

#### ChallengeDayLog

One day's log. Any past day can be opened and corrected.

| Field | Type | Notes |
|---|---|---|
| `date` | Date | required |
| `done` | map of boolean | required; ruleId -> done (check rules only). |
| `waterMl` | integer | required |
| `note` | string |  |
| `status` | ChallengeDayStatus | required |

#### GroomingRoutine

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `when` | string | required |
| `owner` | MemberRef | required; computed by server |
| `done` | boolean |  |

#### GroomingAppointment

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `date` | Date | required |
| `time` | LocalTime or null |  |
| `place` | string |  |
| `owner` | MemberRef | required; computed by server |

#### OutfitPlan

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `functionId` | Id | required |
| `owner` | MemberRef | required; computed by server |
| `outfit` | string | required |
| `accessories` | string |  |
| `fitting` | Date or null |  |
| `status` | idea / ordered / trial / alteration / ready | required |
| `photo` | FileRef or null |  |

#### Habit

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `owner` | MemberRef | required; computed by server |
| `title` | string | required |
| `cadence` | daily / weekly / monthly | required |
| `startDate` | Date | required |
| `period` | Period |  |
| `streak` | integer | required; computed by server |
| `history` | object[] | required; computed by server; One entry per daily, weekly or monthly slot, dated by its start. |

#### Goal

owner is a member id (My space, private) or "both" (a shared couple goal in Our space, visibility shared).

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `owner` | string | required; Member id or "both". |
| `title` | string | required |
| `current` | number | required |
| `target` | number | required |
| `unit` | string | required |
| `visibility` | Visibility | required |
| `startDate` | Date | required |
| `targetDate` | Date | required |
| `period` | Period |  |
| `periodLabel` | string |  |
| `milestones` | object[] |  |

#### JournalEntry

Private to the owner, always. Never sent to the partner or to the AI assistant.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `owner` | MemberRef | required; computed by server |
| `date` | Date | required |
| `text` | string | required |
| `updatedAt` | DateTimeIST | computed by server |

### Our Journey and honeymoon

#### Memory

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `date` | Date | required; Sorting date; the first of the month or year when only that is known. |
| `datePrecision` | day / month / year | required; How much of date to show. |
| `place` | string |  |
| `title` | string | required |
| `story` | string |  |
| `photo` | FileRef or null |  |

#### Trip

The honeymoon (one per workspace).

| Field | Type | Notes |
|---|---|---|
| `destination` | string | required |
| `decided` | boolean | required; computed by server; Set by POST /trip/decision. |
| `decidedResearchId` | Id or null | computed by server |
| `from` | Date or null |  |
| `to` | Date or null |  |
| `budget` | Money | required |
| `booked` | Money | required; computed by server; Sum of prices of research items with status booked. |
| `days` | TripDay[] | required; computed by server |
| `research` | ResearchItem[] | required; computed by server |
| `packing` | PackingItem[] | required; computed by server |
| `documents` | TripDocument[] | required; computed by server |

#### ResearchItem

A destination, stay, activity or flight under consideration. Both partners' votes are visible.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `title` | string | required |
| `kind` | destination / stay / activity / flight / other | required |
| `link` | string |  |
| `notes` | string |  |
| `price` | Money or null |  |
| `status` | idea / shortlisted / booked / dropped | required |
| `votes` | map of Vote | required; computed by server; memberId -> vote. Set with PUT /trip/research/{id}/vote. |

#### TripDay

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `date` | Date | required |
| `title` | string | required |
| `items` | string[] | required |

#### PackingItem

A shared item, or a personal one (owner set). Both partners see both lists.

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `item` | string | required |
| `packed` | boolean | required |
| `list` | shared / personal | required |
| `owner` | MemberRef or null | Set for personal items. |

#### TripDocument

| Field | Type | Notes |
|---|---|---|
| `id` | Id | required |
| `name` | string | required |
| `done` | boolean | required |
| `file` | FileRef or null |  |

## Differences from shared/mock

`shared/mock` is the design-time stand-in for this API and keeps its shapes close to it. Where it differs, the contract wins; the apps keep working on the mock until they switch to the generated client. `scripts/check_contract.py` checks every top-level field of every mock interface against its schema, and fails on any difference not listed here.

**Fixed in the mock with this contract**

- `Member.role` values are now `partner`, `coordinator` and `helper` (were `owner`, `family_coordinator`, `helper`). The apps' role labels were updated to match.

**Fields the contract shapes differently** (checked by name)

| Mock field | Contract |
|---|---|
| `Member.initials` | Not stored; the UI derives initials from `name`. |
| `Member.scope` | `scope` is an object `{sides, functionIds, contribution}`; the mock's display string is `scopeSummary`. |
| `Workspace.today` | Mock-only fixed "now"; the API uses the real clock. |
| `Workspace.tagline` | UI copy, not data. |
| `Workspace.weddingTime` | Derived from `weddingDateTime`. |
| `WeddingFunction.swatches` | Presentation; the contract keeps `color` only. |
| `WeddingFunction.status` | Kept, but computed from the date (read-only). |
| `Task.comments` | `Comment {id, authorId, body, mentions, createdAt}` instead of `{by, text, ago}`. |
| `Task.activity` | `TaskActivity {actorId, change, from, to, at}` instead of display strings. |
| `Challenge.modeHelp` | UI copy. |
| `Challenge.partnerSummary` | Served by `GET /partner/status` (`PartnerStatus`), never on the owner's challenge. |
| `Challenge.weeklyPhotos` | Items carry `file` (`FileRef`) instead of `url`. |
| `ShoppingItem.tint` | Presentation fallback colour. |
| `Memory.tint` | Presentation fallback colour. |
| `Trip.packing` | `PackingItem[]` with `list` (`shared` or `personal`) and `owner`, instead of `mine` / `partner` / `shared` groups. |
| `Doc.size` | `sizeBytes` (integer); the UI formats it. |

**Type and format differences** (same field name)

- **Times of day.** The mock writes display strings (`10:30 AM`, `Sunday Mass`) in `WeddingFunction.time`, `CalendarEvent.time`, `RunSheetItem.time`, `Appointment.time` and guest pickup `time`. The contract uses 24-hour `HH:MM`, with `timeNote` for text.
- **Ids on nested items.** `RunSheetItem` gains `id`, `functionId` and `position`; subtasks gain `id`; the mock's `runSheets` map is keyed by function id instead.
- **Files.** `ShoppingItem.photo`, `ShoppingItem.receipt.url`, `Memory.photo` and weekly photos are data-URL or URL strings in the mock; the contract returns a `FileRef`.
- **`Memory.date`** is free text in the mock (`Mar 2022`); the contract stores an ISO date plus `datePrecision` (`day`, `month`, `year`).
- **`Goal.period`** is a label string in the mock; the contract has `period` as `{kind: date | week | month, …}` and the label as `periodLabel`.
- **`Contribution.source`** uses display strings in the mock (`Bride's family`); the contract uses `couple`, `bride_family`, `groom_family` and adds `id`.
- **`Guest.household`** is the household name in both, but the contract adds `householdId` and a `Household` entity.
- **`Transport`** becomes `Pickup`; its arrival details come from the guest's `pickup` need.
- **`Vendor.status`** keeps `quote` for "quote received". `paid` becomes read-only, computed from `VendorPayment`s, and `balance` is added.
- **`MemberId`** is a fixture union (`'thomas' | 'helena' | …`) in the mock; the contract uses plain string ids.

**Mock interfaces outside this contract** (not in spec #1): `Board` and `InspoImage` (Inspiration), `Decision`, `Notification`, `Activity`, `Insight`, `AISuggestion`, `HomeSpace`. The mock's `readiness`, `insights`, `presence`, `onThisDay` and `guestSummary` constants are dashboard data; `guestSummary` maps to `GuestSummary`, the rest wait for a later ticket.

**New in the contract, not yet in the mock:** `Invite`, `Household`, `GuestImport`, `SeatingTable`, `VendorPayment`, `PackingItem`, `TripDocument`, `FileRef`, `PartnerStatus`, `Registration.documents[].documentId`, `ShoppingItem.hiddenUntil`, `Habit.period`.
