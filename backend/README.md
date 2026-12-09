# Backend

FastAPI on Cloudflare Python Workers, Postgres through Hyperdrive ([ADR 0001](../docs/adr/0001-python-fastapi-and-postgres.md)). The contract is [`docs/openapi.yaml`](../docs/openapi.yaml).

- `src/forever_api/`: the app. Plain Python, no Workers imports, so tests and a future home server run it unchanged.
- `src/worker.py`: the Workers entry point, the only Workers-specific file. It turns bindings into `Settings`.
- `migrations/`: forward-only SQL, applied by `python -m forever_api.migrate`.

Configuration comes only from the environment: `DATABASE_URL` and `APP_VERSION` for a plain process (`forever_api.main:app`), or the `HYPERDRIVE` binding and the `APP_VERSION` var on Workers.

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

## Deploying

GitHub Actions (`.github/workflows/backend.yml`) runs the tests and the Terraform plans on every push. On `main` it migrates the dev database, deploys with `pywrangler deploy --env dev`, and waits until `/api/v1/health` on dev reports the new commit.

Infrastructure is Terraform in `infra/cloudflare` (`dev`, `prod`, and a shared `modules/environment`), with state in the R2 bucket `forever-tfstate`. CI only plans; apply by hand:

```bash
infra/cloudflare/tf.sh dev init && infra/cloudflare/tf.sh dev apply
```

`tf.sh` reads credentials from the repo's `.env`, written by `scripts/setup-credentials.sh`.
