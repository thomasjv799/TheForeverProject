# Feasibility test: Python on Workers, D1 vs Postgres (#4)

Run 8–9 Dec 2026. The code lives on the `prototype/python-workers` branch (`prototype/worker`, `prototype/bench.py`, `infra/cloudflare/dev`) and is not merged. Decision (accepted): [ADR 0001](adr/0001-python-fastapi-and-postgres.md).

## Pass/fail criteria (set before measuring)

The spec keeps Python/FastAPI and Postgres unless one of these fails:

1. Health, Google sign-in, a database read and write, and an R2 upload all work on a deployed Python Worker.
2. A warm request costs no more than about 100 ms beyond the network round trip.
3. The database adds no more than about 50 ms per query from the Worker.
4. Any workaround needed is local to one module, not something that touches every route.

## Setup

- **Terraform** (`infra/cloudflare/dev`, state in the R2 bucket `forever-tfstate`) created the Worker `forever-api-dev`, a D1 database with location hint `apac`, the `forever-dev-files` R2 bucket and a Hyperdrive config with query caching off, from nothing in one apply. The Worker's code is deployed by `pywrangler`, not Terraform.
- **Worker:** FastAPI through `asgi.fetch`, compatibility date 2026-12-08, `asyncpg` for Postgres, workers-py 1.17.
- **Postgres:** Neon free tier, Singapore (`ap-southeast-1`), reached only through Hyperdrive. Caching is off so every read really reaches Postgres.
- **Measured** from a home connection in Kerala. The Worker ran in Cloudflare's Singapore location. Each route got 30 warm requests. The numbers are milliseconds.

## Results

| | Works? | Notes |
|---|---|---|
| Health | Yes | |
| Postgres read/write (Hyperdrive, asyncpg) | Yes | |
| D1 read/write | Yes | `.all()` already returns a Python dict; no `to_py()` needed. |
| R2 upload | Yes, with a workaround | See below. |
| Google sign-in | Yes | Full round trip with a real account: Google token exchange and userinfo via JS `fetch`, then a session row in Postgres and the `forever_session` cookie. |

| Route | Round trip p50 / p95 | Database time p50 / p95 |
|---|---|---|
| Health (baseline) | 302 / 1175 | n/a |
| D1 read | 287 / 1294 | 11 / 23 |
| D1 write | 289 / 449 | 11 / 26 |
| Postgres read | 320 / 1046 | 21 / 65 (connect 10 / 151) |
| Postgres write | 283 / 410 | 20 / 35 (connect 11 / 22) |
| R2 streamed upload, 1 MB | 1033 / 1622 | n/a |

- **Network dominates.** A trivial route takes about 300 ms from Kerala. Both databases add 10–20 ms on top, which nobody would notice.
- **Region matters more than the database.** With Neon first created in the US (`us-east-2`), every Postgres query took about 480 ms. Moving it to Singapore brought that down to 20 ms. Prod must keep Neon and D1 in the same region as each other.
- **Neon wake:** the free tier pauses after a few idle minutes. The first query after a pause took 0.4 s (Singapore) and 2.7 s (US). That's tolerable for a two-person app; a paid plan or a keep-warm cron would remove it.
- **Startup:** `pywrangler deploy` reported a Worker startup time of 1.9–5.4 s across five deploys. Python Workers load a memory snapshot rather than re-running imports, so a request to a new isolate costs less than that. The p95 of about 1.2 s on health, against a p50 of 300 ms, is most likely those cold isolates. I didn't measure cold requests separately, so treat this as a proxy.

## Problems and workarounds

1. **Uploads as Python bytes run out of CPU.** Handing a body read through FastAPI to `env.FILES.put()` fails with `CpuLimitExceeded` at about 200 KB, because the SDK's argument conversion checks every element. That happens both with `to_js(bytes)` and with plain `bytes`. **Workaround:** handle upload routes before FastAPI and pass the incoming request's body stream straight to R2 (`put(key, request.js_object.body)`). That worked up to 20 MB. It affects only the Files module (criterion 4), and streaming is the right design for uploads anyway.
2. **Cloudflare blocks Python's default user agent** (`Python-urllib`) with a 403 on `workers.dev`. This only matters for scripts calling the API, not for browsers.
3. **Right after a deploy or config change**, a few requests briefly failed: error 1042 on GETs, and Hyperdrive still pooling connections to the old database. It settled within a minute. CI should run its smoke test after a short wait.
4. **Terraform state contains the Neon password.** It's in the private R2 bucket. Keep that bucket's token scoped to that bucket.

## Verdict

Criteria 1–4 pass. **Python/FastAPI stays, and Postgres through Hyperdrive is the database**, as the spec preferred. See the ADR.

## Re-running

On the prototype branch: `infra/cloudflare/dev/tf.sh init && ./tf.sh apply`, then `uv run pywrangler deploy` in `prototype/worker`, `POST /proto/setup`, then `python3 prototype/bench.py`. `./tf.sh destroy` removes it all.
