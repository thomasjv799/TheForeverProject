# The Forever Project · Variant A (Editorial)

Clickable front-end wireframe for Thomas & Helena's Kerala Christian (Latin Catholic) wedding: Holy Matrimony (Wedding Mass) at St. Francis Assisi Church, Poonthoppu, Sat 30 Jan 2027, 11:00 AM; reception at Assisi Auditorium.
Vite + React 18 + TypeScript (strict), react-router-dom, motion, zustand (persisted), lucide-react, `@dnd-kit/core` + `sortable` + `utilities`, self-hosted Playfair Display and Inter. All data comes from `@mock` (`shared/mock/`).

## Run
```
npm install
npm run dev              # http://localhost:5173
npm run build            # tsc + vite build, zero TS errors
npm run preview          # http://localhost:4171
python3 tests/smoke.py   # starts and stops its own preview server; Playwright; screenshots in tests/screenshots/
```
Persistence: localStorage key `tfp-variant-a-v2` (version 2; the old v1 key and its state are discarded on load). Photos are downscaled (max 1200px JPEG) and stored as data URLs when small enough; oversize ones stay for the session only. "Reset demo data" in Members & settings clears edits.

## Routes
`/onboarding`, `/` (dashboard), `/events`, `/events/:id`, `/events/:id/programme` (print), `/tasks`, `/budget`, `/guests`, `/logistics`, `/checkin`, `/vendors`, `/vendors/:id`, `/documents`, `/inspiration`, `/shopping`, `/journey`, `/honeymoon`, `/decisions`, `/assistant`, `/members`, `/settings`, `/after`.
My space (tinted, private): `/challenge`, `/challenge/setup`, `/grooming`, `/goals`, `/journal`, `/vault`.

## Features (round 2)
- Look and copy: ivory and white, kasavu gold hairlines, sage, gothic arch line motif (hero, empty states, programme), lilies, candle, a small cross used sparingly. Terms: Wedding Mass, banns, parish, minnu, manthrakodi, Madhuram Vaikkal. `workspace.verse` shows on the hero and onboarding. Playfair never italic.
- Scale: 16px base, 17px rows, larger headings, 44px minimum targets, 1480px max width. Checked at 1440 and 390.
- Hero: live countdown (days, hours, minutes, seconds, 1s tick against the real clock to `weddingDateTime`); after the date it reads "Married · N days ago".
- Decisions, Grooming (routines, appointments, outfit plans with status), Goals and habits (cadence, dated 14-period history strip, goal period and dated milestones), Journal, Documents (upload to a folder, rename, delete, private/shared), Journey (memories with photos), Inspiration (boards and images): add, edit, delete everywhere.
- Forever Challenge: 60 days, Flexible default, mode help text; three locked mandatory rules (walk, sleep, water with a +250 ml stepper); custom rules added, renamed and removed in "Edit rules" mode; day squares open that day's log (editable today, "Not started" in the future); weekly photo slot per week (real file input, private); partner shows status only.
- Budget: Excel-like grid on the Sheets template. Row numbers, column letters, formula bar, frozen first column and header, arrow/Enter/Tab/Esc keyboard model, category rows with budget, items with multiple payments, subtotals, sticky grand total, add/hide/remove custom columns.
- Guests: edit drawer for every field (RSVP per guest event, accommodation, pickup mode with flight/train number, date, time), smart list summaries, add, delete with confirm, CSV import. Logistics reads the same guest data.
- Vendors: kanban with dnd-kit (pointer and keyboard), status select fallback in the card menu, add/edit/delete.
- Shopping: stages Ideas, Ordered, Trial, Alteration, Bought/ready. Pipeline with drag or buttons, separate Bought area, rentals strip (amber within 14 days), receipt, pickup and trial dates, photo, surprise items locked for the viewer.
- Honeymoon: destination undecided; research board (kind, link in a new tab, price, status, votes per partner, add/edit/delete), "Decide destination", editable day-by-day plan, packing lists, travel documents.
- Print programme is the Wedding Mass, from `runSheets.wedding`.

## Tests
`tests/smoke.py`: 82 checks. Every route at 1440x900 and 390x844 with zero console or page errors, plus interaction checks (countdown tick, decisions CRUD, challenge rules/day log/weekly photo, guest edit reflected in list and logistics, vendor drag, budget keyboard editing, shopping flow with photo and rental, journey photo, honeymoon vote and decide, documents upload, no legacy names).
