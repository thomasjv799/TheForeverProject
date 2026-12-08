# Setting up Cloudflare and Google credentials

One script collects every credential the backend needs to deploy (issue #2). Run it yourself from the repo root:

```bash
./scripts/setup-credentials.sh
```

It needs `bash`, `curl`, `python3` (all on macOS already) and, for the last step, the GitHub CLI signed in (`gh auth status`).

## What it does

Nine short stages. Each one opens the right page, says what to click, and asks you to paste the value back. Secrets are typed hidden.

1. Cloudflare account ID
2. Your workers.dev subdomain, which gives the dev API address `https://forever-api-dev.<subdomain>.workers.dev`
3. Cloudflare API token with Workers Scripts, D1, Workers R2 Storage, Hyperdrive (all Edit), Account Settings (Read), and DNS and Workers Routes (Edit, all zones). The script checks the token with Cloudflare's token-verify endpoint, and sends it only to `api.cloudflare.com`.
4. An R2 bucket for Terraform state, which you create by hand (default name `forever-tfstate`)
5. R2 access keys for that bucket, so Terraform's S3 backend can use it
6. Google OAuth consent screen, with you and Helena as test users
7. Google OAuth client (Web application). The script prints the exact redirect URIs to paste.
8. Session secret (generated on your machine) and allowed origins (by default the three apps on `localhost:5173` to `5175`)
9. GitHub Actions secrets and variables. The script lists them and sets them only after you answer `y`.

Everything goes into `.env` at the repo root. Git ignores this file, and the script creates it readable only by you. `.env.example` lists every variable with a one-line description.

## Running it again

Re-running is safe. Each stage that already has a saved value shows it as saved and keeps it unless you answer `y` to "Replace it?". The session secret is kept too, because replacing it signs everyone out. Anything you skipped, such as the GitHub step, you can finish on a later run.

## Google redirect URIs

The callback paths and the dev Worker name live in one place, [`config/auth.json`](../config/auth.json). The backend should read them from there rather than repeat them.

| Purpose | Path |
|---|---|
| App sign-in with Google (#6); the contract (`docs/api/openapi.yaml`) serves `/auth/google/callback` under `/api/v1` | `/api/v1/auth/google/callback` |
| MCP connector sign-in, where the Worker is the OAuth server and Google is upstream (#20) | `/mcp/oauth/google/callback` |

Each path is registered twice: on the dev Worker (`https://forever-api-dev.<subdomain>.workers.dev`) and on local `wrangler dev` (`http://localhost:8787`). When the custom domain and prod arrive, add their URIs to the same Google client, or create a separate prod client.

## Where values go

| Variable | `.env` | GitHub |
|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | yes | secret |
| `CF_WORKERS_SUBDOMAIN` | yes | variable |
| `R2_TF_STATE_BUCKET` | yes | variable |
| `R2_TF_STATE_ACCESS_KEY_ID`, `R2_TF_STATE_SECRET_ACCESS_KEY` | yes | secret (map them to `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for Terraform's S3 backend; the endpoint is `https://<account_id>.r2.cloudflarestorage.com`) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | yes | secret |
| `SESSION_SECRET` | yes | secret |
| `ALLOWED_ORIGINS` | yes | no (local dev only for now) |

## Tests

```bash
python3 -m unittest discover -s scripts/tests
```

The tests use fake `curl`, `gh` and `open`, plus obviously fake values. They make no network calls and never touch your `.env` or your GitHub secrets.
