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
- **My space is private.** The other partner sees status only, through `GET /partner/status`, whose schema has no private fields at all.
- **Money is integer rupees**; formatting (`₹9,95,000`, `₹9.95L`) is the UI's job.
- **Dates are ISO** (`2027-01-30`); instants carry the Asia/Kolkata offset. "53 days to forever" is computed in the UI from `workspace.weddingDateTime`.
- **Totals are computed by the server** (budget, vendor balances, headcounts, readiness, streaks), so every variant shows the same numbers.
- **camelCase on the wire**, matching `shared/mock/types.ts`; snake_case in the database.

## Modules

| Module | Routes (under `/api/v1`) |
|---|---|
| Auth | `/auth/google/start`, `/auth/google/callback`, `/auth/signout`, `/me` |
| Workspace, members, invites | `/workspace`, `/members`, `/invites` |
| Home | `/home`, `/activity` |
| Functions, calendar, run-sheets | `/functions`, `/functions/{id}/run-sheet`, `/run-sheet-items/{id}`, `/calendar`, `/events` |
| Tasks | `/tasks` (filters `list=today\|overdue\|mine\|partner\|week`), subtasks, comments |
| Budget | `/budget`, categories, items, payments, columns, contributions |
| Guests | `/households`, `/guests`, `/guests/{id}/rsvp/{functionId}`, `/guests/summary`, `/guests/import` |
| Logistics | `/hotels`, `/pickups`, `/tables`, `/households/{id}/seat`, `/checkin/{functionId}` |
| Vendors | `/vendors`, `/vendors/summary`, `/vendors/{id}/payments`, `/vendor-payments/{id}` |
| Files | `/files` (upload), `/files/{id}` (download, authorised by the owning item) |
| Documents | `/documents`, `/registration` |
| Shopping | `/shopping` |
| My space | `/me/challenge` (rules, days, weekly photos), `/me/grooming`, `/me/goals`, `/me/habits`, `/me/journal`, `/partner/status` |
| Journey | `/memories` |
| Honeymoon | `/trip`, `/trip/research` (+ votes), `/trip/days`, `/trip/packing`, `/trip/documents` |

The Google OAuth redirect URI is `{origin}/api/v1/auth/google/callback`; the credentials setup (#2) must register exactly that path.

## Differences from `shared/mock`

The apps still run on `shared/mock`. These are the places the contract differs from it. Each is resolved when an app's data layer switches to the API (#8 for Variant A, #17 and #18 for B and C), not by editing the mock now, so the wireframes keep working.

| Mock | Contract | Why |
|---|---|---|
| `Member.role`: `owner \| family_coordinator \| helper` | `partner \| coordinator \| helper` | The spec's names. The apps' role labels (`Owner`, `Family coordinator`) change with them. |
| `MemberId` is a fixed union (`'thomas' \| 'helena' \| …`) | Opaque string ids | Real members come from sign-in. |
| `Member.scope` is a sentence | `scope { sides[], functionIds[], note }` | The server enforces scope, so it has to be structured. `note` keeps the sentence. |
| `Workspace.couple`, `weddingDate`, `weddingTime`, `today` | `partnerIds`, `weddingDateTime` only | Date and time derive from `weddingDateTime`; `today` is the real clock. |
| `Guest.household` is a name; seating groups by that name (Variant C) | `Household` entity; `Guest.householdId`; `household` kept as a read-only display name | Seating and check-in work on households (spec stories 37, 42, 43). |
| No seating type; Variant C keeps `tables` and `TABLE_CAP` in `src/data/extra` | `SeatingTable { number, label, capacity }`, capacity per table, 409 when full | Capacity is enforced by the server. |
| `Transport { guestId, car, driver, status }` separate from `Guest.pickup` | `PickupAssignment` (`/pickups/{guestId}`) joins the guest's pickup with car, driver and status | One record per pickup. |
| `Vendor.paid`, `Vendor.functions` | `paid` computed from `payments[]`; `functionIds` | Payments and balances per vendor (story 46). |
| `UpcomingPayment` list | Unpaid `VendorPayment`s, on Home as `upcomingPayments` | Same data, one source. |
| `Contribution.source`: `'Couple' \| "Bride's family" \| "Groom's family"` | `couple \| bride_family \| groom_family` | Stable keys; labels are UI copy. |
| `Task.comments[].ago`, `Task.activity: string[]` | `Comment.at` instant; `ActivityEntry` objects | "2h ago" is computed in the UI. |
| `Task.subtasks[]` without ids | `Subtask` with `id` | Subtasks are edited one at a time. |
| `Challenge.modeHelp` | Not in the API | UI copy. |
| `Challenge.partnerSummary` | `GET /partner/status` → `PartnerStatus` | Partner data never rides inside your own challenge. |
| `Challenge.weightKg[]` | `DayLog.weightKg` | Logged per day. |
| `Goal.owner: MemberId \| 'both'`, `Goal.visibility` | `Goal.shared: boolean`; owner `both` for shared goals; `period: date \| week \| month` | My space items are private by rule; only couple goals are shared. |
| `Doc.size: string`, no file | `Document.file: FileRef` (`size` in bytes) | Real uploads. |
| `ShoppingItem.photo`, `receipt.url` (URLs or data URLs) | `photo`, `receipt.file` as `FileRef`; written via `photoFileId`, `receiptFileId` | Upload first, then attach (story 18). |
| `ShoppingItem.hiddenFrom: MemberId` | `hiddenFrom` + `hiddenUntil` | Surprise until a reveal date. |
| `Trip.packing { mine, partner, shared }` with full partner items | `packing { shared, mine, partner: { packed, total } }` | The other partner's personal list is status only. |
| `Visibility: private \| summary \| shared` | `shared \| private` on items; status-only is a separate schema, not a value | Status-only must not be a flag a client could ignore. |
| `RunSheetItem.owner: MemberId \| string` | `ownerMemberId` or `ownerLabel` | Separates members from free text. |

### Not in the contract yet

In the mock or the old draft, but out of scope for #1 or not named in it. They stay in the mock for design work:

- `presence`, `notifications`: real-time collaboration and notifications are out of scope.
- `insights`, `ai`: the AI assistant backend is out of scope. When it comes, it reads Our space only.
- `boards` (Inspiration), `decisions`, `search` (⌘K), `homeSpace` (Life after the wedding), grooming `outfits`, `readiness.change`, `onThisDay`, `palette`.
