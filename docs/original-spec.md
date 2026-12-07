The Forever Project: UI mockup prompt
How to use: paste Part A (master prompt) into your UI tool (v0, Lovable, Figma Make, Google Stitch, Bolt, etc.) first. Then paste one screen from Part B at a time so each screen gets full attention. If your tool has no length limit, paste Part A and Part B together.

Part A: Master prompt
Design a premium, responsive web app called The Forever Project, tagline "Everything before forever." It is a private shared workspace for one engaged couple in India to plan their wedding together, prepare individually, and later run their life together. Core philosophy: Plan together. Prepare individually. Grow together.

Who uses it
Two partners (equal owners). Sample couple: Aarav and Meera. Wedding on 14 Feb 2027 in Jaipur.
Family members with limited access: a Family coordinator (e.g. Meera's mother, manages the bride's side guests) and a Helper (e.g. Aarav's cousin, sees only tasks assigned to him).
The big idea the UI must express
Every screen lives in one of two spaces, and the user must always know which one they are in:

Our space (shared): Events, Tasks, Budget, Guests, Guest logistics, Vendors, Documents, Shopping, Decisions, Inspiration, Our Journey, Honeymoon.
My space (personal, per partner): Forever Challenge (fitness), Grooming, Goals & Habits, private journal, private documents.
Every item has a visibility level shown as a small chip/icon: Private (lock), Shared summary (half-eye, partner sees progress only), Shared (two overlapping circles). Make visibility obvious but calm.

Look and feel
Premium, modern, warm and calm. Think a blend of Linear's clarity, Notion's flexibility and an editorial wedding magazine's elegance. Not kitschy, no clip-art hearts, no heavy gold gradients.
Palette: warm ivory background (#FBF8F3), deep ink text (#1F1D1A), primary accent a muted rose/terracotta (#B5584A), secondary sage green (#7A8B6F), soft gold for highlights used sparingly (#C9A15B). Each partner has an identity colour (Aarav: deep teal #2F6F73, Meera: plum #7B4B7A) used in avatars, task owners and charts. Provide a dark mode (deep warm charcoal #171513, not pure black).
Typography: an elegant serif for display headings (e.g. Fraunces or Cormorant) and a clean sans for UI (e.g. Inter or Geist). Generous whitespace, 8px spacing grid, 12–16px corner radius cards, subtle 1px borders instead of heavy shadows.
Indian context: amounts in INR with lakh formatting (₹12,50,000), dates as 14 Feb 2027, function names like Roka, Haldi, Mehendi, Sangeet, Wedding, Reception. Subtle cultural touches (e.g. a faint mandala or marigold line motif in empty states) are welcome but restrained.
Micro-interactions: smooth, quick (150–250ms), satisfying check-offs, gentle confetti only on major milestones.
Layout and navigation
Desktop (≥1024px): collapsible left sidebar with the app logo, a space switcher at top (Our space / My space), module list grouped under each space, and at the bottom: Settings, members avatars, and the AI assistant button. Top bar: global search (⌘K), quick-add (+) menu (task, expense, guest, note, memory), notifications bell, partner presence avatars.
Tablet: sidebar collapses to icons.
Mobile (≤640px): bottom tab bar with 5 items: Home, Tasks, Challenge, Events, More. Floating quick-add button. Sheets (bottom drawers) instead of modals. Every screen must be fully usable on a phone; heavy tables become card lists.
AI assistant: a slide-over panel on the right (desktop) or a full-screen sheet (mobile), always one tap away.
Components to define
Cards, stat tiles, progress rings, countdown, task row with owner avatar and due chip, kanban column, data table with filters and bulk actions, RSVP pill (Yes/No/Maybe/Pending), visibility chip, event chip coloured per function, budget bar (planned/committed/paid), streak calendar heatmap, timeline, image masonry grid, empty state, toast, bottom sheet, command palette, avatar stack, tags.

Deliverable
High-fidelity mockups for desktop and mobile for each screen in Part B, both light and dark mode for the Dashboard, using the realistic sample data given. Include empty states and one loading state.

Part B: Screens
1. Onboarding (6 steps, mobile and desktop)
Warm welcome screen with the tagline. Steps with a progress indicator, each skippable:

Your names and photos; invite your partner by link (show a copy-link card and "Waiting for Meera to join").
Wedding date (date picker with "not fixed yet: pick a month") and city.
Functions: selectable cards for Roka, Engagement, Haldi, Mehendi, Sangeet, Cocktail, Wedding, Reception, + Add your own; each selected card reveals an optional date field.
Guests and budget: guest count slider (50–1000), budget range chips (₹10–25L, ₹25–50L, ₹50L–1Cr, ₹1Cr+), who is contributing (Couple, Bride's family, Groom's family).
Registration route: Hindu Marriage Act / Special Marriage Act / Other / Not sure, with a one-line explanation each.
Your personal prep (private, shown with a lock): pick focus areas (Fitness, Skin, Hair, Mindfulness, Other). Final screen: "Your plan is ready" with a summary (6 events, 84 tasks scheduled, 12 budget categories, Forever Challenge ready to start on 21 Nov) and a button to the dashboard.
2. Dashboard (Our space home)
Hero: large countdown "69 days to forever" with the wedding date and next function ("Mehendi in 65 days" (10 Feb 2027)), elegant serif.
Readiness ring: 42% overall, with small bars per module (Venue & vendors 80%, Guests 55%, Outfits 30%, Documents 20%).
This week: tasks split in three columns or tabs: Mine (Aarav), Meera's, Shared; overdue in rose.
Upcoming: next 3 items (Caterer tasting Sat 12 Dec, Lehenga fitting Tue 15 Dec, Sangeet rehearsal Sun 20 Dec).
Budget snapshot: total ₹38,00,000; committed ₹27,40,000; paid ₹14,10,000; "₹3,20,000 due in next 30 days".
Guests snapshot: 412 invited, 268 confirmed, 96 pending, per function mini bars.
Forever Challenge card: "Day 17 of 75" for both partners side by side, joint streak 🔥 14, today's checklist status (Aarav 4/5, Meera 5/5).
Activity feed: "Meera's mother confirmed 12 guests", "Meera added a quote from Studio Lumière".
Quick-add bar.
3. Events and functions
Overview: horizontal timeline of functions from Roka (done) to Reception, each a colour-coded card with date, venue, dress code colour swatch, headcount and readiness %.
Event detail (e.g. Sangeet, 12 Feb 2027, Rambagh Palace lawns, dress code: jewel tones): tabs for Run-sheet (time slots table: 6:00 PM Guest arrival, 7:00 PM Family performances, 9:00 PM Dinner…; each with owner), Guests (RSVP counts), Tasks, Vendors, Budget, Shopping, Inspiration.
Calendar view (month) with events and appointments.
4. Tasks
Views switcher: List, Board (To do / Doing / Done), By event, Calendar.
Filters: owner (Aarav, Meera, Both, family members), event, module, due date.
Task row: checkbox, title, event chip, owner avatar(s), due chip, priority dot, comments count.
Task detail side panel: description, subtasks, owner, due date, linked event, comments with @mentions, activity.
Starter checklist grouped by "6+ months", "3–6 months", "1–3 months", "Final month", "Wedding week".
5. Budget and expenses
Top: total budget vs committed vs paid as a stacked bar; contributions by source (Couple ₹18L, Bride's family ₹12L, Groom's family ₹8L) as a donut.
Table by category (Venue, Catering, Decor, Outfits, Jewellery, Photography, Gifts, Travel, Other) with Planned / Committed / Paid / Balance, over-budget rows flagged in rose; toggle to group by event.
Upcoming payments list: vendor, instalment, amount, due date, "Mark paid".
Add expense sheet: amount, category, event, vendor, paid by, source (Couple / Bride's family / Groom's family), method (UPI, Card, Bank transfer, Cash), receipt upload.
6. Guests
Summary row: invited, confirmed, declined, pending; split by side (Bride's / Groom's / Friends).
Table: name, household, side, relation, city, tags (VIP, Elder, Kids), and an RSVP pill per function column (Haldi, Mehendi, Sangeet, Wedding, Reception), dietary icon, out-of-town flag. Bulk actions: invite to function, tag, export.
Guest detail drawer: contact, household members, per-function RSVP with headcount, dietary needs, accommodation and pickup needs.
Import from CSV/contacts dialog with duplicate detection.
Show how a Family coordinator sees this screen: only "Bride's side" guests, with a banner "You're viewing Meera's family side".
7. Guest logistics (rooms, transport, check-in)
Rooms: hotels as columns or cards (e.g. ITC Rajputana: 40 rooms), room grid with assigned guests, drag guests into rooms, unassigned list.
Transport: arrivals board by day (guest, train/flight number, time, station/airport, assigned car and driver), pickup status.
Check-in mode (mobile-first): big search field, guest cards with "Arrived" toggle, live headcount per function for the caterer.
8. Vendors
Kanban by status: Researching, Contacted, Quote received, Booked, Rejected; cards show category icon, name, quote, rating-by-us.
Quote comparison for a category (e.g. three photographers side by side: price, inclusions, deliverables, notes).
Vendor detail: contacts, Instagram link, quotes, contract document, payment schedule linked to Budget, linked events.
9. Documents
Folders: Contracts, Receipts, IDs, Registration, Other; Shared vs My private vault toggle (vault shows lock).
Marriage registration checklist card: route (Special Marriage Act), steps with dates (Notice filed 1 Dec, 30-day notice period ends 31 Dec, Registration appointment), required documents with upload status, witnesses.
10. Forever Challenge (My space, fitness)
Inspired by the 75 Hard challenge, with its own name.

Header: "Day 17 of 75", end date (3 Feb 2027, one week before the first function), mode badge (Hard: miss a rule and restart / Steady: 3 grace days left).
Today's check-in (mobile-first, one-thumb): rule cards to tick: Workout 1 (45 min), Outdoor workout (45 min), Diet plan followed, No alcohol, Water 3.5 L (tap to add 250 ml), Read 10 pages, Progress photo (camera button). Satisfying completion animation.
Couple mode: Meera's completion shown as a ring next to Aarav's (status only, not details), joint streak counter, "Nudge Meera" button.
Progress: calendar heatmap of 75 days, current and best streaks, restart history, weight and measurement charts.
Progress photos: private gallery, side-by-side Day 1 vs Today slider.
Setup flow: choose length, mode, and rules from presets or custom; safety note to check with a doctor.
11. Grooming and personal prep (My space)
Countdown routines timeline (e.g. "Facial: 10 days before Mehendi", "Hair spa: weekly until wedding").
Appointments list (salon, dermatologist, makeup trial).
Outfit plan per function: outfit photo card, accessories, fitting dates, status.
12. Goals and habits (My space and Our space)
Habit list with streaks and weekly dots; personal goals with milestones and progress bars; shared couple goals (e.g. "Save ₹5L for home": ₹3.2L) in Our space; private journal entry editor.
13. Shopping
Lists by event and by person: Outfits, Jewellery, Gifts, Trousseau, Return gifts. Item cards with photo, for whom, event, price, status (Idea → Shortlisted → Ordered → Bought → Altered).
14. Inspiration boards
Masonry grid of images per board (Mehendi decor, Bridal jewellery, Sangeet stage). Partner reactions (heart, maybe, no) on each image. A private board shown with a lock ("Outfit reveal: hidden from Aarav").
15. Our Journey
Vertical, editorial timeline: First met (Mar 2022, Bengaluru), First date, Proposal (photo), Roka, Engagement…, each a card with photos and a short story. "On this day" card. Add memory button.
16. Honeymoon and travel
Trip card (Bali, 18–26 Feb 2027, budget ₹3,50,000), day-by-day itinerary with flights and stays, packing lists (Mine / Meera's / Shared), travel documents checklist.
17. Decisions
Log of decisions as cards: question, options considered (chosen one highlighted), who decided, date, reason, linked item.
18. AI planning assistant
Slide-over chat panel. Suggested prompts as chips: "What's left before the Sangeet?", "Who hasn't RSVPd for the Reception?", "Split remaining tasks fairly". Show an answer that includes an inline task list card and a "Create these tasks" action, and a draft message to a vendor with "Copy" and "Edit".
19. Members, roles and settings
Members list: Aarav (Owner), Meera (Owner), Meera's mother (Family coordinator: Bride's side guests, can see side contribution), Kabir (Helper: Sangeet tasks). Role editor with toggles per module and event. Activity log.
Settings: wedding details, notifications (email, digest, quiet hours), visibility defaults, theme (light/dark), export data.
20. Life after the wedding (later, a single concept screen)
A "Home" space dashboard: monthly household budget, bills due, savings goals, upcoming anniversaries and birthdays, home setup checklist. Show it as the same app evolving after the wedding.
Notes for the designer
Keep shared vs personal unmistakable through the space switcher, a subtle background tint difference for My space, and visibility chips.
Never show a partner's private details to the other; show summaries as rings or "4/5 done" only.
Prefer clarity over decoration. Every screen should answer "what's next?" quickly.