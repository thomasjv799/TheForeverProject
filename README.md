# The Forever Project

*Everything before forever.*

A private shared workspace for an engaged couple in India to plan their wedding together, prepare individually, and later run their life together.

**Plan together. Prepare individually. Grow together.**

## Run the wireframes

Three clickable front-end wireframes for Thomas & Helena's Kerala Christian wedding (Holy Matrimony at St. Francis Assisi Church, Poonthoppu, 30 Jan 2027), one per UI variant, on mock data shaped like [`docs/API.md`](docs/API.md) (`shared/mock/` for Variant A, pinned copies for B and C). Variant A can also run on the API.

| App | Feel | Run |
|---|---|---|
| `apps/variant-a-editorial` | Editorial magazine: Playfair + Inter, page-turn transitions, calendar-first home, Sheets-style budget, printable Wedding Mass programme | `cd apps/variant-a-editorial && npm install && npm run dev` |
| `apps/variant-b-fluid` | Apple-style: springs, draggable sheets with momentum, swipe actions, long-press menus, split view, translucent materials | `cd apps/variant-b-fluid && npm install && npm run dev` |
| `apps/variant-c-studio` | Power-user studio: ⌘K palette, keyboard shortcuts, presence, toasts with Undo, 3 dashboard layouts, drag and drop, 3D rings and 3D reception-hall seating at Assisi Auditorium (React Three Fiber) | `cd apps/variant-c-studio && npm install && npm run dev` |

Variant A is the production UI: in production the API's Worker serves it (ADR 0005). Variants B and C are frozen on mock data (#28). Each builds from its own pinned copy of the mock and data layer in `src/pinned/`, and [`docs/frozen-variants.md`](docs/frozen-variants.md) lists what bringing either back would take.

Each app covers all 20 screens in the spec on desktop and mobile, in light and dark, and has a Playwright smoke test (`python3 tests/smoke.py` after `npm run build`) that visits every route at 1440×900 and 390×844 and exercises the key interactions. Edits are kept in the browser (localStorage). Each app's README lists its routes and unique features.

## Set up credentials (backend)

The backend needs a Cloudflare API token and account ID, an R2 bucket and key pair for Terraform state, a Neon Postgres database for dev, and a Google OAuth client. A guided script walks you through creating them, opens each page, and saves the values to `.env` (git-ignored). At the end it asks before saving them to the repo's GitHub Actions settings (seven secrets and the `TF_STATE_BUCKET` and `GOOGLE_REDIRECT_URI` variables), overwriting any with the same names:

```bash
./scripts/setup-credentials.sh
```

Re-run it any time; Enter keeps values already saved. `.env.example` lists every variable. Its test runs with stubs, so it opens nothing and changes no secrets: `bash scripts/tests/test-setup-credentials.sh`.

## Status

Design phase. High-fidelity UI mockups exist for most core screens; several modules are still empty states. See [`docs/PLAN.md`](docs/PLAN.md) for what's done, the feedback applied so far, and what's next.

- Live design canvas (Claude Design): https://claude.ai/artifact/DiGF9BfKRhyES3f55iQ5sg
- Original product/UI spec: [`docs/original-spec.md`](docs/original-spec.md)

## How the repo is organised

One product, one shared API, several UI variants. A variant reads and writes data only through the API in [`docs/API.md`](docs/API.md); only the presentation differs. Variant A was chosen as the final design (21 Dec 2026). B and C are frozen on mock data and no longer follow the API.

```
README.md
CLAUDE.md                     context for continuing in Claude Code
shared/mock/                  mock data, types and formatters Variant A imports (same shapes as docs/API.md; B and C use pinned copies)
apps/                         the three clickable wireframes (React + Vite + TypeScript)
docs/
  API.md                      shared data model and endpoints (draft), the contract every UI uses
  PLAN.md                     status, design tokens, feedback log, budget template, backlog
  original-spec.md            the master prompt + per-screen spec
design/
  variant-a-editorial/        Variant A: Playfair + Inter, editorial look, all screens
  variant-b-fluid/            Variant B: Apple-style fluid UI, springs and materials (frozen)
  variant-c-claude-design/    Variant C: a full clickable prototype (open The_Forever_Project.html)
```

Each variant folder has a README; A and B also hold a `canvas.json` (artboard layout).

### About the `*.dc.html` files

These files are the exact source of the Claude Design canvas: one file per screen. The markup inside `<x-dc>` is plain HTML with inline styles. The `<script data-dc-script>` block holds the screen's sample data and interactions; `renderVals()` returns the values the template binds with `{{ }}`.

They render inside the Claude Design viewer (they load its `support.js` runtime), so opening them directly in a browser won't work. Treat them as a precise reference for colours, spacing, copy, sample data and interactions when building each UI.
