# The Forever Project · Variant B · Fluid (Apple-style)

A complete, clickable front-end wireframe of the wedding-planning workspace, built on Apple's fluid-interface principles. Round 2: Thomas & Helena's Kerala Christian (Latin Catholic) wedding, 30 Jan 2027, 11:00 at St. Francis Assisi Church, Poonthoppu; reception at Assisi Auditorium. Palette is white, ivory, kasavu gold `#B08D57` and sage; no scripture verse; no Sangeet, Mehendi, Haldi, Roka or marigold. Frozen on mock data (see "Frozen on mock data"); Variant A is the production UI. On mock data, edits live in client state and persist to `localStorage` (`forever-b-v2`; Settings has "Reset demo data").

Stack: Vite, React 18, TypeScript (strict), react-router-dom, `motion` (springs, layout animations, drag), zustand, lucide-react. System font stack, no CDNs.

## Run

```bash
cd apps/variant-b-fluid
npm install
npm run dev            # http://localhost:5173
npm run build          # tsc --noEmit + vite build (zero TS errors)
npm run preview        # http://localhost:4172
npm run build && python3 tests/smoke.py   # Playwright smoke test (starts its own preview server on :4172)
```

Mock data comes from the pinned copy in `src/pinned/mock` through the `@mock` alias (vite `resolve.alias`, tsconfig `paths`). Extra data for this variant (onboarding options, permissions, CSV sample, challenge presets) lives in `src/data/extra.ts`.

## Frozen on mock data

This variant is frozen (#27, #28). **Variant A is the production UI**; B and C stay as design references and run on mock data only. They don't follow the API any more, so API changes are made for Variant A alone.

It builds from its own pinned copy of the mock data and data layer in `src/pinned/`: `mock/` (copied from `shared/mock`), `data/` (the API adapters, from `shared/data`) and `api/` (the generated client, from `shared/api`), taken on 21 Dec 2026 before #27's API changes. The `@mock`, `@data` and `@api` aliases (`vite.config.ts`, `tsconfig.json`) point there, so changes to `shared/` no longer reach this app. Don't edit `src/pinned/` to follow the API; the smoke test fails if anything here reaches back into `shared/`.

The API-mode code is still in the source but unsupported: `VITE_DATA_SOURCE=api` builds against the pinned, pre-#27 API and is not tested, and `SMOKE_DATA_SOURCE=api` exits. What bringing this variant back onto the API would take is in [`docs/frozen-variants.md`](../../docs/frozen-variants.md).

## Routes

| Route | Screen |
|---|---|
| `/` | Home: desktop widget grid; on mobile the "Up next" bottom sheet |
| `/more`, `/ai` | Home with the More sheet / AI assistant open |
| `/events/:id?` | Function cards (shared-element expand to detail: run-sheet, guests, tasks, vendors, budget, shopping, inspiration) and month calendar |
| `/tasks/:id?` | Smart-list tiles, List / Board / Calendar, starter checklist buckets, inspector, split view |
| `/budget` | The Sheets-template budget: editable cells, live totals, Columns popover with custom columns, add item / payment / category, contributions, upcoming payments with Mark paid |
| `/guests/:id?` | Grouped list with RSVP dots, swipe actions, filters, detail, CSV import with duplicate review, Family-coordinator preview |
| `/logistics` | Rooms (drag or tap to assign), transport arrivals board, mobile-first check-in with live headcount |
| `/vendors/:id?` | Status board (cards expand into detail) or split list; summary by category; detail with payment schedule |
| `/documents` | Folders, Shared vs My vault, marriage-registration checklist |
| `/shopping`, `/inspiration`, `/journey`, `/honeymoon`, `/decisions` | Our space modules |
| `/members` (`/settings`) | Roles, permission switches, theme, notifications, activity log, export |
| `/life` | Life after the wedding (Home space) |
| `/challenge`, `/grooming`, `/goals`, `/journal` | My space (teal tint): Forever Challenge, Grooming, Goals & habits, private Journal |
| `/onboarding` | Six-step iOS-style setup flow, skippable, "Your plan is ready" |

AI assistant is a slide-over (desktop) or bottom sheet (mobile), opened from the sparkle button, sidebar or More sheet.

## Round 2 changes

1. **Christian styling**: ivory/kasavu/sage tokens in `styles.css` (dark variants too), kasavu rule dividers, correct terms (Mass, pre-marriage course, Minnu, manthrakodi, church, parish).
2. **Live countdown** (`countdown.tsx`): days, hours, minutes and seconds tick every second with a digit roll (instant under reduced motion); after the date it reads "Married · N days ago".
3. **Everything editable** through sheets (`EditSheet`, `useDraft`, generic `upsert/remove` in `store.ts`) with swipe-to-delete rows (`EditableRow`): events, tasks, decisions, documents, guests, vendors, shopping, memories, research, habits, goals, grooming, challenge rules.
4. **Challenge**: Flexible / Steady / Hard segmented control with `modeHelp`; three locked mandatory rules (walk, sleep, water stepper); editable custom rules; weekly private photo upload (downscaled to ~1200px); tappable day dots open a day-log sheet (editable for today, "Not started" for future days); partner shown as status only.
5. **Habits** carry a cadence (daily, weekly, monthly) and a dated history strip; **goals** carry period, dates, days left and milestones; add, edit, delete.
6. **Budget** is a real fixed-layout table: row numbers, sticky header and first column, category groups with subtotals, a grand total, a formula strip, keyboard navigation (arrows, Enter, Tab, Esc, type to edit), and user-editable columns (show, hide, add custom).
7. **Guests** are fully editable (all fields, RSVP per function, "Needs a room" with hotel/room/nights, pickup with mode and flight details) and feed Logistics rooms and transport.
8. **Vendors**: Kanban drag between status columns, a status menu fallback, swipe actions, add, edit, delete.
9. **Shopping** has stages (Idea, Ordered, Alteration, Ready/Bought) with a Bought area, photo, receipt, dates, rental (pickup, return, deposit) and `hiddenFrom` surprise locking.
10. **Journey** memories with photos. 11. **Honeymoon** research board with votes and "Decide destination", day plan, packing and documents.

## Tests

`tests/smoke.py` (Playwright, starts its own preview on :4172) visits every route at 1440x900 and 390x844 asserting zero console or page errors and no legacy names, first checks that nothing reaches into `shared/`, then exercises the gestures and every round-2 flow (countdown tick, decision/guest/vendor/shopping/memory/research/habit/goal CRUD, challenge rules and day sheet, weekly photo upload via `set_input_files`, guest room and flight pickup flowing into Logistics, vendor drag, budget grid keyboard editing and custom column, Bought area). Screenshots are refreshed into `tests/screenshots/` on every run. It runs in mock mode only; the API-mode runs are retired.


## What is unique (physics and gesture features)

- **Mobile Up next sheet** (`pages/HomePage.tsx`): three detents (next 3 days, this week, this month), 1:1 drag with pointer capture, interruptible (grab it mid-spring), rubber-banding past both ends, momentum projection `projected = y + (v/1000)·0.998/(1−0.998)` to pick the nearest detent, critically damped spring with a small bounce only after a flick, background scales to 0.94 with growing corner radius and dims as the sheet opens. Handle button cycles detents for accessibility.
- **Pull-to-refresh rubber band** on the Home background (shows "Updated just now").
- **Swipe actions** (`SwipeRow` in `ui.tsx`, iOS Mail style): tasks swipe right to Complete, left for Snooze / Delete (full swipe deletes); guests swipe right Yes, left Maybe / No. Rubber-banding past the action width, velocity hand-off and projection on release, spring snap-back, tap to close.
- **Activity rings** that spring in (readiness, per-module, daily challenge ring with rules / water / day, partner ring, onboarding finale).
- **Sliding segmented controls** with a shared `layoutId` thumb everywhere a filter or view toggle exists.
- **Shared-element transitions**: event cards, vendor cards and memory cards expand into their detail via `layoutId` and collapse back.
- **iPad-style split view** on desktop for Tasks, Guests and Vendors (list + detail), collapsing to push navigation on mobile with an **interactive left-edge swipe-back** (`Split` in `ui.tsx`).
- **Context menus**: press and hold 400ms (scaled preview + menu), or right-click on desktop, on tasks and guests.
- **Sheets**: translucent, drag-to-dismiss on mobile with velocity projection, dim-to-focus scrim; stacked sheets push the parent back (scale 0.94, rounded corners); on mobile the whole app stage scales back behind any sheet.
- **Board** cards drag between columns with layout animations; budget category bodies collapse with springs; onboarding steps slide with direction-aware springs.
- **Materials**: translucent sidebar, nav bar, tab bar, sheets and popovers (`backdrop-filter: blur() saturate(180%)`). Large 34px titles collapse into a compact translucent nav bar on scroll.
- **Accessibility**: `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` plus instant `springTo` fallback), `prefers-reduced-transparency` (solid materials), `prefers-contrast: more`, dark mode (System / Light / Dark), keyboard Escape for sheets and menus, ARIA roles on switches, tabs, checkboxes and dialogs.
- Privacy: partner details are never shown, only status (rings, "5/5 done", packing progress, locked boards and journal).

## Known gaps

Mock-only: camera, CSV file picker, QR/links and exports are simulated. Search (`Go to`) jumps between screens only. Tasks use the mock "now" (8 Dec 2026). Budget "Total" on item rows is an optional editable value; category totals default to the sum of Amounts and can be overridden.
 Photos and receipts are stored as downscaled data URLs in localStorage (fine for a demo, not for production). The Kanban drag is pointer-based, so keyboard users use the status menu. Reduced-motion users get instant transitions, including the countdown digit roll.
