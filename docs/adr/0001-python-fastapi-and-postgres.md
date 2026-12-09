# 1. Backend in Python/FastAPI on Workers, with Postgres through Hyperdrive

- Status: **Accepted** (Thomas, 2026-12-09)
- Date: 2026-12-09
- Issue: #4 (spec #1)

## Context

The spec (#1) makes Python with FastAPI the default for the backend on Cloudflare Workers, with TypeScript (Hono, Better Auth, Drizzle) as the fallback if a one-day test found Python unsuitable. It also requires one SQL dialect everywhere. Postgres through Hyperdrive is preferred, so that the later home-server build can use plain Postgres. D1 everywhere (SQLite at home) is the fallback. Mixing the two is rejected.

The test is written up in [feasibility-python-workers.md](../feasibility-python-workers.md).

## Decision

1. **The backend stays in Python with FastAPI** on Python Workers, deployed with pywrangler.
2. **The database is Postgres**, reached through Hyperdrive with `asyncpg`. In the cloud it's Neon in Singapore (`ap-southeast-1`), for dev and prod. At home it will be plain Postgres.

## Why

- Everything the backend needs worked on a deployed Python Worker: health, Google sign-in (end to end, session stored in Postgres), Postgres and D1 read/write, and R2 upload.
- Postgres in the same region added about 20 ms per query against D1's 11 ms. Both are small next to a network round trip of about 300 ms from Kerala, so the database speed doesn't separate them. That leaves the spec's reason for preferring Postgres: the same database in the cloud and at home.
- The one real problem, Python bytes being too costly to pass to R2, is confined to uploads and is avoided by streaming, which uploads should do anyway.

## Consequences

- **Uploads stream.** File routes read the raw request body stream and hand it to R2 before or outside FastAPI's body handling. Handlers never hold a file as Python `bytes` and pass it to a binding.
- **Cold starts are slower than JavaScript.** Python Workers reported 2–5 s of startup at deploy, and occasional requests took about 1.2 s. That's fine for a family app; revisit if it becomes noticeable.
- **Neon free tier pauses when idle.** The first query after a pause takes about 0.4 s. A scheduled keep-warm or a paid plan can fix it later.
- **Region.** Neon, the D1 location hint (if D1 is ever used) and R2 stay in Asia-Pacific. A database in another region cost about 460 ms per query in the test.
- **Python Workers are still in open beta.** If a blocking change lands, the fallback is the TypeScript stack named in the spec, and FastAPI route logic would have to be rewritten. Keeping business logic in plain functions, away from Worker-specific code, keeps that cost down.
- **D1 isn't used.** The dev D1 database from the test can be removed with the prototype's Terraform.
