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
| 4 | Tasks | `Tasks` (grouped list + detail panel) | Done: list view only (Board, By event, Calendar views not drawn) |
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
- Tasks: Board, By event and Calendar views.
- Guests: CSV/contacts import with duplicate detection.
- Vendors: vendor detail (contacts, Instagram, quotes, contract, payment schedule linked to Budget).
- Forever Challenge: desktop progress view, setup flow (length, mode, rules, doctor note).
- Mobile versions of desktop-only screens; dark mode beyond the dashboard.

**Then build:** pick the stack and turn the mockups into the real app.
