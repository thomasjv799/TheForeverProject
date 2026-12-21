# Variant C · Studio

A clickable, front-end-only wireframe of The Forever Project for power users: keyboard-first, information-dense, collaborative, and the only variant with a 3D hero. Frozen on mock data (see "Frozen on mock data"); Variant A is the production UI. Data is the pinned mock (`src/pinned/mock`, plus `src/data/extra.ts`), with user edits in client state persisted to `localStorage` (key `forever-studio-v2`; reset from Settings).

Stack: Vite, React 18, TypeScript (strict), react-router-dom, three + @react-three/fiber + drei, motion, cmdk, sonner, @dnd-kit, zustand, lucide-react, self-hosted Cormorant Garamond + Geist Sans (no CDNs).

## Run

```bash
cd apps/variant-c-studio
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit + vite build (3D is code-split)
npm run preview      # http://localhost:4173
python3 tests/smoke.py   # Playwright smoke test, 90 checks, 0 console errors (own preview server on 4173; set SMOKE_PORT to change)
```

## Frozen on mock data

This variant is frozen (#27, #28). **Variant A is the production UI**; B and C stay as design references and run on mock data only. They don't follow the API any more, so API changes are made for Variant A alone.

It builds from its own pinned copy of the mock data and data layer in `src/pinned/`: `mock/` (copied from `shared/mock`), `data/` (the API adapters, from `shared/data`) and `api/` (the generated client, from `shared/api`), taken on 21 Dec 2026 before #27's API changes. The `@mock`, `@data` and `@api` aliases (`vite.config.ts`, `tsconfig.json`) point there, so changes to `shared/` no longer reach this app. Don't edit `src/pinned/` to follow the API; the smoke test fails if anything here reaches back into `shared/`.

The API-mode code is still in the source but unsupported: `VITE_DATA_SOURCE=api` builds against the pinned, pre-#27 API and is not tested, and `SMOKE_DATA_SOURCE=api` exits. What bringing this variant back onto the API would take is in [`docs/frozen-variants.md`](../../docs/frozen-variants.md).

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

`tests/smoke.py`: 90 checks in mock mode (the first checks that nothing reaches into `shared/`), 0 console/page errors. The API-mode runs are retired. Visits every route at 1440x900 and 390x844, asserts no leftover old names or Hindu-ceremony terms, and covers each round-2 interaction. Screenshots are regenerated in `tests/screenshots/`.

- **Our Journey** uses Variant A's layout: a centred "N days together" heading and an alternating text/photo timeline with a centre line, which collapses to one column on phones.
