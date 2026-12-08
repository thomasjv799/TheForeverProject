#!/usr/bin/env bash
# Validate the API contract: lint the OpenAPI spec, bundle it, then run the
# consistency checks (access table, money, dates, privacy, mock parity).
# Usage: scripts/validate-contract.sh   (needs node/npx and python3)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REDOCLY="npx -y @redocly/cli@2.88.0"
SPEC="$ROOT/docs/api/openapi.yaml"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

echo "== lint"
(cd "$ROOT" && $REDOCLY lint "$SPEC" --config "$ROOT/redocly.yaml")
echo "== bundle"
(cd "$ROOT" && $REDOCLY bundle "$SPEC" --ext json -o "$OUT/openapi.json" >/dev/null)
echo "== contract checks"
python3 "$ROOT/scripts/check_contract.py" "$OUT/openapi.json" "$ROOT"
