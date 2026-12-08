# Shared API (draft)

Every UI variant (`design/variant-*`) talks to the same API. A variant may lay things out differently, but it reads and writes only what is defined here. If a variant needs new data, add it here first, so all variants can use it.

Draft derived from the mockups; names and shapes will change once a stack is chosen.

## Principles

- **One workspace per couple.** Every resource belongs to a `workspace`.
- **Visibility is data, not UI.** Every item carries `visibility`: `private` (owner only), `summary` (partner sees status, e.g. `4/5`), `shared`. The API enforces it; a variant can never show more than the API returns.
- **Roles are enforced server-side.** A family coordinator querying guests gets only their side; a helper gets only assigned tasks.
- **Money is integer rupees** (`amount_inr`); formatting (`₹9,95,000`) is the UI's job.
- **Dates are ISO** (`2027-02-14`); "68 days to forever" is computed in the UI.

## Resources

| Resource | Key fields | Used by |
|---|---|---|
| `workspace` | `id, couple[], wedding_date, city` | everything |
| `member` | `id, name, role (owner, family_coordinator, helper), scope{side?, event_ids?, modules[]}` | Members, permission checks |
| `event` (function or appointment) | `id, title, date, time, place, kind (function, appointment), who, dress_code?, readiness_pct?` | Home calendar, Events |
| `run_sheet_item` | `event_id, time, segment, owner_id, status` | Event detail |
| `task` | `id, title, owner_ids[], event_id?, due, status (todo, doing, done), priority, group, subtasks[], visibility` | Tasks, Home |
| `comment` | `id, parent (task, decision…), author_id, body, mentions[]` | Tasks, Decisions |
| `budget_category` | `id, name, budget_inr, note?` | Budget |
| `budget_item` | `id, category_id, name, amount_inr` | Budget |
| `payment` | `id, item_id, spent_inr, note, source, custom{}` | Budget |
| `budget_column` | `id, key, label, visible, custom (bool)` | Budget (user-editable columns) |
| `guest` / `household` | `id, name, side, relation, city, tags[], diet, out_of_town, rsvp{event_id: yes, no, maybe, pending}` | Guests, Logistics, Check-in |
| `room` / `transport` | `room: hotel, number, household_id?` · `transport: guest_id, mode, number, time, station, car, driver, status` | Logistics |
| `vendor` | `id, category, name, status (researching … booked, rejected), quote_inr, paid_inr, next_step, contacts, instagram` | Vendors |
| `challenge` | `id, owner_id, day, length, mode, rules[], check_ins{date: {rule_id: bool, water_ml}}, streak` | Forever Challenge (private; partner gets `summary`) |
| `memory` | `id, date, title, story, photos[]` | Our Journey |
| `activity` | `actor_id, verb, object, at` | Home feed, Members log |

## Endpoints (sketch)

```
GET    /workspace/:id/home          # dashboard bundle: countdown, readiness, week events, my tasks, budget + guest summaries, activity
GET    /events?from=&to=            # calendar and Up next
PATCH  /events/:id                  # edit from the event sheet
GET    /tasks?list=today|late|mine|partner|week&view=list|board
PATCH  /tasks/:id                   # check off, move between columns
GET    /budget                      # categories → items → payments, plus columns and totals
POST   /budget/columns              # add a custom column
PATCH  /budget/columns/:id          # show or hide, rename
POST   /budget/items/:id/payments
GET    /guests?side=&event=         # filtered by role automatically
PATCH  /guests/:id/rsvp
POST   /checkin/:guest_id           # arrived toggle; returns live headcount per function
GET    /challenge/me                # full detail (owner only)
GET    /challenge/partner           # summary only: { done, total, streak }
POST   /challenge/me/checkins
```

Totals (allotted, spent, left; readiness; headcounts) are computed by the API, so every variant shows the same numbers.

## Additions from Variant C

Variant C uses data the first draft didn't cover. These belong to the shared API so every variant can use them:

| Resource or field | Shape | Why |
|---|---|---|
| `visibility.hidden_from` | `member_id[]`, optional `until` date | Items hidden from the partner (shopping, an inspiration board) until a reveal date |
| `contribution` | `source (couple, bride_family, groom_family), amount_inr`; each family coordinator sees only their side | Budget contributions |
| `insight` | `scope (event, budget, guests), severity, text, links[]` | "Needs attention" and over-plan callouts, computed server-side |
| `presence` | `member_id, module, at` | "Meera is in Budget" |
| `notification` | `id, actor_id, text, at, read` | Notifications popover |
| `search` | `GET /search?q=` returning modules, guests, tasks, vendors, events | ⌘K palette |
| `reaction` | `target (image), member_id, value (heart, maybe, no)`; images with majority hearts are pinned to their event | Inspiration |
| `board` / `image` | `board: title, event_id?, visibility` · `image: url, source_link, board_id` | Inspiration |
| `shopping_item` | `title, for_member_id, event_id, price_inr, status (idea, shortlisted, ordered, bought, altered), photo, visibility` | Shopping |
| `decision` | `question, options[], chosen, decided_by, date, reason, linked{}` | Decisions |
| `trip` | `destination, dates, budget_inr, booked_inr, itinerary[], packing{member_id: items[]}, documents[]` | Honeymoon |
| `habit` / `goal` / `journal_entry` | private to the owner; couple goals are `shared` | Goals & habits, Journal |
| `registration` | `route (special, hindu, other), steps[{name, date, status}], documents[{name, uploaded}], witnesses[]` | Documents |
| `import_job` | `POST /guests/import` returning `{new, duplicates[{incoming, existing}], missing_phone}`, then `POST /guests/import/:id/commit` | CSV import with duplicate review |
| `activity` on tasks | `{actor_id, change, from, to, at}` | Task history |
| AI scope | the assistant reads Our space only; `private` items and journal entries are never sent to it | Matches the copy in every variant |

## Changes from feedback round 2

- `workspace`: `weddingDateTime` (live countdown), `church`, `receptionVenue`, `place`, `verse`, `tradition`.
- `function`: `subtitle`, `guestEvent` (only guest events carry RSVPs: Madhuram Vaikkal, Holy Matrimony, Reception).
- `guest`: `accommodation {needed, hotelId?, room?, nights?}`, `pickup {needed, mode, number?, date?, time?, at?}`, `parish?`, `allergies?`, `notes?`; all fields writable (`PATCH /guests/:id`, `POST /guests`, `DELETE /guests/:id`).
- `challenge`: rules carry `mandatory` (walk, sleep, water are fixed); `mode` Flexible / Steady / Hard; `log[]` one entry per day (`GET /challenge/me/days/:date`); `weeklyPhotos[]` (`POST /challenge/me/photos`).
- `habit`: `cadence`, `startDate`, dated `history[]`. `goal`: `startDate`, `targetDate`, `period`, dated `milestones[]`.
- `shopping_item`: `stage` (idea, ordered, trial, alteration, ready), `photo`, `receipt`, `pickupDate`, `trialDate`, `rental {pickup, return, deposit}`.
- `memory`: `photo`. `trip`: `decided`, `research[]` with votes and status, `days[]` with ids.
- Every list resource supports create, update and delete.
