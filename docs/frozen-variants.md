# Frozen variants: what bringing B or C back would take

Variant A (Editorial) is the production UI (#27, ADR 0005). Variants B (Fluid) and C (Studio) were frozen on mock data on 21 Dec 2026 (#28), so #27's API changes only have to be made once.

## What "frozen" means

- Each app builds from its own pinned copy of the mock data and data layer in `apps/<variant>/src/pinned/`: `mock/` (from `shared/mock`), `data/` (the API adapters and `sync.ts`, from `shared/data`) and `api/` (the generated client and `schema.d.ts`, from `shared/api`). The `@mock`, `@data` and `@api` aliases point there. `openapi-fetch` is now a dependency of each app, and the `postinstall` that installed `shared/api` is gone.
- Nothing in either app imports from `shared/`. The first check in each `tests/smoke.py` fails if anything does.
- Mock-mode smoke tests run as before. API-mode smoke runs are retired: `SMOKE_DATA_SOURCE=api` exits. The API-mode code is still in the source, but it targets the pre-#27 API and nothing tests it.

## Bringing a variant back

1. Point `@mock`, `@data` and `@api` back at `shared/` (`vite.config.ts`, `tsconfig.json`, plus `server.fs.allow` for the repo root), delete `src/pinned/`, and drop `openapi-fetch` from the app's dependencies in favour of `shared/api`'s `postinstall`.
2. Fix the type errors that follow. Each item below causes some of them.
3. Bring the API-mode smoke flows back from git history (`tests/smoke.py` before #28) and update them for the changes below.
4. Remove the frozen notes from the variant's README and from `CLAUDE.md`.

## API changes from #27 to adopt

Each item lists where B and C read the old shape today. Paths are relative to each app's `src/`.

### Functions and The wedding

- The Workspace loses `church` and `receptionVenue`. Venues live only on Functions, and the Workspace references the Function that is **The wedding**.
- `weddingDateTime` is read-only, derived from The wedding, and null while The wedding is unset or undated. Function date and time may be null ("not fixed yet").
- The UI keeps a list of preset Function names. The API stores only names.
- B reads `church` in `pages/HomePage.tsx`, `pages/SettingsPages.tsx` and `pages/Onboarding.tsx`, and `weddingDateTime` in `countdown.tsx`. C reads `church` in `screens/Dashboard.tsx`, `screens/Onboarding.tsx` and `components/Countdown.tsx`, and `receptionVenue` in `screens/Logistics.tsx`. Both need a "Set your wedding date" state instead of a countdown.

### Sources

- A new **Source** resource per Workspace (name, position), seeded with Couple, Bride's family and Groom's family. Partners can add, rename and remove Sources. Removing a Source that is in use is refused with a problem the UI should explain.
- **Contribution** references a Source instead of a fixed enum, and its amount is optional. The budget sheet's payment Source column references a Source instead of holding free text.
- Coordinator scope follows the seeded family Source by identity, not by name.
- Server-computed totals add pledged against paid per Source.
- B: `store.ts`, `App.tsx` and `pages/BudgetPage.tsx` (contributions and the Source column). C: `store.ts`, `data/live.ts` and `screens/Budget.tsx`.

### Targets and personal budgets

- The Workspace gains a combined **Target** (nullable), read in `GET /budget` as `targets` and set with `PATCH /budget/targets`, not on `Workspace`. The planned amount per category stays `budget`.
- Budget categories gain an optional `ownerId` (a Partner). Owned categories are that partner's personal budget. Both partners see them, they count in every total, and Coordinators and Helpers can't see them.
- Each Partner has an optional personal Target. Totals are server-computed: planned against the combined Target, and per partner against their personal Target.
- Both budget screens need the Target, owned categories and the new totals.

### My space visibility (ADR 0006)

- Goals, habits and grooming items have a visibility of `visible` or `private`, replacing `summary`/`private`. New items default to `visible`, and existing items were migrated to `private`.
- The other Partner reads Visible items in full, read-only. Private items count in the partner's status without titles. The Journal is never returned to anyone but its owner, and Coordinators and Helpers get nothing from My space.
- The pinned `data/myspaceApi.ts` still maps `summary`. B's `pages/MySpacePages.tsx` and C's My space screens show the partner as counts only, so they need the read-only Visible view and a per-item Visible/Private control.

### Onboarding state

- The Workspace records when Onboarding was finished or skipped, and each Partner records when they finished their personal steps.
- The creating Partner has six steps: Functions and The wedding; dates, times and venues; budget (combined Target, template categories with planned amounts, personal Target); Sources and Contributions; invite partner (skippable); personal prep, where each pick becomes a Visible goal. The invited Partner has two steps: personal Target, then personal prep. Coordinators and Helpers get no Onboarding.
- Each step writes through the API as it is completed. The guest-count and registration-route steps are dropped.
- B's `pages/Onboarding.tsx` and C's `screens/Onboarding.tsx` are mock-only today and still ask about the church, guest count and registration route.

### The sign-in flow

- The app reads `/me` at start-up. Signed out, it shows a sign-in screen (Google, with a return path, plus a link to `/privacy`). Signed in without a Workspace, it shows the invite-only screen. Otherwise it shows the app. Sign out uses `POST /auth/signout`, and an expired session goes back to sign-in.
- Only emails on `WORKSPACE_CREATORS` can create a Workspace. Everyone else joins by Invite.
- The app is served from the API's Worker on the same origin (ADR 0005), so a returning variant would need its own route or would replace Variant A there. The Vite proxy with cookie injection is for local work only.
- In API mode, Inspiration and Life after the wedding are **Coming-soon modules** (Decisions has an API since #64), and the AI assistant, notifications and ⌘K search are hidden. C's command palette (`components/CommandPalette.tsx`) is central to its design, so it would need a decision of its own.
