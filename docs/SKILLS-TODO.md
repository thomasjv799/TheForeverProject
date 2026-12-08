# Skills to use next (backend phase)

Which agent skills to run, in order, for the backend work. The backend plan itself is at the bottom of this file so a fresh session has everything it needs.

## Order

1. **`/setup-matt-pocock-skills`** (once, first)
   Points the other skills at GitHub issues for `thomasjv799/TheForeverProject` and sets where `GLOSSARY.md` and decision records (ADRs) live. `/to-spec`, `/to-tickets`, `/implement-spec` and `/code-review` expect it.

2. **`/grill-with-docs`** on the backend plan below
   Settles the open questions, records decisions as ADRs (Python/FastAPI, Workers, Terraform for infra with pywrangler for code, the database once chosen) and starts a glossary (function, household, My space, coordinator). Use it rather than `/grill-me` because we're in the repo.

3. **One-day test**
   - **`/research`** (background): which Postgres drivers and Google sign-in libraries actually run on Python Workers, checked against Cloudflare's docs.
   - **`/wizard`**: guided script for the steps only Thomas can do (Cloudflare API token, account ID, Google OAuth client), saved to `.env` and GitHub secrets.
   - **`/prototype`**: the test itself. Only its rules apply here (throwaway code on a `prototype/` branch); its two built-in modes are for state models and UI. Feed the result back into the grilling.

4. **`/to-spec`**, then **`/to-tickets`**
   Multi-session build, so: plan → spec → small vertical tickets (database, API and tests in each), each listing the tickets that block it.

5. **Build**
   - **`/implement`** per ticket for the foundation (auth, data-access layer, privacy rules), fresh context per ticket.
   - **`/implement-spec`** for Phase 3 modules (tasks, budget, guests, vendors, ...), which are mostly independent and can be built in parallel on one integration branch.
   - Both run **`/tdd`** and **`/code-review`**; **`/pr`** writes pull request text.

6. **Alongside, when those tickets come up**
   - **`/security-and-hardening`**: sign-in, partner privacy (never show one partner's private details to the other), file uploads.
   - **`/ci-cd-and-automation`**: GitHub Actions deploy.

7. **Afterwards**
   - **`/retro`** after the first few tickets, to turn repeated mistakes into checks.
   - **`/diagnosing-bugs`** for anything stubborn.

**Skip for now:** `/wayfinder` (the plan is already clear), `/triage` (for reports other people send), `/teach`, `/to-questionnaire`.

**Context tip:** start steps 2–4 in a fresh Claude Code session in the repo and keep that session unbroken from the grilling through `/to-tickets`.

---

## Backend plan (draft, for the grilling)

### Decisions so far
- **Hosting:** Cloudflare Workers first; home server (Linux) later.
- **Backend:** Python + FastAPI, if the one-day test confirms it runs well on Workers; otherwise TypeScript (Hono + Better Auth + Drizzle).
- **Frontends:** the three React/TypeScript apps in `apps/`, switched from mock data to the API.
- **Infrastructure:** Terraform creates Cloudflare resources; pywrangler uploads code from GitHub Actions.
- **Sign-in:** Google, with invites and roles (partner, coordinator, helper).
- **Files:** R2 in the cloud; MinIO at home.
- **Database:** decided by the test. Postgres everywhere (Hyperdrive on Workers) preferred; D1 everywhere as the fallback. Avoid D1 in the cloud plus Postgres at home (two dialects). Backups via point-in-time recovery plus a nightly export to R2, not a second live database.

### Phase 0: Contract
`docs/API.md` → `docs/openapi.yaml` and `docs/DATA_MODEL.md`; written privacy rules (who sees what; My space shows the partner status only).

### Phase 1: One-day test
`infra/cloudflare/` Terraform for `dev` (Worker, R2, D1, Hyperdrive → free Postgres). FastAPI Worker with health, Google sign-in, DB read/write, R2 upload. Measure cold starts and latency on D1 vs Postgres. Output: results note and the database decision.

### Phase 2: Foundation
`backend/` FastAPI app; data-access layer with migrations; sign-in, sessions, invites, role checks; privacy enforced in the API with pytest tests that must fail to read the other partner's private data; CI (tests on push, deploy `dev` on `main`, `prod` on tag).

### Phase 3: API modules (UI order)
Workspace/members/settings → Events and run-sheets → Tasks → Budget (Sheets template, user columns) → Guests, RSVPs, logistics → Vendors → Documents and shopping (uploads) → My space (private) → Our Journey and honeymoon.

### Phase 4: Connect the UIs
Generated TypeScript client in `shared/`; apps switch from mock to API behind a setting (mock mode kept); smoke tests become end-to-end tests against `dev`.

### Phase 5: Production hardening
Nightly DB export to R2 (scheduled Worker), point-in-time recovery, rate limiting, error logging, custom domain. Workers Paid ($5/month) from here.

### Phase 6: Home server (later)
`infra/homeserver/` with Terraform's Docker provider: FastAPI app, Postgres, MinIO, Cloudflare Tunnel. Same code, configured by environment variables; documented cloud → home data move.

### Needed from Thomas
Cloudflare API token and account ID, Google OAuth client ID and secret (before Phase 1); domain (Phase 5). Secrets never go in the repo.

### Open
- Database choice (the test decides).
- Whether coordinator and helper sign in from day one.
