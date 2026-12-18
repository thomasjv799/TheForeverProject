# Variant C · Studio

A clickable, front-end-only wireframe of The Forever Project for power users: keyboard-first, information-dense, collaborative, and the only variant with a 3D hero. Data is mock by default (`shared/mock`, plus `src/data/extra.ts`), with user edits in client state persisted to `localStorage` (key `forever-studio-v2`; reset from Settings); or, with `VITE_DATA_SOURCE=api`, the Forever API (see Mock or API).

Stack: Vite, React 18, TypeScript (strict), react-router-dom, three + @react-three/fiber + drei, motion, cmdk, sonner, @dnd-kit, zustand, lucide-react, self-hosted Cormorant Garamond + Geist Sans (no CDNs).

## Run

```bash
cd apps/variant-c-studio
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit + vite build (3D is code-split)
npm run preview      # http://localhost:4173
python3 tests/smoke.py   # Playwright smoke test, 89 checks, 0 console errors (own preview server on 4173; set SMOKE_PORT to change)
```

## Mock or API

Data comes from `@mock` unless `VITE_DATA_SOURCE=api`. In API mode tasks, the calendar (functions, run-sheets, the wedding's details, and the events you add, edit and delete on the Calendar), the budget, guests and RSVPs, logistics (hotels, pickups, reception seating, the check-in desk), vendors (with their instalments, which feed Upcoming payments), documents (uploaded files), shopping (with photos and receipts), My space (the Forever Challenge, grooming, goals, habits, the journal; the partner appears only as counts), Our Journey and the honeymoon (research and votes, days, packing, travel documents) read and write the API, through the shared adapters in `shared/data` (`@data`) and the generated client in `shared/api` (`@api`; `npm install` here runs its `npm ci` too).

The screens keep changing the store as in mock mode, and `shared/data/sync.ts` (shared with Variant B) sends each change to the API in order and then reloads that module from the server. The calendar's events are a store list like the others (the Calendar's New event button, or click an entry on the selected day to edit or delete it; functions open their own page instead). The wedding data the screens only read (workspace, functions, run sheets, contributions, hotels, pickups, guest figures, the challenge's figures, reception tables) comes from `src/data/live.ts`, which holds the mock's values offline and the API's once loaded; screens read it while rendering, never at module scope. What the API doesn't model yet stays on mock data (inspiration boards, decisions, notifications, the AI assistant, home space, outfits, the marriage registration checklist, Quick add notes, and on the dashboard the readiness score, activity feed and presence; insights are hidden, since they describe the mock's numbers). API data is never saved in localStorage. In API mode reception seating uses the API's tables and their capacities, hotel rooms show who is in them but no capacity (the API doesn't record one), the check-in desk lists households (the API checks in per household), a new document needs its file (it is uploaded), and "today" is the real date in India.

API mode calls `/api/v1` on this origin, and Vite proxies it (dev and preview) to the API, signed in with your session cookie, as in Variants A and B:

1. Sign in to the API in a browser (dev: `https://forever-api-dev.thomasjvarghese49.workers.dev/api/v1/auth/google/start`).
2. Copy the `forever_session` cookie's value from the browser's dev tools.
3. Put both in `.env.local` here (git-ignored); neither is `VITE_`-prefixed, so they never reach the browser:

```
FOREVER_API_URL=https://forever-api-dev.thomasjvarghese49.workers.dev
FOREVER_SESSION=<the cookie's value>
```

```bash
VITE_DATA_SOURCE=api npm run dev                 # the app on the API
SMOKE_DATA_SOURCE=api python3 tests/smoke.py     # builds in API mode, runs the API checks, rebuilds in mock mode
```

The API-mode smoke test doesn't use `.env.local`: it starts the API on this machine (`backend/scripts/local_api.py`, through `shared/testing/local_api.py`) over a local Postgres (`docker start forever-test-pg`), signed in as Thomas (with Helena as the other partner, and the wedding and reception as functions), and stops it afterwards. A smoke run is thousands of requests, and against the dev Worker they spend the account's daily Hyperdrive queries (100,000, shared with prod). To check a deploy, `SMOKE_API=remote` runs it against `FOREVER_API_URL` as before; use it sparingly.

The API checks make their own rows (a task, a calendar event, a budget category and item, a guest, a reception table, a vendor, a shopping item, a document, a rule, a habit, a memory, research and packing) and delete them again.

## Routes

`/onboarding` · `/` Dashboard (Editorial / Command / Couple) · `/events` · `/events/:id` (run-sheet, guests, tasks, vendors, budget, shopping, inspiration) · `/events/calendar` · `/tasks` (List, Board, By event, Calendar; `?open=<id>` opens a task) · `/budget` · `/guests` · `/logistics` (seating plan, hotel rooms, transport, check-in) · `/vendors` · `/vendors/:id` · `/documents` · `/shopping` · `/inspiration` · `/decisions` · `/journey` · `/honeymoon` · My space: `/challenge` · `/grooming` · `/goals` · `/journal` · plus `/ai` · `/settings` · `/home-space` (life after the wedding).

## Keyboard shortcuts (press `?` in the app)

| Keys | Action | Keys | Action |
|---|---|---|---|
| `⌘K` / `Ctrl K` | Command palette | `g h` | Home |
| `/` | Focus the page search | `g e` / `g t` / `g b` | Events / Tasks / Budget |
| `[` | Collapse sidebar | `g g` / `g l` / `g v` | Guests / Logistics / Vendors |
| `?` | Shortcut cheat-sheet | `g d` / `g s` / `g i` | Documents / Shopping / Inspiration |
| `Esc` | Close overlay | `g n` / `g j` / `g o` | Decisions / Journey / Honeymoon |
| `n t` | New task | `g c` / `g r` / `g p` / `g y` | Challenge / Grooming / Goals / Journal |
| `n e` | New expense | `g a` / `g m` / `g f` | Ask Forever / Settings / Life after |
| `n g` / `n n` / `n m` | New guest / note / memory | `n d` / `n v` / `n s` / `n r` | New decision / vendor / shopping item / research idea |

## What is unique to Studio

- **Command palette** (cmdk): jump to any module, fuzzy-search guests, tasks, vendors and events, run actions (add expense/guest/task/note/memory, ask Forever, toggle theme, shortcuts, replay onboarding).
- **Collaboration feel**: presence in the header ("Helena is in Budget" with a live dot), notifications popover, activity feeds, sonner toasts on every action with Undo where sensible.
- **Three dashboards** on the same data, persisted: Editorial (3D hero), Command (all modules' key numbers, insights, agenda), Couple (Thomas and Helena side by side, partner shows status only). All three show the live ticking countdown (days, hours, minutes, seconds) to the Holy Matrimony, 30 Jan 2027 11:00 AM at St. Francis Assisi Church, Poonthoppu, then "Married · N days ago".
- **Insights** instead of raw numbers on Dashboard, Events (Needs attention) and Budget (including live over-allotment warnings).
- **3D (lazy-loaded)**: hero with two interlocking gold rings that tilt toward the pointer plus white petals and candle motes. Static SVG fallback when WebGL is missing or reduced motion is on. Seating is a flat 2D plan of Assisi Auditorium (the orbiting 3D hall was removed in feedback round 3).
- **Drag and drop (dnd-kit)**: task, vendor and shopping kanban (mouse and keyboard: Space lifts, arrows move, Space drops), transport board, seating (drag a household onto a table, or tap household then table), hotel room assignment, checklist reordering.
- **Budget = the Sheets template**: categories with own budget, items, multiple payments (amount spent, notes, source), live totals, every cell editable inline, Columns menu to hide/show and add custom columns, contributions where each family side sees only its own share, upcoming payments with Mark paid.
- **Guests**: dense table with RSVP pills per function (click to cycle), bulk actions, detail drawer, CSV import with duplicate review ("58 new · 4 possible duplicates · 2 missing phone"), coordinator preview with an Exit preview banner (Bride's side only).
- **Privacy made visible**: status-only rings for the partner, "Hidden from Helena", locked "Gown reveal" board, journal "Only you · never shared with the AI", AI panel "Sees Our space only · never your private notes".
- Mobile (up to 640px): compact header with space pill, bottom tab bar, FAB quick-add sheet, More sheet with every module.

## Extra data (`src/data/extra.ts`)

12 extra guests (and generated imports), 30 seating households and 12 table positions, room capacities, run-sheets for the other functions, vendor payment schedules, onboarding options, shortcut cheat-sheet content, extra AI prompts, CSV duplicate sample, challenge presets.

## Notes

- Viewer is Thomas. Family coordinator is Amma, helper is Jerin. Coordinator preview and the Budget "view as" menu simulate other roles.
- Uploads, camera, and copy-to-WhatsApp are mocked.

## Round 2 (Kerala Christian wedding, Thomas & Helena)

- **Theme**: white, ivory, kasavu gold `#B08D57`, sage; no scripture verse; functions are engagement, course, banns, madhuram, wedding, reception (RSVPs only for madhuram, wedding, reception; run-sheets for wedding and reception).
- **Everything editable**: add, edit and delete on every list page, palette create actions, and delete toasts with Undo.
- **Forever Challenge**: Flexible / Steady / Hard with help text, three locked rules (walk, sleep, water 2.5 L stepper), editable custom rules, private weekly progress photo upload, clickable heatmap with a per-day log panel, partner status only.
- **Goals and habits**: cadence, dated history, period, start to target dates, days left, dated milestones.
- **Budget sheet**: fixed-layout grid with column letters, row numbers, sticky header and first column, category group and subtotal rows, grand total, cell selection with arrow/Tab/Enter/F2/Esc navigation, formula bar, copy and paste, show/hide and custom columns, add item/payment/category.
- **Guests**: dense inline table plus detail drawer with every field, accommodation and pickup, summary columns; logistics, seating and check-in read the same data.
- **Vendors and Shopping**: dnd kanbans with keyboard drag; shopping stages Ideas, Ordered, Trial, Alteration, then a Bought area; photo, receipt, store, price, dates, rental pickup/return/deposit with return flags; items hidden from Thomas show as locked.
- **Journey**: memories with photos (uploads downscaled to about 1200px).
- **Honeymoon**: research board with votes and "Decide destination", editable day plan, packing and documents.

## Tests

`tests/smoke.py`: 89 checks in mock mode and 12 in API mode (`SMOKE_DATA_SOURCE=api`), 0 console/page errors. Visits every route at 1440x900 and 390x844, asserts no leftover old names or Hindu-ceremony terms, and covers each round-2 interaction. Screenshots are regenerated in `tests/screenshots/`.

- **Our Journey** uses Variant A's layout: a centred "N days together" heading and an alternating text/photo timeline with a centre line, which collapses to one column on phones.
