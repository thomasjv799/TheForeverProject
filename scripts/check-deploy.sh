#!/usr/bin/env bash
# CI's post-deploy check (#19, #29): passes once the deployed Worker reports
# this commit as healthy and serves Variant A, and fails if it never does.
#
#   scripts/check-deploy.sh https://forever-api-dev.<account>.workers.dev "$GITHUB_SHA"
#
# Each attempt checks, on the same deploy:
#   - /api/v1/health reports the commit;
#   - / returns the app's page (index.html's root element), not the Worker's
#     old home page;
#   - a deep link (/guests), opened as a browser would, loads the app too;
#   - /privacy is still the Worker's privacy policy, not the app.
# Right after a deploy a few requests can fail or reach the old version
# (docs/feasibility-python-workers.md), so it retries: CHECK_ATTEMPTS times
# (default 36), CHECK_SLEEP seconds apart (default 5), about 3 minutes.

set -uo pipefail

url="${1:?usage: check-deploy.sh URL COMMIT}"
commit="${2:?usage: check-deploy.sh URL COMMIT}"
attempts="${CHECK_ATTEMPTS:-36}"
pause="${CHECK_SLEEP:-5}"
app_marker='<div id="root"></div>'

get() { # get PATH: the body, or nothing unless the answer is a 200
  curl -sS -f -A forever-ci --max-time 15 \
    -H 'Accept: text/html' -H 'Sec-Fetch-Mode: navigate' -H 'Sec-Fetch-Dest: document' \
    "$url$1" 2>/dev/null || true
}

for attempt in $(seq 1 "$attempts"); do
  health="$(curl -sS -A forever-ci --max-time 15 "$url/api/v1/health" 2>/dev/null || true)"
  home="$(get /)"
  deep_link="$(get /guests)"
  privacy="$(get /privacy)"
  problems=()
  [[ "$health" == "{\"status\":\"ok\",\"version\":\"$commit\"}" ]] || problems+=("health: $health")
  [[ "$home" == *"$app_marker"* ]] || problems+=("/ isn't the app")
  [[ "$deep_link" == *"$app_marker"* ]] || problems+=("/guests isn't the app")
  [[ "$privacy" == *"Privacy policy"* && "$privacy" != *"$app_marker"* ]] || problems+=("/privacy isn't the privacy policy")
  if [[ ${#problems[@]} -eq 0 ]]; then
    echo "attempt $attempt: $url reports $commit and serves the app"
    exit 0
  fi
  echo "attempt $attempt: $(IFS='; '; echo "${problems[*]}")"
  [[ "$attempt" -lt "$attempts" ]] && sleep "$pause"
done
echo "$url never reported $commit as healthy while serving the app" >&2
exit 1
