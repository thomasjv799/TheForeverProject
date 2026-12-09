# 2. Worker secrets ship with each deploy, from GitHub secrets

- Status: **Accepted** (Thomas, 2026-12-09)
- Date: 2026-12-09
- Issue: #6 (spec #1)

## Context

Sign-in (#6) needs the Worker to hold `GOOGLE_CLIENT_SECRET` and a `SESSION_SECRET`. Spec #1 says Terraform owns "secrets wiring". However, the Cloudflare provider we pin (v5.30) has no standalone Worker-secret resource. In v5 a secret is a binding on a Worker version, and pywrangler creates those versions on every deploy from CI. If Terraform also managed versions, it would fight those deploys.

## Decision

- The **secrets** (`GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`) live in GitHub secrets.
  - CI's deploy step writes them to a temporary file (mode 600, deleted on exit).
  - It then runs `pywrangler deploy --secrets-file`, so they're uploaded together with the version being deployed.
- The **non-secret** values go as plain `--var`s, like `APP_VERSION`:
  - `GOOGLE_CLIENT_ID` (a GitHub secret only because #2 stored it there),
  - `GOOGLE_REDIRECT_URI` (a GitHub variable),
  - and `ALLOWED_ORIGINS` once the app has another origin.
- Terraform keeps the Worker shell, Hyperdrive and R2. It doesn't touch secrets.
- Locally and on the home server, the same names are environment variables (`backend/README.md`).

This departs from spec #1's "Terraform owns secrets wiring".

## Why

- **One deploy, one version.** `wrangler secret put` deploys a new version of its own, outside CI's health check.
- **Nothing to drift.** CI re-sends the secrets on every deploy, so rotating one is: change it in GitHub, then push.
- **One place for values.** GitHub already holds every other credential CI uses.

## Consequences

- **A missing secret fails the deploy.** CI refuses to deploy if any of the four values is unset, rather than shipping a Worker whose sign-in answers 503.
- **Deploys only add secrets.** A secret dropped from the file stays on the Worker until someone deletes it with `wrangler secret delete`.
- **Rotating `SESSION_SECRET` is cheap.** It only signs the ten-minute OAuth state cookie, so rotating it cancels sign-ins in progress and nothing else. Sessions are rows in Postgres.
- **Prod (#19) uses the same step** with prod's own GitHub environment secrets.
