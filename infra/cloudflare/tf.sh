#!/usr/bin/env bash
# terraform for one environment, with credentials from the environment.
#
#   infra/cloudflare/tf.sh dev init | plan | apply | output | ...
#   infra/cloudflare/tf.sh prod validate
#
# Locally the variables come from the repo's .env (scripts/setup-credentials.sh);
# in CI from GitHub secrets. Nothing secret is written to disk or put in argv.
# Needs: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, TF_STATE_BUCKET,
# R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and <ENV>_POSTGRES_URL when that
# environment has a database (DEV_POSTGRES_URL, PROD_POSTGRES_URL).
set -euo pipefail

env_name="${1:?usage: tf.sh dev|prod <terraform command> [args]}"
shift
case "$env_name" in dev | prod) ;; *) echo "unknown environment: $env_name" >&2; exit 2 ;; esac

here="$(cd "$(dirname "$0")" && pwd)"
repo_env="$here/../../.env"
if [[ -f "$repo_env" ]]; then set -a; . "$repo_env"; set +a; fi

export AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID:-}" AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY:-}"
export TF_VAR_account_id="${CLOUDFLARE_ACCOUNT_ID:-}"

# <ENV>_POSTGRES_URL, if set, becomes the Hyperdrive origin.
url_var="$(echo "$env_name" | tr '[:lower:]' '[:upper:]')_POSTGRES_URL"
if [[ -n "${!url_var:-}" ]]; then
  eval "$(PG_URL="${!url_var}" python3 -I - <<'PY'
import json, os, shlex, urllib.parse as u
p = u.urlsplit(os.environ["PG_URL"])
pg = {"host": p.hostname, "port": p.port or 5432, "user": u.unquote(p.username or ""),
      "database": p.path.lstrip("/")}
print(f"export TF_VAR_postgres={shlex.quote(json.dumps(pg))}")
print(f"export TF_VAR_postgres_password={shlex.quote(u.unquote(p.password or ''))}")
PY
)"
fi

cd "$here/$env_name"
if [[ "${1:-}" == init ]]; then
  shift
  exec terraform init \
    -backend-config="bucket=${TF_STATE_BUCKET:?TF_STATE_BUCKET is not set}" \
    -backend-config="endpoints={s3=\"https://${CLOUDFLARE_ACCOUNT_ID:?}.r2.cloudflarestorage.com\"}" \
    "$@"
fi
exec terraform "$@"
