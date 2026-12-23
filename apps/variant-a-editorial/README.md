# The Forever Project · Variant A (Editorial)

Clickable front-end wireframe for Joel & Tara's Kerala Christian wedding: Holy Matrimony (Wedding Mass) at St. Eulalia Church, Mayilkara, Sat 13 Feb 2027, 11:00 AM; reception at Nila Auditorium.
Vite + React 18 + TypeScript (strict), react-router-dom, motion, zustand (persisted), lucide-react, `@dnd-kit/core` + `sortable` + `utilities`, self-hosted Playfair Display and Inter. All data comes from `@mock` (`shared/mock/`).

## Run
```
npm install
npm run dev              # http://localhost:5173
npm run build            # tsc + vite build, zero TS errors
npm run preview          # http://127.0.0.1:4171
python3 tests/smoke.py   # builds, starts and stops its own preview server; Playwright; screenshots in tests/screenshots/
```
The smoke test picks a free port and, in API mode, a throwaway local database each run, so several runs (one per worktree) can go at once. Without Playwright in your `python3`, run it with the version that matches the browsers already installed:

```bash
uv run --no-project --with playwright==1.58.0 python tests/smoke.py
```
Persistence: localStorage key `tfp-variant-a-v2` (version 6; state saved by an older version is dropped except the theme, and the old v1 key and its state are discarded on load). Photos are downscaled (max 1200px JPEG) and stored as data URLs when small enough; oversize ones stay for the session only. "Reset demo data" in Members & settings (mock mode only) clears edits.

## Mock or API
Data comes from `@mock` unless `VITE_DATA_SOURCE=api`. In API mode every module the API covers reads and writes it (tasks, calendar, budget, guests, logistics, vendors, documents, shopping, My space, Our Journey, the honeymoon and decisions), through the adapters in `shared/data` and the generated client in `shared/api` (`npm install` here runs its `npm ci` too). What the API doesn't model yet is a Coming-soon module in API mode: Inspiration and Life after the wedding keep their place in the navigation with a "Soon" tag and open a placeholder page (`src/pages/ComingSoon.tsx`), and the AI assistant (its button, nav entry, `/assistant` and the "Needs attention" insights), notifications and ⌘K search aren't rendered. Mock mode keeps their full designs.

API mode calls `/api/v1` on this origin, and Vite proxies it (dev and preview) to the API. Sign-in cookies belong to the API's origin, so the proxy signs requests in for you:

1. Sign in to the API in a browser (dev: `https://forever-api-dev.thomasjvarghese49.workers.dev/api/v1/auth/google/start`).
2. Copy the `forever_session` cookie's value from the browser's dev tools.
3. Put both in `.env.local` here (git-ignored); neither is `VITE_`-prefixed, so they never reach the browser:

```
FOREVER_API_URL=https://forever-api-dev.thomasjvarghese49.workers.dev
FOREVER_SESSION=<the cookie's value>
```

```
VITE_DATA_SOURCE=api npm run dev                 # the app on the API
SMOKE_DATA_SOURCE=api python3 tests/smoke.py     # the API checks, module by module
```

The API-mode smoke test doesn't use `.env.local`: it starts the API on this machine (`backend/scripts/local_api.py`, through `shared/testing/local_api.py`) over a local Postgres (`docker start forever-test-pg`), signed in as Joel (with Tara as the other partner, and the wedding and reception as functions), and stops it afterwards. A smoke run is thousands of requests, and against the dev Worker they spend the account's daily Hyperdrive queries (100,000, shared with prod). To check a deploy, `SMOKE_API=remote` runs it against `FOREVER_API_URL` as before; use it sparingly.

Signing in (#30): in API mode the app asks `/me` at start-up. Signed out (a 401), every route shows the sign-in screen (`src/pages/SignIn.tsx`) at its own address, and "Continue with Google" goes to `/api/v1/auth/google/start?returnTo=<that address>`, so signing in lands back there. Any later 401 (an expired session, or one ended elsewhere) shows the sign-in screen the same way. "Sign out" is at the foot of the sidebar and in the mobile More sheet. The state lives in `src/session.ts` on top of `shared/data/sessionApi.ts`. The proxy also forwards `/privacy`, the API's page, and with `FOREVER_SESSION` empty it passes the browser's own cookies, so sign-in works through it. Mock mode starts signed in; its sign-out and sign-in only flip that state.

```
SMOKE_DATA_SOURCE=api SMOKE_AUTH=signed-out python3 tests/smoke.py   # sign-in, sign-out, expired session; desktop and mobile
SMOKE_DATA_SOURCE=api SMOKE_AUTH=invite-only python3 tests/smoke.py  # a stranger signs in: the invite-only screen and its sign-out
```

That mode starts the local API with `--signed-out`: no session, and a local stand-in for Google's consent page that signs in as Joel. The invite-only mode adds `--sign-in-as stranger@forever.localhost`, someone with no invite who isn't on the local API's `WORKSPACE_CREATORS` (only Joel is).

Invite-only (#31): only emails on the API's `WORKSPACE_CREATORS` list can create a workspace; everyone else joins by invite. Someone signed in with neither gets 403 `/problems/invite-only` from `/me`, and the app shows the invite-only screen (`InviteOnly` in `src/pages/SignIn.tsx`) with a Sign out button instead of the app.

Onboarding (#37): in API mode, when `/me` says `onboarding: "workspace"` (the Partner who created the Workspace, until it is finished or skipped), every route sends them to `/onboarding` (`src/pages/Onboarding.tsx`). Its steps are a list (`STEPS`) that later tickets append to; today they are 1, Functions and The wedding (presets in `src/data/extra.ts`, or your own), and 2, each Function's date, time and venue, with "Not fixed yet". Each step saves through the store as it completes, and the step is in the address (`?step=2`), so a reload or Back keeps what was entered. Finishing the last step or "Skip setup" calls `POST /workspace/onboarding`; after that, and for everyone else, `/onboarding` goes to the dashboard. Step 5 (#39) invites the other Partner by email, or is skipped by leaving it empty; a pending Invite is shown, not sent twice; afterwards Partners invite anyone, and revoke pending Invites, from Members (#49). Step 6, personal prep (presets in `src/data/extra.ts`, or your own), makes each pick a Visible goal in the Partner's My space and records their personal steps (`POST /me/onboarding`). The invited Partner gets `onboarding: "personal"` until they finish or skip their own two steps (`PERSONAL_STEPS`): their personal Target, then personal prep; never the couple's steps. Mock mode isn't gated: `/onboarding` and "Replay onboarding" in the sidebar keep the design reachable, and `/onboarding?flow=personal` shows the invited Partner's steps.

```
SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=fresh python3 tests/smoke.py   # Onboarding in a new, empty workspace; mobile then desktop
SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=invited python3 tests/smoke.py # the invited Partner's two steps, signed in as Tara; mobile then desktop
SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=names python3 tests/smoke.py   # Partners whose names aren't the demo couple's (SMOKE_PARTNERS="First,Second"): every route, names and colours
SMOKE_DATA_SOURCE=api SMOKE_WORKSPACE=coordinator python3 tests/smoke.py # someone invited as Coordinator (or =helper): every route, at 1440, 390 and 360
```

That mode starts the local API with `--fresh-workspace`: Joel signed in to a new workspace with no partner, no functions and Onboarding still to do. `invited` starts it with `--invited-partner`: the usual local couple, but signed in as Tara, just joined, with her personal steps still to do; after them it opens My space, Budget, the dashboard and Members as her, checking they name Joel as the other Partner and that her personal Target saves to her own row. `coordinator` and `helper` start it with `--as-role`: signed in as someone invited in that role, to a workspace with one of everything, where what `docs/access.md` doesn't give them is named "Secret ...". A Coordinator edits the functions in their scope and those run-sheets, and finds their side's Source and its contributions at `/budget`, which the menu calls Contributions; they never get the sheet, and nothing to add or delete a function or a Source. The other API modes' local workspace counts as onboarded, both partners included.

In API mode the app loads `/members` before anything else and takes the viewer from `/me`, so whichever Partner signs in sees their own My space, budget row and tasks, and every screen names the other Partner from their Member record (`src/people.ts`); mock mode keeps the mock couple and the "Viewing as (demo)" switch. Members are matched to the mock's people by short name (Joel, Tara, Susan, Nevin), and anyone else goes by their API id; names, initials and colours always come from their Member record; tasks aren't saved in localStorage.

Today: use `todayISO()` from `@mock` (and `src/dates.ts` for form defaults), never `workspace.today` or a fixed date. In API mode it is the real date in India, as the server counts days; in mock mode it stays 8 December 2026 so screenshots don't change.

## Routes
`/onboarding`, `/` (dashboard), `/events`, `/events/:id`, `/events/:id/programme` (print), `/tasks`, `/budget`, `/guests`, `/logistics`, `/checkin`, `/vendors`, `/vendors/:id`, `/documents`, `/inspiration`, `/shopping`, `/journey`, `/honeymoon`, `/decisions`, `/assistant`, `/members`, `/settings`, `/after`.
My space (tinted, private): `/challenge`, `/challenge/setup`, `/grooming`, `/goals`, `/journal`, `/vault`.

## Features (round 2)
- Look and copy: ivory and white, kasavu gold hairlines, sage, gothic arch line motif (empty states only; none behind the countdown), lilies, candle, a small cross used sparingly. Terms: Wedding Mass, banns, parish, minnu, manthrakodi, Madhuram Vaikkal. Playfair never italic.
- Scale: 16px base, 17px rows, larger headings, 44px minimum targets, 1480px max width. Checked at 1440 and 390.
- Hero: live countdown (days, hours, minutes, seconds, 1s tick against the real clock to `weddingDateTime`, derived from the Function marked as The wedding); after the date it reads "Married · N days ago", and while The wedding is unmarked or undated it reads "Set your wedding date". The line below shows The wedding's date and venue. A function's page has "Mark as The wedding"; undated functions read "Date not fixed yet".
- Decisions, Grooming (routines, appointments, outfit plans with status), Goals and habits (cadence, dated 14-period history strip, goal period and dated milestones), Journal, Documents (upload to a folder, rename, delete, private/shared), Journey (memories with photos), Inspiration (boards and images): add, edit, delete everywhere.
- Forever Challenge: 60 days, Flexible default, mode help text; three locked mandatory rules (walk, sleep, water with a +250 ml stepper); custom rules added, renamed and removed in "Edit rules" mode; day squares open that day's log (editable today, "Not started" in the future); weekly photo slot per week (real file input, private); partner shows status only.
- Budget: opens as a dashboard (planned, committed, paid and left against the Target; by line, by part, by Source, lines running over, upcoming vendor payments), where picking a line, a part or a Source filters the rest. A part is the lines a Partner owns, named for the bride and the groom once they say who is who. The figures come from `src/budgetView.ts`. `/budget?view=sheet` is the sheet, with the Targets and Sources to edit.
- Budget sheet: Excel-like grid on the Sheets template. Row numbers, column letters, formula bar, frozen first column and header, arrow/Enter/Tab/Esc keyboard model, category rows with budget, items with multiple payments, subtotals, sticky grand total, add/hide/remove custom columns.
- Guests: edit drawer for every field (RSVP per guest event, accommodation, pickup mode with flight/train number, date, time), smart list summaries, add, delete with confirm, CSV import, and CSV export of the selected guests (made in the browser; cells a spreadsheet would run as a formula start with `'`). Logistics reads the same guest data.
- Tasks: opens on a board (`src/components/TaskBoard.tsx`) of To do, Doing and Done; List, By event and Calendar stay. Cards sort by due date, undated last; Done shows the latest five by `completedAt`, then all. Drag by mouse, by touch after a short hold (a swipe scrolls) or from the keyboard, or use the card's Move button. Let go outside the board, a card stays put. A move that can't be saved goes back and says so; one made just before leaving the page is still sent. A task added in a column or above the board takes on the active filters.
- Vendors: kanban with dnd-kit (pointer and keyboard), status select fallback in the card menu, add/edit/delete.
- Shopping: stages Ideas, Ordered, Trial, Alteration, Bought/ready. Pipeline with drag or buttons, separate Bought area, rentals strip (amber within 14 days), receipt, pickup and trial dates, photo, surprise items locked for the viewer.
- Honeymoon: destination undecided; research board (kind, link in a new tab, price, status, votes per partner, add/edit/delete), "Decide destination", editable day-by-day plan, packing lists, travel documents.
- Print programme is the Wedding Mass, from `runSheets.wedding`.

## Tests
`tests/smoke.py`: 93 checks in mock mode. Every route at 1440x900 and 390x844 with zero console or page errors, plus interaction checks (countdown tick, decisions CRUD, challenge rules/day log/weekly photo, guest edit reflected in list and logistics, vendor drag, budget keyboard editing, shopping flow with photo and rental, journey photo, honeymoon vote and decide, documents upload, no legacy names).
