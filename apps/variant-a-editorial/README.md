# The Forever Project · Variant A (Editorial)

Clickable front-end wireframe. Vite + React 18 + TypeScript (strict), react-router-dom, motion, zustand (persisted to localStorage), lucide-react, self-hosted Playfair Display and Inter. No backend: all data comes from `shared/mock` (alias `@mock`), edits live in client state.

## Run
```
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc + vite build (zero TS errors)
npm run preview      # http://localhost:4171
python3 tests/smoke.py   # starts/stops its own preview server, Playwright, screenshots in tests/screenshots/
```
"Reset demo data" in Members & settings clears client edits.

## Routes
`/onboarding`, `/` (dashboard), `/events`, `/events/:id`, `/events/:id/programme` (print), `/tasks`, `/budget`, `/guests`, `/logistics`, `/checkin`, `/vendors`, `/vendors/:id`, `/documents`, `/vault` (My space), `/challenge`, `/challenge/setup`, `/grooming`, `/goals`, `/journal`, `/shopping`, `/inspiration`, `/journey`, `/honeymoon`, `/decisions`, `/assistant`, `/members` and `/settings`, `/after`.
My space routes: challenge, grooming, goals, journal, vault (tinted background).

## What is unique to this variant
- Editorial look: ivory/ink/rose, Playfair (no italics), flat rows and hairlines, single tokens file `src/styles/tokens.css` with light and dark themes.
- Page transitions (crossfade + slide) and staggered section reveals; scroll-linked hero numerals, scroll-drawn section rules, parallax photo placeholders and a scroll-drawn timeline on Our Journey. All respect `prefers-reduced-motion`.
- Calendar-first dashboard with inline event editor; three-column "This week" separated by vertical dividers.
- Budget as an editable sheet: collapsible categories, multiple payments per item, Columns menu with custom columns, live totals.
- Print-ready Sangeet programme (`@media print`).
- Role view: Guests "view as Family coordinator"; Inspiration/Shopping hide items from the viewer (switch viewer in Inspiration or Settings).

## Data added in `src/data/extra.ts`
Run-sheets for non-Sangeet functions, starter checklist buckets, onboarding options, CSV import sample with duplicates, challenge presets, permission matrix, activity log, vendor payment-schedule helper.
