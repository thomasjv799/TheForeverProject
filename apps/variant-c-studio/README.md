# Variant C · Studio

A clickable, front-end-only wireframe of The Forever Project for power users: keyboard-first, information-dense, collaborative, and the only variant with real 3D. All data is mock (`shared/mock`, plus `src/data/extra.ts`); user edits live in client state and persist to `localStorage` (key `forever-studio-v1`; reset from Settings).

Stack: Vite, React 18, TypeScript (strict), react-router-dom, three + @react-three/fiber + drei, motion, cmdk, sonner, @dnd-kit, zustand, lucide-react, self-hosted Cormorant Garamond + Geist Sans (no CDNs).

## Run

```bash
cd apps/variant-c-studio
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc --noEmit + vite build (3D is code-split)
npm run preview      # http://localhost:4173
python3 tests/smoke.py   # Playwright smoke test (starts and stops its own preview server)
```

## Routes

`/onboarding` · `/` Dashboard (Editorial / Command / Couple) · `/events` · `/events/:id` (run-sheet, guests, tasks, vendors, budget, shopping, inspiration) · `/events/calendar` · `/tasks` (List, Board, By event, Calendar; `?open=<id>` opens a task) · `/budget` · `/guests` · `/logistics` (3D seating, hotel rooms, transport, check-in) · `/vendors` · `/vendors/:id` · `/documents` · `/shopping` · `/inspiration` · `/decisions` · `/journey` · `/honeymoon` · My space: `/challenge` · `/grooming` · `/goals` · `/journal` · plus `/ai` · `/settings` · `/home-space` (life after the wedding).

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
| `n g` / `n n` / `n m` | New guest / note / memory | | |

## What is unique to Studio

- **Command palette** (cmdk): jump to any module, fuzzy-search guests, tasks, vendors and events, run actions (add expense/guest/task/note/memory, ask Forever, toggle theme, shortcuts, replay onboarding).
- **Collaboration feel**: presence in the header ("Meera is in Budget" with a live dot), notifications popover, activity feeds, sonner toasts on every action with Undo where sensible.
- **Three dashboards** on the same data, persisted: Editorial (3D countdown hero), Command (all modules' key numbers, insights, agenda), Couple (Aarav and Meera side by side, partner shows status only).
- **Insights** instead of raw numbers on Dashboard, Events (Needs attention) and Budget (including live over-allotment warnings).
- **3D (lazy-loaded)**: hero with two interlocking gold and rose rings that tilt toward the pointer plus marigold petals; a Sangeet-lawns seating view you can orbit, hover, and click. Static SVG fallback when WebGL is missing or reduced motion is on; the seating view falls back to a 2D plan.
- **Drag and drop (dnd-kit)**: task and vendor kanban, transport board, seating (drag a household onto a table, or tap household then table), hotel room assignment, checklist reordering.
- **Budget = the Sheets template**: categories with own budget, items, multiple payments (amount spent, notes, source), live totals, every cell editable inline, Columns menu to hide/show and add custom columns, contributions where each family side sees only its own share, upcoming payments with Mark paid.
- **Guests**: dense table with RSVP pills per function (click to cycle), bulk actions, detail drawer, CSV import with duplicate review ("58 new · 4 possible duplicates · 2 missing phone"), coordinator preview with an Exit preview banner (bride's side only).
- **Privacy made visible**: status-only rings for the partner, "Hidden from Meera", locked "Outfit reveal" board, journal "Only you · never shared with the AI", AI panel "Sees Our space only · never your private notes".
- Mobile (up to 640px): compact header with space pill, bottom tab bar, FAB quick-add sheet, More sheet with every module.

## Extra data (`src/data/extra.ts`)

12 extra guests (and generated imports), 30 seating households and 12 table positions, room capacities, run-sheets for the other functions, vendor payment schedules, onboarding options, shortcut cheat-sheet content, extra AI prompts, CSV duplicate sample, challenge presets.

## Notes

- Viewer is Aarav. Coordinator preview and the Budget "view as" menu simulate other roles.
- Uploads, camera, and copy-to-WhatsApp are mocked.
