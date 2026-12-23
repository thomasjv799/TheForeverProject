# The Forever Project

A private workspace where an engaged couple plan their wedding together and get ready for it individually. It is built around how weddings are planned in India: several functions, guests on two sides, family who help, money from more than one source, and amounts in lakhs.

<p align="center">
  <img src="docs/media/tour.webp" width="960" alt="A tour of the app: the countdown and calendar, the budget dashboard and sheet, dragging a task across the board, making a decision, adding a rule to the Forever Challenge, turning on email alerts, linking Slack, and three phone screens.">
  <br>
  <sub><a href="docs/media/tour.mp4?raw=true">Download the sharper video</a> (MP4, 4 MB, 74 seconds, no sound). The couple, their plans and their money are invented.</sub>
</p>

The app has two halves. Our space is shared: functions, tasks, budget, guests, vendors and the rest of the plan. My space belongs to each partner: their Forever Challenge, grooming, goals, habits and journal. Family and friends can be invited with a smaller view.

[Features](#what-it-does) · [Privacy](#who-sees-what) · [What needs keys](#what-works-without-keys) · [Run it locally](#run-it-locally) · [Architecture](#architecture) · [Deploy](#deploy) · [Status](#status)

## What it does

### Budget

The budget opens as a dashboard showing what is planned, committed, paid and left against your target. See it combined, or only the groom's or bride's part. Click a budget line, a part or a source of money and the other panels filter to match. Behind it is an editable sheet, with several payments per item and columns you can add, hide or remove.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/budget-dark.webp">
    <img src="docs/media/budget.webp" width="880" alt="Budget dashboard: planned, committed, paid and left against a target of 14.5 lakh, then each budget line, one marked over its plan, and the groom's, bride's and shared parts.">
  </picture>
</p>

### Tasks and decisions

Tasks open on a board with To do, Doing and Done, sorted by due date. Drag a card with a mouse, a finger or the keyboard, or use its Move button. List, by-event and calendar views are there too.

Decisions records what you are weighing, the options, what you chose, who decided and why. Each one can link to the vendor, function, task or budget line it is about.

<table>
  <tr>
    <td width="50%"><img src="docs/media/tasks.webp" alt="Tasks board with To do, Doing and Done columns. Cards show the function, due date, priority and owners."></td>
    <td width="50%"><img src="docs/media/decisions.webp" alt="Decisions page: one still open, choosing between two photographers, and earlier ones with the chosen option and the reason."></td>
  </tr>
  <tr>
    <td align="center"><sub>Tasks</sub></td>
    <td align="center"><sub>Decisions</sub></td>
  </tr>
</table>

### Guests and the Forever Challenge

Guests are kept by household, with an RSVP for each function, diet, rooms and pickups. You can import a CSV. Logistics (rooms and pickups) and check-in on the day use the same list.

The Forever Challenge is a daily routine for the run-up to the wedding, from 7 to 365 days long. Three rules are the same for everyone (a 30-minute walk, sleep by 11 PM and 2.5 litres of water) and you add your own.

<table>
  <tr>
    <td width="50%"><img src="docs/media/guests.webp" alt="Guest list with invited, confirmed, declined and pending totals, and each household's RSVP per function, room and pickup."></td>
    <td width="50%"><img src="docs/media/challenge.webp" alt="Forever Challenge on day 18 of 60: today's rules to tick off, and progress rings for both partners."></td>
  </tr>
  <tr>
    <td align="center"><sub>Guests</sub></td>
    <td align="center"><sub>Forever Challenge</sub></td>
  </tr>
</table>

### On a phone

<table>
  <tr>
    <td width="25%"><img src="docs/media/phone-home.webp" alt="Home on a phone: the countdown to the wedding above the calendar."></td>
    <td width="25%"><img src="docs/media/phone-budget.webp" alt="Budget on a phone: the groom's, bride's and shared parts, then the budget lines."></td>
    <td width="25%"><img src="docs/media/phone-tasks.webp" alt="Tasks on a phone: the To do column, with the next column showing at the edge."></td>
    <td width="25%"><img src="docs/media/phone-challenge-dark.webp" alt="Forever Challenge on a phone, in dark mode."></td>
  </tr>
</table>

### Alerts, Slack and Claude

Email alerts are one email a day, at about 8 AM India time, on days when something is coming up: a task, a vendor payment, a function or a shopping date. They are off until you turn them on, and you choose how many days ahead. A partner can add up to five other recipients by name and address. Each has to confirm first and can unsubscribe without signing in. Surprise gifts are never sent to them.

The Slack check-in asks about your Forever Challenge once a day in a direct message. You answer in your own words. A language model reads the answer, the server checks it and logs the day, and the bot tells you what it logged.

Claude can connect through the built-in [MCP server](docs/api/mcp.md) to read or update the plan: "what's due this week?", "log my day: walked, 500 ml more water". It acts as you, within your role and the permissions you tick. Deleting is off unless you allow it.

### Also in the app

Functions with run-sheets and a printable programme, vendors and their instalments, documents, shopping (including surprises hidden from your partner), a timeline of your story, honeymoon planning, and a private calendar link for Google or Apple Calendar.

## Who sees what

- In My space, each goal, habit and grooming item is either Visible to your partner, read-only, or Private. New ones start Visible. A Private item shows only as a number in your progress.
- Your partner sees how many challenge rules you finished today and your streak, but never the rules, notes, weight or photos.
- The journal is never shown to anyone else.
- Coordinators and helpers see none of My space. A coordinator gets the guests and functions you assign; a helper gets their own tasks.

The server enforces this. The full table is in [`docs/access.md`](docs/access.md).

## What works without keys

The demo needs no account or keys. It runs in the browser on sample data and keeps your edits there. Emails, Slack messages and Claude connections in it are pretend, and search, notifications, the AI assistant, Inspiration and Life after the wedding are design demos: the real app hides them or marks them "Soon".

A real deployment needs a Cloudflare account, a Postgres database and a Google OAuth client for sign-in. Two features need more, and stay off until you add it:

| Feature | Needs |
|---|---|
| Email alerts | A [Resend](https://resend.com) API key and a sender address on a domain verified there |
| Slack check-in | A Slack app and an [OpenRouter](https://openrouter.ai) key ([setup](docs/slack-check-in.md)) |

The MCP server needs no keys of its own.

## Run it locally

You need Node.js 22.

```bash
cd apps/variant-a-editorial
npm install
npm run dev        # http://localhost:5173
```

This is the demo: Joel & Tara's Kerala Christian wedding, on invented data from `shared/mock/`. "Reset demo data" in Members & settings clears your edits.

To run the same app on a real API and database on your machine, you also need [uv](https://docs.astral.sh/uv/) and Docker:

```bash
docker run -d --name forever-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=forever_test -p 55432:5432 postgres:17
```

Give Postgres a few seconds to start, then:

```bash
cd backend && uv run python scripts/local_api.py
```

It prints `FOREVER_API_URL` and `FOREVER_SESSION`. Put both lines in `apps/variant-a-editorial/.env.local` (git-ignored), then run `VITE_DATA_SOURCE=api npm run dev` there. The [app's README](apps/variant-a-editorial/README.md) covers its routes and API mode.

### The other two designs

The product was designed three ways before Variant A was chosen on 21 December 2026. The other two still run, frozen on mock data (#28). Each builds from its own pinned copy of the mock and data layer in `src/pinned/`, and [`docs/frozen-variants.md`](docs/frozen-variants.md) lists what bringing either back would take.

| App | Feel | Run |
|---|---|---|
| `apps/variant-a-editorial` | The production UI. Editorial magazine: Playfair Display and Inter, calendar-first home | `cd apps/variant-a-editorial && npm install && npm run dev` |
| `apps/variant-b-fluid` | Apple-style: springs, draggable sheets, swipe actions, translucent materials | `cd apps/variant-b-fluid && npm install && npm run dev` |
| `apps/variant-c-studio` | Power-user studio: ⌘K palette, keyboard shortcuts, three dashboard layouts, a seating plan | `cd apps/variant-c-studio && npm install && npm run dev` |

## Architecture

```mermaid
flowchart LR
  app["Variant A<br>React, Vite, TypeScript"] -->|/api/v1| api
  claude["Claude, other MCP clients"] -->|/mcp| api
  slack["Slack"] -->|check-in answers| api
  subgraph worker["One Cloudflare Worker"]
    api["FastAPI, in Python"]
  end
  api --> pg[("Postgres on Neon,<br>through Hyperdrive")]
  api --> r2[("R2: uploads<br>and nightly backups")]
  api --> mail["Resend: alerts"]
  api --> llm["OpenRouter: reads<br>check-in answers"]
```

One Worker serves the built app at `/` and the API at `/api/v1`, on one origin ([ADR 0005](docs/adr/0005-variant-a-served-from-the-api-worker.md)). Its crons send the alerts and check-in questions and write the nightly backup.

The API contract comes first. [`docs/openapi.yaml`](docs/openapi.yaml) defines every HTTP route, and the TypeScript client in `shared/api/` is generated from it. A UI uses only what the API defines, so new data goes into the contract before the app.

The HTTP routes and the MCP tools share one access module on the server. Infrastructure is Terraform, in `infra/cloudflare/`.

The reasons behind the main choices are in [`docs/adr/`](docs/adr/), and the project's vocabulary is in [`GLOSSARY.md`](GLOSSARY.md).

## Set up credentials

The backend needs a Cloudflare API token and account ID, an R2 bucket and key pair for Terraform state, a Neon Postgres database for dev, and a Google OAuth client. A guided script walks you through creating them, opens each page, and saves the values to `.env` (git-ignored). At the end it asks before saving them to the repo's GitHub Actions settings (seven secrets and the `TF_STATE_BUCKET` and `GOOGLE_REDIRECT_URI` variables), overwriting any with the same names:

```bash
./scripts/setup-credentials.sh
```

Re-run it any time; Enter keeps values already saved. `.env.example` lists the variables.

Set two more GitHub secrets yourself: `SESSION_SECRET` (a long random string, such as the output of `openssl rand -base64 32`), which the dev deploy requires, and `WORKSPACE_CREATORS`, the emails allowed to create a workspace. Without the second, nobody can. The keys for email alerts and Slack are in the [backend README](backend/README.md)'s table.

## Tests

| What | Run |
|---|---|
| Variant A, on mock data | In `apps/variant-a-editorial`: `python3 tests/smoke.py` |
| Variant A, on a local API | In `apps/variant-a-editorial`: `SMOKE_DATA_SOURCE=api python3 tests/smoke.py` |
| Variants B and C, mock data only | In the app's folder: `npm run build && python3 tests/smoke.py` |
| API | In `backend`: `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/forever_test uv run pytest` |
| API types | In `backend`: `uv run pyright` |
| API contract | At the root: `npm install && npm run lint:api` |
| Generated client is up to date | In `shared/api`: `npm ci && npm run check` |
| Setup and deploy scripts | `bash scripts/tests/test-setup-credentials.sh` and `bash scripts/tests/test-check-deploy.sh` |

The smoke tests use Playwright, visit every route at 1440×900 and 390×844, and try the main interactions. If your `python3` has no Playwright, use `uv run --no-project --with playwright==1.58.0 python tests/smoke.py`. The API tests and the API-mode smoke test need the Postgres container [above](#run-it-locally) (`docker start forever-test-pg` once it exists). The setup script's test runs with stubs, so it opens nothing and changes no secrets.

### Re-record the video and screenshots

`uv run scripts/record-demo.py` rebuilds everything in `docs/media/` from the demo. It needs ffmpeg and takes a few minutes. The notes at the top of the script explain how to redo one scene.

## Deploy

GitHub Actions ([`backend.yml`](.github/workflows/backend.yml)) tests every push. A push to `main` migrates the dev database and deploys the app and API to dev. A `v*` tag on a commit in `main` does the same for production:

```bash
git tag v1.4.0 origin/main      # the next version
git push origin v1.4.0
```

After each deploy, `scripts/check-deploy.sh` waits until the new commit is live and the app loads. CI only plans Terraform changes; you apply them with `infra/cloudflare/tf.sh dev apply`. Setting up production for the first time, with `scripts/setup-prod.sh`, and restoring a backup are covered in [`docs/prod-launch.md`](docs/prod-launch.md).

## How the repo is organised

```
README.md
CLAUDE.md                     context for continuing in Claude Code
GLOSSARY.md                   the words the project uses, and what they mean
apps/
  variant-a-editorial/        the production UI
  variant-b-fluid/            frozen on mock data
  variant-c-studio/           frozen on mock data
backend/                      FastAPI app, migrations, tests, Worker config
shared/
  api/                        TypeScript client generated from the contract
  data/                       adapters between the API and Variant A
  mock/                       the demo couple's data, types and formatters
  testing/                    starts a local API for the smoke tests
infra/cloudflare/             Terraform for dev and prod
scripts/                      credentials, prod setup, deploy check, demo recording
docs/
  API.md                      the API's principles and modules
  openapi.yaml                every route, request and response
  data-model.md               every stored entity
  access.md                   what each role may see and change
  adr/                        decisions and their reasons
  media/                      the video and screenshots above
  PLAN.md                     design tokens, feedback log, budget template, backlog
  original-spec.md            the first product and UI spec
design/                       the original design sources
```

### The design files

`design/` holds the Claude Design source of each variant, and each folder has a README. A and B also have a `canvas.json` (artboard layout). For Variant C, open `design/variant-c-claude-design/The_Forever_Project.html` to click through the prototype. The [live design canvas](https://claude.ai/artifact/DiGF9BfKRhyES3f55iQ5sg) has A and B.

The `*.dc.html` files are the exact source, one file per screen. The markup inside `<x-dc>` is plain HTML with inline styles. The `<script data-dc-script>` block holds the screen's sample data and interactions; `renderVals()` returns the values the template binds with `{{ }}`. They need the Claude Design viewer's `support.js`, so they won't render if you open them directly in a browser. Use them as a reference for colours, spacing, copy and interactions.

## Status

Variant A is live in production, on the API, for one couple. It is invite-only: only emails on the server's list can create a workspace, and everyone else joins by invitation.

The tasks board, budget dashboard, decisions, email alerts and Slack check-in arrived in v1.3.0. Inspiration and Life after the wedding are designed but not yet built on the API. Work is tracked in [GitHub issues](https://github.com/thomasjv799/TheForeverProject/issues).
