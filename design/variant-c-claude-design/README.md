# Variant C · Claude Design prototype

A third UI made separately in Claude Design. Unlike A and B (one artboard per screen), this is **one working app**: a single shell that routes between every screen, with overlays, toasts and a desktop/mobile preview switch.

- **`The_Forever_Project.html`**: the standalone export. Open it in any browser to click through the whole prototype (fonts and icons are bundled).
- **`src/`**: the extracted Claude Design source. `Main.dc.html` is the app shell; each `FP*.dc.html` is a screen it imports.
- Type: Cormorant Garamond (display) + Geist (UI), Lucide icons, same palette as A.
- Tweaks on the shell: `device` (desktop / mobile), `theme` (light / dark), `dashboardLayout` (editorial / command / couple).

## UX worth carrying into the other variants

App shell and navigation
- **⌘K command palette**: jump to any module, search guests, tasks, vendors and events, and run actions (add expense, add guest, ask Forever).
- **Collapsible sidebar** that shrinks to an icon rail; the nav heading changes with the space ("Planning together" vs "Private to you, Aarav").
- **Partner presence** in the header ("Meera is in Budget") and a green ring on her avatar.
- **Notifications popover** and a **New** menu with single-key shortcuts (T, E, G, N, M).
- **Toasts** confirm every action ("Expense added · Our space", "4 tasks added to Sangeet").
- **Mobile**: space switcher pill above the screen title, a floating add button that opens a sheet of add options, and a **More** sheet laying out every module in two grids (Our space, My space).

Dashboard
- Three layouts on the same data: **editorial** (countdown hero), **command** (dense overview), **couple** (both partners side by side, "Together in 69 days").

Insights instead of raw numbers
- Events: **Needs attention** callout ("Sangeet at 48% with the choreographer task overdue; Reception has no décor vendor").
- Budget: inline insight ("Photography is ₹80,000 over plan after the Studio Lumière quote"); family contributions note that **each side sees only its own share**.

Privacy made visible
- Shopping items **hidden from the partner** ("Hidden from Meera"); a private inspiration board ("Outfit reveal: hidden from Aarav until 14 Feb").
- Journal: "Only you · never shared with the AI". AI panel subtitle: "Sees Our space only · never your private notes".
- Challenge: "Meera sees only your daily ring, never details".

Collaboration details
- Inspiration: react with ♥ / maybe / no; images with majority hearts get **pinned to the event**.
- Guests: **coordinator preview** with an "Exit preview" banner, and a **CSV import** that reviews duplicates before importing ("58 new, 4 possible duplicates, 2 missing phone").
- Logistics: **drag a guest onto a room** (or tap, then tap a room).
- Tasks: activity history ("due date moved from 1 Dec to 6 Dec"), friendly empty states ("Nothing here, and that's fine").
- AI: suggested prompt chips append answers in the thread; suggested tasks can be created in one tap, with a toast.

Screens A and B don't have yet: **Shopping, Inspiration, Decisions, Honeymoon, Grooming, Goals & habits, Journal** (all designed here), the **full 6-step onboarding**, and the **marriage registration checklist** in Documents.
