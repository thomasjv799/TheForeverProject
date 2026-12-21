#!/bin/bash
# Runs scripts/check-deploy.sh against a local stand-in for a deployed Worker,
# one per case, so CI's post-deploy check is known to fail when it should.
#
#   bash scripts/tests/test-check-deploy.sh

set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
CHECK="$ROOT/scripts/check-deploy.sh"
TMP=$(mktemp -d)
trap 'kill $SERVER 2>/dev/null; wait $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
FAILS=0
SHA=abc123
APP='<!doctype html><html><head><title>The Forever Project</title></head><body><div id="root"></div></body></html>'
PRIVACY='<!doctype html><title>Privacy policy</title><h1>Privacy policy</h1>'

# serve HEALTH_BODY HOME_BODY DEEP_LINK_BODY PRIVACY_BODY: a server on a free
# port answering /api/v1/health, /, /guests and /privacy with those bodies.
serve() {
  [ -n "${SERVER:-}" ] && kill "$SERVER" 2>/dev/null && wait "$SERVER" 2>/dev/null
  printf '%s' "$1" > "$TMP/health"; printf '%s' "$2" > "$TMP/home"
  printf '%s' "$3" > "$TMP/guests"; printf '%s' "$4" > "$TMP/privacy"
  rm -f "$TMP/port"
  python3 -I - "$TMP" <<'PY' &
import http.server, pathlib, sys
d = pathlib.Path(sys.argv[1])
files = {"/api/v1/health": "health", "/": "home", "/guests": "guests", "/privacy": "privacy"}
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = (d / files[self.path]).read_bytes() if self.path in files else b""
        self.send_response(200 if body else 404); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
s = http.server.HTTPServer(("127.0.0.1", 0), H)
(d / "port").write_text(str(s.server_port))
s.serve_forever()
PY
  SERVER=$!
  while [ ! -s "$TMP/port" ]; do sleep 0.1; done
  URL="http://127.0.0.1:$(cat "$TMP/port")"
}

expect() { # expect NAME WANT(0|1): run the check, compare its exit status
  if CHECK_ATTEMPTS=2 CHECK_SLEEP=0 bash "$CHECK" "$URL" "$SHA" > "$TMP/out" 2>&1; then got=0; else got=1; fi
  if [ "$got" = "$2" ]; then printf '  ok    %s\n' "$1"; else printf '  FAIL  %s\n' "$1"; cat "$TMP/out"; FAILS=$((FAILS + 1)); fi
}

HEALTHY="{\"status\":\"ok\",\"version\":\"$SHA\"}"

serve "$HEALTHY" "$APP" "$APP" "$PRIVACY"
expect "passes when health reports the commit and / serves the app" 0

serve '{"status":"ok","version":"old"}' "$APP" "$APP" "$PRIVACY"
expect "fails when health reports another commit" 1

serve "$HEALTHY" "" "$APP" "$PRIVACY"
expect "fails when / doesn't answer" 1

serve "$HEALTHY" '<h1>The Forever Project</h1><a href="/privacy">Privacy policy</a>' "$APP" "$PRIVACY"
expect "fails when / is the Worker's old home page, not the app" 1

serve "$HEALTHY" "$APP" "" "$PRIVACY"
expect "fails when a deep link doesn't load the app" 1

serve "$HEALTHY" "$APP" "$APP" "$APP"
expect "fails when /privacy is swallowed by the app" 1

[ "$FAILS" = 0 ] && echo "all passed" || { echo "$FAILS failed"; exit 1; }
