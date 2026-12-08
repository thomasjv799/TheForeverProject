# The Forever Project · Variant B · Fluid (Apple-style)

A complete, clickable front-end wireframe of the wedding-planning workspace, built on Apple's fluid-interface principles. Mock data only, no backend. All user edits live in client state and persist to `localStorage` (`forever-b-v1`; Settings has "Reset demo data").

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

Data comes from `shared/mock` through the `@mock` alias (vite `resolve.alias`, tsconfig `paths`, `server.fs.allow`). Extra data for this variant (run-sheets for other functions, onboarding options, permissions, CSV sample, challenge presets, stays) lives in `src/data/extra.ts`. `shared/` is never edited.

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

Mock-only: uploads, camera, CSV file picker, QR/links and exports are simulated. Search (`Go to`) jumps between screens only. Tasks use the mock "now" (8 Dec 2026). Budget "Total" on item rows is an optional editable value; category totals default to the sum of Amounts and can be overridden.
