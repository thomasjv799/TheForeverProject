# Backend

FastAPI on Cloudflare Python Workers, Postgres through Hyperdrive ([ADR 0001](../docs/adr/0001-python-fastapi-and-postgres.md)). The contract is [`docs/openapi.yaml`](../docs/openapi.yaml).

- `src/forever_api/`: the app. Plain Python, no Workers imports, so tests and a future home server run it unchanged.
- `src/worker.py`: the Workers entry point, the only Workers-specific file. It turns bindings into `Settings`.
- `migrations/`: forward-only SQL, applied by `python -m forever_api.migrate`.

Configuration comes only from the environment, either as variables for a plain process (`forever_api.main:app`) or as Worker bindings. The names are the same in both places, except where the table says otherwise.

| Name | What it is | On Workers |
|---|---|---|
| `DATABASE_URL` | Postgres connection string | Replaced by the `HYPERDRIVE` binding |
| `APP_VERSION` | Version that `/health` reports | Var, set by CI to the commit SHA |
| `GOOGLE_CLIENT_ID` | OAuth client ID | Var, from CI |
| `GOOGLE_REDIRECT_URI` | `{origin}/api/v1/auth/google/callback`, exactly as registered with Google | Var, from CI |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret | Secret, from CI ([ADR 0002](../docs/adr/0002-worker-secrets-ship-with-each-deploy.md)) |
| `SESSION_SECRET` | Signs the ten-minute OAuth state cookie. Use any long random string, e.g. `openssl rand -base64 32`. | Secret, from CI |
| `WORKSPACE_CREATORS` | Comma-separated emails (matched without case) that may create a Workspace at their first sign-in (#31). Anyone else joins by invite or is told it's invite-only. Empty or unset: nobody can create one. In prod, only the creating partner's email. | Secret, from CI (`WORKSPACE_CREATORS` for dev, `PROD_WORKSPACE_CREATORS` for prod); always sent, so clearing the GitHub secret clears the Worker's list |
| `RESEND_API_KEY` | [Resend](https://resend.com) API key with sending access, for email alerts (#64). Without it, or without `ALERTS_FROM`, the app says alerts aren't set up and sends nothing. | Secret, from CI (`RESEND_API_KEY` for dev, `PROD_RESEND_API_KEY` for prod) |
| `ALERTS_FROM` | Who the alerts come from, e.g. `The Forever Project <alerts@example.com>`. Its domain must be verified in Resend. | Var, from CI (`ALERTS_FROM` for dev, `PROD_ALERTS_FROM` for prod) |
| `ALLOWED_ORIGINS` | Comma-separated list of other origins allowed to send POST, PATCH or DELETE. Optional; the API's own origin is always allowed. | Var, once the app needs one |
| `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `OPENROUTER_API_KEY` | The Slack check-in for the Forever Challenge (#64). Optional: without all three it's off, and the app says so. Setup: [docs/slack-check-in.md](../docs/slack-check-in.md). | Secrets, from CI (`PROD_*` for prod) |
| `OPENROUTER_MODEL` | The model that reads the answers. Optional; the default is `DEFAULT_CHECKIN_MODEL` in `config.py`. | Var, from CI (`PROD_OPENROUTER_MODEL` for prod) |
| `FILES_DIR` | Local runs only: a directory to keep uploaded files in. Without it, file routes answer 503. The Worker uses the `FILES` R2 binding instead. | Not on Workers |
| `BACKUPS` | Where the nightly cron writes `forever-YYYY-MM-DD.json` (`forever_api.backup`) | R2 binding only |
| `SIGN_IN_LIMIT`, `WRITE_LIMIT` | Requests a minute per client IP for sign-in and for writes; over it, 429 (`forever_api.ratelimit`) | Rate-limit bindings only; a plain process has no limits |
| `MCP_LIMIT` | Calls a minute per MCP connection to `/mcp` (#20, [docs/api/mcp.md](../docs/api/mcp.md)) | Rate-limit binding only |
| `MCP_IP_LIMIT` | Calls a minute per client IP to `/mcp`, counted before the token is looked up (#19) | Rate-limit binding only |
| `FEED_LIMIT` | Calendar-feed fetches a minute per client IP (`/api/v1/calendar/feed/{token}.ics`), counted before the token is looked up (#22) | Rate-limit binding only |

Unexpected errors answer 500 `/problems/internal` and log one JSON line (event, method, path, `cf-ray`, error type, stack; never cookies, bodies or error messages). On Workers, `observability` sends these to Workers Logs (`npx wrangler tail forever-api-dev`).

The MCP server (`/mcp`, its OAuth routes under `/oauth` and `/.well-known`, and upload links under `/upload`) runs in the same app and needs no other settings. See [docs/api/mcp.md](../docs/api/mcp.md).

Sign-in answers 503 until the Google values and `SESSION_SECRET` are all set. Sessions are rows in Postgres, and the `forever_session` cookie holds only a random token, never anything signed.

Email alerts go out from the hourly cron at 08:00 in India (`forever_api.alerts`): one email to each member who turned them on and has something due, and one to each person a Partner added who confirmed (`forever_api.alert_recipients`). The other hours return without a query. `alert_email_failed` in the logs means one address's email didn't go; what was in it is tried again the next morning, except dates that have passed by then. `alert_confirmation_failed` means the email asking someone to confirm didn't go; the Partner can send it again. The links in these emails start with the origin of `GOOGLE_REDIRECT_URI`.

## Tests

The tests talk to a real Postgres and fail if `TEST_DATABASE_URL` isn't set:

```bash
docker run -d --name forever-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=forever_test -p 55432:5432 postgres:17
```

```bash
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/forever_test uv run pytest
```

```bash
uv run pyright
```

The apps' API-mode smoke tests run against this app on your machine, not dev: `uv run python scripts/local_api.py` migrates a local database (`forever_local` in the tests' container), signs in a local couple and serves on 127.0.0.1. The smoke tests start it themselves (`shared/testing/local_api.py`) with `--throwaway`, which gives each run its own database and uploads folder and removes them on exit, so several runs can go at once. With `--signed-out` it prints an empty `FOREVER_SESSION` and plays Google itself (a local consent page that signs in Thomas and returns to `--app-origin`), for the sign-in smoke tests.

## Deploying

GitHub Actions (`.github/workflows/backend.yml`) runs the tests and the Terraform plans on every push. On `main` it migrates the dev database, builds Variant A in API mode, deploys both with `pywrangler deploy --env dev`, and runs `scripts/check-deploy.sh` until `/api/v1/health` on dev reports the new commit and `/` serves the app. A `v*` tag of a commit on main does the same for prod (`--env prod`, `PROD_*` secrets). Variant A ships as the Worker's static assets (ADR 0005): `wrangler.jsonc`'s `assets` serves `apps/variant-a-editorial/dist` at `/`, falls back to its `index.html` for app routes, and sends only the API, MCP, OAuth, upload-link, well-known and `/privacy` paths to the Worker (`run_worker_first`; `tests/test_static_assets.py` keeps that list in step with the app's routes). Wrangler needs `dist/` to exist, so run `VITE_DATA_SOURCE=api npm run build` in `apps/variant-a-editorial` before `pywrangler dev` or a manual deploy. Setting prod up, and restoring a backup, are in [docs/prod-launch.md](../docs/prod-launch.md):

```bash
DATABASE_URL=postgresql://... PYTHONPATH=src uv run python -m forever_api.backup restore forever-2026-12-16.json
```

Infrastructure is Terraform in `infra/cloudflare` (`dev`, `prod`, and a shared `modules/environment`), with state in the R2 bucket `forever-tfstate`. CI only plans; apply by hand:

```bash
infra/cloudflare/tf.sh dev init && infra/cloudflare/tf.sh dev apply
```

`tf.sh` reads credentials from the repo's `.env`, written by `scripts/setup-credentials.sh`.
