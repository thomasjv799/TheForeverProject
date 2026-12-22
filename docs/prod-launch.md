# Production launch (#19)

What the code does, and the steps only Thomas can do (accounts, secrets,
`terraform apply`). Decided on 16 Dec 2026: prod serves the API only, stays on
`workers.dev` until there is a domain, and backs up nightly as JSON to R2.

## What is in the repo

| Criterion | How |
|---|---|
| Tagged release deploys to prod; own database and storage | `deploy-prod` in `.github/workflows/backend.yml` runs on a `v*` tag of a commit on main: migrates `PROD_POSTGRES_URL`, deploys `--env prod`, waits for `/api/v1/health` to report the commit. Prod has its own Neon database, Hyperdrive, `forever-prod-files` and `forever-prod-backups` buckets (`infra/cloudflare/prod`). |
| Custom domain over HTTPS | Terraform's `domain` variable (`{hostname, zone_id}`) adds a Workers custom domain; Cloudflare issues its certificate. **Waits for a domain.** |
| Nightly export, restore tested | The Worker's cron (`30 20 * * *`, 02:00 IST) writes `forever-YYYY-MM-DD.json` (every table except sessions) to the backups bucket; kept 30 days. Uploaded files' bytes (`forever-prod-files`) are not in it, only their records. `python -m forever_api.backup restore FILE` loads one into a new database; `tests/test_backup.py` round-trips a backup on every CI run. Point-in-time recovery is Neon's history retention (below). |
| Rate limiting on sign-in and writes | Workers rate-limit bindings (`wrangler.jsonc`): sign-in 20 requests/min per client IP (one sign-in is two requests, so about 10 sign-ins), writes 300/min per client IP (the IP, not the cookie, which a client could change each time). Over the limit: 429 `/problems/rate-limited` with `Retry-After: 60`. Cloudflare counts per data centre, so these limits slow abuse rather than cap it exactly. |
| Errors logged and visible | Unhandled errors return 500 `/problems/internal` and log a JSON line (method, path, `cf-ray`, error type, stack; never cookies, bodies or error messages, which can quote guests' details). Workers Logs is on for both environments: Cloudflare dashboard → Workers → forever-api-prod → Logs, or `npx wrangler tail forever-api-prod`. Backups log `backup_written` or `backup_failed`. |

## Before merging this change: dev

The dev Worker now binds a `forever-dev-backups` bucket, so it must exist
before main deploys:

```bash
infra/cloudflare/tf.sh dev plan
infra/cloudflare/tf.sh dev apply
```

## Steps for prod (once)

`scripts/setup-prod.sh` walks through steps 1–4 (it reuses the dev OAuth
client, publishes the consent screen and writes the Hyperdrive ID); the rest
wait on a nightly backup. Publishing needs a home page and privacy policy:
Variant A's sign-in screen is the home page at `/` (ADR 0005, #29), and the
Worker serves the privacy policy at `/privacy` (`forever_api/site_pages.py`).

1. **Neon prod database.** Create a project (Singapore, as dev), database
   `neondb`, unpooled. In Settings → Storage, set history retention (point-in-time
   restore) to the longest the plan allows. Copy its connection string.
2. **GitHub secrets** (repo → Settings → Secrets and variables → Actions):
   - Secrets: `PROD_POSTGRES_URL`, `PROD_GOOGLE_CLIENT_ID`,
     `PROD_GOOGLE_CLIENT_SECRET`, `PROD_SESSION_SECRET` (a new random value,
     e.g. `openssl rand -base64 32`; never dev's), and
     `PROD_WORKSPACE_CREATORS`: only your own Google email (#31). Only the
     emails on it can create a Workspace; your partner joins by the invite you
     send from the app, so they can't end up with a Workspace of their own by
     signing in first (ADR 0003). Unset, nobody can create one. Dev has its own
     list in the `WORKSPACE_CREATORS` secret.
   - Variable: `PROD_GOOGLE_REDIRECT_URI` =
     `https://forever-api-prod.thomasjvarghese49.workers.dev/api/v1/auth/google/callback`.
   - Optional features (#64), off while unset. Email alerts: the secret
     `PROD_RESEND_API_KEY` and the variable `PROD_ALERTS_FROM`
     (`backend/README.md`). The Slack check-in: `PROD_SLACK_BOT_TOKEN`,
     `PROD_SLACK_SIGNING_SECRET` and `PROD_OPENROUTER_API_KEY`
     (`docs/slack-check-in.md`).
   - Optionally add a `prod` environment with required reviewers, so a tag
     waits for your click.
3. **Google OAuth.** In Google Cloud → Credentials, add that redirect URI to
   the OAuth client (or make a prod client, and use its ID and secret above).
4. **Terraform.** Put `PROD_POSTGRES_URL` in the repo's `.env`, then:

   ```bash
   infra/cloudflare/tf.sh prod init
   infra/cloudflare/tf.sh prod apply
   infra/cloudflare/tf.sh prod output hyperdrive_id
   ```

   Paste the id over `PROD_HYPERDRIVE_ID` in `backend/wrangler.jsonc` and
   merge that to main (the prod deploy refuses to run with the placeholder).
5. **Check dev first.** So far the cron, rate limits and bucket expiry have
   only run locally. The morning after this deploys to dev, check that dev
   wrote a backup and logged it:

   ```bash
   npx wrangler r2 bucket info forever-dev-backups   # object_count goes up by one a night
   npx wrangler tail forever-api-dev   # or dashboard → Workers → forever-api-dev → Logs: backup_written
   ```

6. **First release.** Tag a commit on main and push the tag:

   ```bash
   git tag v1.0.0 origin/main
   git push origin v1.0.0
   ```

7. **Restore drill** (the next morning, once a backup exists):

   ```bash
   npx wrangler r2 object get forever-prod-backups/forever-YYYY-MM-DD.json --remote --file backup.json
   # A scratch Neon branch or local Postgres, migrated at the same release:
   DATABASE_URL=postgresql://... PYTHONPATH=backend/src python -m forever_api.migrate
   DATABASE_URL=postgresql://... PYTHONPATH=backend/src python -m forever_api.backup restore backup.json
   ```

   It prints the rows restored. Delete the scratch database afterwards.

## Later: a custom domain

Add the domain to Cloudflare, then set
`TF_VAR_domain='{"hostname":"api.example.com","zone_id":"..."}'` (in `.env`)
and `tf.sh prod apply`. Change `PROD_URL` in the workflow,
`PROD_GOOGLE_REDIRECT_URI` and the Google OAuth client to the new host.
