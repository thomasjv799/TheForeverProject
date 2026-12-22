# The Forever Project: plan and status

One shared API ([`API.md`](API.md)), multiple UI variants (`design/variant-*`).

Last updated: 7 Dec 2026

## Design system (as built)

| Token | Value | Use |
|---|---|---|
| Background | `#FBF8F3` warm ivory | page |
| Ink | `#1F1D1A` | text |
| Rose / terracotta | `#B5584A` | primary accent, buttons, "within 7 days" |
| Sage | `#7A8B6F` | success, paid, "later" |
| Gold | `#C9A15B` | highlights (sparingly), "8–14 days" |
| Aarav (partner 1) | `#2F6F73` teal | avatars, owners, charts |
| Meera (partner 2) | `#7B4B7A` plum | avatars, owners, charts, wedding functions |
| Dark mode bg | `#171513` warm charcoal | |
| My space tint | `#F2F6F5` | background of private, per-partner screens |

- Display font: **Playfair Display** (changed from Fraunces after feedback: "too weird"). No italics on display text.
- UI font: **Inter**.
- 1px borders over shadows, 12–16px radii, 8px spacing grid.
- INR with lakh formatting (`₹9,95,000`), dates like `14 Feb 2027`.
- Upcoming items are colour-coded by urgency: rose ≤ 7 days, gold 8–14 days, sage later, plum for wedding functions.
- Visibility: Private (lock), Shared summary (eye, partner sees status only), Shared (two circles).

## Screens

| # | Screen | Artboard(s) | Status |
|---|---|---|---|
| 1 | Onboarding | `Onboarding` (step 3, desktop), `OnboardingMobile` (plan ready) | Partial: only 2 of 6 steps drawn |
| 2 | Dashboard | `Main` (light), `DashboardDark`, `DashboardMobile` | Done, revised once |
| 3 | Events | `Events` (timeline, Sangeet run-sheet, Feb calendar) | Done |
| 4 | Tasks | `Tasks` (grouped list + detail panel) | Done: list view only (By event and Calendar views not drawn). In the app, Tasks opens on a board: To do, Doing, Done, sorted by due date (#64) |
| 5 | Budget | `Budget` (editable sheet) | Done, rebuilt on Thomas's Sheets template |
| 6 | Guests | `Guests` (table, drawer, coordinator-view toggle) | Done: CSV import dialog not drawn |
| 7 | Guest logistics | `Logistics` (rooms + transport), `CheckinMobile` | Done |
| 8 | Vendors | `Vendors` (kanban + summary by category) | Done: vendor detail page not drawn |
| 9 | Documents | `Documents` | Empty state only |
| 10 | Forever Challenge | `ChallengeMobile` | Partial: today/couple/heatmap/photos on mobile; desktop and setup flow missing |
| 11 | Grooming | `Grooming` | Empty state only |
| 12 | Goals & habits | `Goals` (+ `Journal`, `Vault`) | Empty state only |
| 13 | Shopping | `Shopping` | Empty state only |
| 14 | Inspiration | `Inspiration` | Empty state only |
| 15 | Our Journey | `Journey` | Done |
| 16 | Honeymoon | `Honeymoon` | Empty state only |
| 17 | Decisions | `Decisions` | Empty state only |
| 18 | AI assistant | `AIAssistant` (panel over a loading state) | Done |
| 19 | Members & settings | `Members` | Done |
| 20 | Life after the wedding | `LifeAfter` | Done (concept) |

Shared components: `Sidebar`, `Topbar`, `ModuleShell` (empty state).

## Variant B · Fluid (Apple-style), in progress

A second visual direction on its own canvas page, built on Apple's fluid-interface principles. Same data and features as Variant A.

- System font (SF on Apple devices), tight tracking on large titles, bold 34px page titles.
- Translucent sidebar, header, tab bar and popovers (`backdrop-filter`); solid fallbacks under `prefers-reduced-transparency`.
- Grouped inset lists on a warm grey ground; no borders, hairline separators inset from the leading edge.
- Activity-style rings for readiness and the Forever Challenge.
- Press feedback on pointer-down (`:active` scale 0.97); sliding segmented controls.
- Mobile "Up next" sheet: 1:1 drag with pointer capture, rubber-banding past the ends, momentum projection (`v/1000 · 0.998/(1−0.998)`), spring to the nearest detent (critically damped, slight bounce only after a flick), background scales back and dims as it opens. Snaps without animation under `prefers-reduced-motion`.

| Screen | Artboard | Status |
|---|---|---|
| Home (desktop) | `FluidHome` | Done: widgets, week strip, edit-event sheet, tasks segmented by owner |
| Home (mobile) | `FluidMobile` | Done: draggable Up next sheet |
| Forever Challenge (mobile) | `FluidChallenge` | Done: daily ring, rules list, water stepper, couple, 75-day dots |
| Tasks | `FluidTasks` | Done: smart lists, List/Board views, slide-in inspector |
| Budget | `FluidBudget` | Done: same sheet logic as Variant A (editable cells, column menu, add items/categories) |
| Shared sidebar | `FluidSidebar` | Component |

Still in Variant A style only: Events, Guests, Logistics, Vendors, Members, Journey, AI assistant, onboarding, life after, empty states. Decide which variant to carry forward (or mix: e.g. A's editorial type, B's motion and materials).

## Feedback applied (round 3)

1. **No Bible verse, no church graphic behind the countdown.** `workspace.verse` is gone from the API and all three apps; Variant A's hero and onboarding no longer draw the arch.
2. **Variant B used too little of the screen.** Tasks, Guests and Vendors now show the list full width until an item is opened; the detail column (and the narrower list beside it) appears only then. Page width is up to 1440px.
3. **Vendor drag felt rough.** B: the card follows the pointer 1:1 (a CSS transform transition was fighting the drag), the column highlight no longer re-renders the board mid-drag, and a dropped card glides from where it was dropped into its new column. A: the card moves into the column under the pointer while dragging, so the gap opens where it will land.
4. **Variant C:** the orbiting 3D reception hall is replaced by the flat 2D seating plan. Our Journey now uses Variant A's alternating timeline, which Thomas preferred.

## Feedback applied (round 2 · on the wireframe apps)

Given while reviewing Variant A; applied to all three apps, each in its own style.

1. **Kerala Christian wedding.** The data is now Thomas & Helena: Holy Matrimony (Wedding Mass) at St. Francis Assisi Church, Poonthoppu, Alappuzha on Sat 30 Jan 2027, 11:00 AM; reception lunch at Assisi Auditorium. Functions: Engagement (Manasammatham, done), pre-marriage course, banns on three Sundays, Madhuram Vaikkal, Holy Matrimony, Reception. Christian touch in look and copy (white/ivory/kasavu gold, lilies, candles; no Bible verse and no church graphic behind the countdown, per later feedback) instead of North Indian motifs (no mandalas, marigolds, mehendi, sangeet, haldi).
2. **Scale.** Variant A looked too small; type and spacing go up.
3. **Live countdown.** Replace "N days to forever" with a ticking timer (days, hours, minutes, seconds) to 30 Jan 2027 11:00 IST, with the date and church below.
4. **Everything editable.** Every page can add, edit and delete its own items: decisions, grooming routines/appointments/outfits, vendors, guests, shopping, memories, honeymoon plans, documents.
5. **Forever Challenge.** Not strict by default (Flexible / Steady / Hard). Three mandatory rules that can't be edited or removed: 30 min walk, sleep by 11 PM, 2.5 L water. All other rules are the user's own (add, edit, remove). Weekly progress photo upload. Every day square in the history opens that day's log.
6. **Goals & habits** show their period: habit cadence (daily / weekly / monthly) with dated history; goals with start and target dates, period label and dated milestones.
7. **Budget** looks like a spreadsheet: aligned grid, fixed column widths, sticky header row and first column, row numbers, right-aligned numbers, category group rows, subtotal rows, cell focus outline, keyboard navigation (arrows / Enter / Tab). Still the Sheets template with add/hide/custom columns.
8. **Guests are fully editable**, including last-minute changes: name, household, headcount, side, relation, parish, city, tags, diet, allergies, phone, RSVP per event, accommodation (local / needs a room → hotel, room, nights) and pickup (none / mode, train or flight number, date, time, station or airport). Add and delete guests.
9. **Vendors**: drag cards between kanban columns; add and edit vendors.
10. **Shopping** stages: Ideas → Ordered → Trial → Alteration → Bought/ready, with bought items in their own area. Add items with a photo; attach a receipt; pickup date; rentals with pickup and return dates (and deposit).
11. **Our Journey**: add memories with a photo.
12. **Honeymoon**: destination not decided yet; a research board (destinations, stays, activities with links, notes, price, votes, status), plus an editable day-by-day plan.

## Feedback applied (round 1)

1. Display font replaced: Fraunces → Playfair Display; "to forever" no longer italic.
2. Dashboard "This week" tasks: column dividers and flat rows instead of boxed cards (was too cluttered).
3. Upcoming items coloured by urgency.
4. Dashboard order: **calendar first** (click a day → that day's events), events list below it (click an event → edit title/date/time/place/who, or delete; "+ Event" adds), then tasks.
5. Budget rebuilt around the Sheets template: columns *Expense/Item, Amount, Amount spent, Total, Notes, Source*. Categories with their own budget, collapsible; multiple payments per item; every cell editable; live totals; users can hide, show and **add custom columns**; add items and categories.
6. Vendors: the side-by-side photographer comparison is gone; there is now a summary table by category (vendor, status, quote, paid, balance, next step).
7. Navigation: every sidebar item opens a page; Guest logistics has its own desktop page; mobile tab bars and back links work.

## Budget template (source of truth)

From Thomas's Google Sheet. Users can add or remove columns.

| Budget line | Budget | Expense / Item | Amount | Amount spent | Total | Notes | Source |
|---|---|---|---|---|---|---|---|
| Fixation | 75,000 | Hotel advance | 2,000 | 2,000 | | Per plate ₹750 agreed | Salary |
| | | Approx food total | 52,000 | | | For 75 people | |
| | | Dress | 4,498 | | | Shirt and pants | |
| | | Family visit food | 2,000 | | | | |
| | | Grooming | 2,300 | | | | |
| | | **Total** | 62,798 | | 63,000 | Rounded | |
| Marriage Food | 4,50,000 | | | | | | |
| Auditorium and Decor | 3,00,000 | Poonthoppu Auditorium | 45,000 | 10,000 | | ₹10K advance given (Chachan) | |
| | | Decoration | 2,50,000 | | | | |
| Photography | 70,000 | Photographer | 70,000 | | 70,000 | | |
| Body & Grooming | 1,00,000 | Gym PT | 60,000 | 10,200 ×3 | | Sept / Oct / Nov PT | Salary |
| | | Boxburn | 16,000 | 16,000 | | Valid till 11 January | Salary |
| | | GroomToBe | 12,000 | 5,000 | | ₹5K paid as of 1 Sept, on hold since 12 Sept | Salary |
| | | Haircut, colour, skincare | 12,000 | 1,688 + 1,500 + 833 | | Tata 1mg / till October | Salary |
| | | **Total** | 1,00,000 | | 55,621 | | |

Model: `Category { name, budget, items[] }`, `Item { name, amount, payments[] }`, `Payment { spent, note, source, customFields{} }`, plus a user-defined column list.

## Open question

The budget uses Thomas's real (Kerala) sample; the rest of the mockups use the sample couple Aarav & Meera in Jaipur (₹38L, Rambagh Palace). Decide whether to switch the whole app to the real details or keep the sample couple.

## Backlog (next)

**Design the empty modules** (priority, in this order unless decided otherwise):
- Documents: folders (Contracts, Receipts, IDs, Registration, Other), Shared vs Private vault toggle, marriage registration checklist (Special Marriage Act: notice, 30-day period, appointment, documents, witnesses).
- Shopping: lists by event and by person; item cards with photo, for whom, event, price, status Idea → Shortlisted → Ordered → Bought → Altered.
- Inspiration: masonry boards, partner reactions (heart / maybe / no), private board ("Outfit reveal: hidden from partner").
- Honeymoon: trip card, day-by-day itinerary, packing lists (Mine / Partner's / Shared), travel documents.
- Decisions: decision cards (question, options, chosen one, who, date, reason, linked item).
- Grooming: countdown routines, appointments, outfit plan per function.
- Goals & habits: habit streaks, personal goals, shared couple goals, private journal editor.

**Fill gaps in existing screens:**
- Onboarding steps 1, 2, 4, 5, 6 (desktop + mobile).
- Tasks: By event and Calendar views.
- Guests: CSV/contacts import with duplicate detection.
- Vendors: vendor detail (contacts, Instagram, quotes, contract, payment schedule linked to Budget).
- Forever Challenge: desktop progress view, setup flow (length, mode, rules, doctor note).
- Mobile versions of desktop-only screens; dark mode beyond the dashboard.

**Then build:** pick the stack and turn the mockups into the real app.
