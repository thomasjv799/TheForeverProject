# Shared API

Every UI variant (`design/variant-*`, `apps/variant-*`) talks to the same API. A variant may lay things out differently, but it reads and writes only what the API defines. If a variant needs new data, add it to the contract first, so all variants can use it.

## The contract

The contract lives in [`docs/api/`](api/):

| File | What it holds |
|---|---|
| [`api/openapi.yaml`](api/openapi.yaml) | OpenAPI 3.1 spec: every route, request and response. Split by module into `api/paths/` and `api/schemas/`. |
| [`api/data-model.md`](api/data-model.md) | Conventions, every entity with its fields, relationships, and where `shared/mock` still differs. |
| [`api/access.md`](api/access.md) | Who may see and change what: partner, coordinator and helper, per area, including the My space rule. |

To change the contract, edit those files and run:

```sh
scripts/validate-contract.sh
```

It lints the spec with Redocly and checks that every module has routes, every route names a row in the access table, money is integer rupees, instants carry `+05:30`, the partner status response leaks nothing private, the data model lists every entity and field, and `shared/mock/types.ts` matches the schemas (or the difference is noted in `data-model.md`).

## Principles

- **One workspace per couple.** The workspace comes from the session; paths never carry its id.
- **Privacy is enforced by the server.** My space is private to its owner; the other partner gets status only (`GET /partner/status`). Coordinators see only their sides and functions; helpers see only their assigned tasks. Anything you may not see returns 404. See [`api/access.md`](api/access.md).
- **Money is integer rupees** (`Money`). Formatting (`₹9,95,000`) is the UI's job.
- **Dates are ISO** (`2027-01-30`), times of day 24h `HH:MM`, instants ISO with `+05:30`. "68 days to forever" is computed in the UI.
- **Totals are computed by the server** (budget, vendor balances, headcounts, readiness, streaks), so every variant shows the same numbers.
- **camelCase field names**, as in `shared/mock`. The snake_case names in the first draft of this file (`amount_inr`, `owner_ids`) are superseded.

## Modules and routes

All routes are under `/api/v1`.

| Module | Routes |
|---|---|
| Auth and session | `GET /auth/google/start`, `GET /auth/google/callback`, `POST /auth/signout`, `GET /session` |
| Workspace, members, invites | `/workspace`, `/members`, `/members/{id}`, `/invites`, `/invites/{id}`, `/invites/preview/{token}` |
| Functions, calendar, run-sheets | `/functions`, `/calendar`, `/calendar/events`, `/functions/{functionId}/run-sheet`, `/run-sheet-items/{id}` |
| Tasks | `/tasks?filter=today\|overdue\|mine\|partner\|week&groupBy=bucket\|function`, `/tasks/{id}`, subtasks, comments |
| Budget | `/budget` (whole sheet with totals), categories, items, payments, `/budget/columns`, `/budget/contributions` |
| Guests | `/guests`, `/guests/summary`, `/guests/{id}/rsvp/{functionId}`, `/households`, `/households/{id}/rsvp/{functionId}` |
| CSV import | `POST /guest-imports` (review duplicates and missing phones), `PATCH /guest-imports/{id}/rows/{index}`, `POST /guest-imports/{id}/commit` |
| Logistics | `/hotels`, `/pickups`, `/tables` (capacity enforced), `/tables/{id}/households/{householdId}`, `/check-in/{functionId}` |
| Vendors | `/vendors`, `/vendors/summary`, `/vendors/{id}/payments`, `/vendor-payments/{id}`, `/vendor-payments/upcoming` |
| Documents and shopping | `/documents?vault=shared\|private`, `/registration`, `/shopping` |
| My space | `/me/challenge` (rules, days, photos), `/me/grooming`, `/me/habits`, `/me/goals`, `/me/journal` |
| Partner status | `GET /partner/status` |
| Couple goals, journey | `/goals`, `/memories` |
| Honeymoon | `/trip`, `/trip/decision`, `/trip/research` (+ `/vote`), `/trip/days`, `/trip/packing`, `/trip/documents` |
| Files | `POST /files`, `GET /files/{id}`, `GET /files/{id}/content` |

## Not yet in the contract

These came from Variant C and the mockups. They are outside spec #1 and wait for a later ticket; the mock keeps them for design work.

| Resource | Shape in the mock | Used for |
|---|---|---|
| Home dashboard bundle | `readiness`, `insights`, `activity`, `onThisDay` | Home, "needs attention" |
| `board` / `image` / `reaction` | `Board`, `InspoImage` | Inspiration (with `hiddenFrom` / `hiddenUntil`) |
| `decision` | `Decision` | Decisions log |
| `notification`, `presence` | `Notification`, `presence` | Notifications popover, "Helena is in Budget" |
| `search` | `GET /search?q=` | ⌘K palette |
| AI assistant | `AISuggestion` | Reads Our space only; private items and journal entries are never sent to it |
| Life after the wedding | `HomeSpace` | Concept screen |
