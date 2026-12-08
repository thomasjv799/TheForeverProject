#!/bin/bash
# Runs scripts/setup-credentials.sh end to end with fake answers, and with
# `open`, `gh` and `curl` replaced by stubs, so nothing opens a browser, calls
# Cloudflare or touches the real GitHub secrets. Uses /bin/bash on purpose:
# that's the bash 3.2 macOS gives `#!/usr/bin/env bash` by default.
#
#   bash scripts/tests/test-setup-credentials.sh

set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WIZARD="$ROOT/scripts/setup-credentials.sh"
FAILS=0

pass() { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; FAILS=$((FAILS + 1)); }
check() { if eval "$2"; then pass "$1"; else fail "$1"; fi; }

# make_stubs DIR: fake open/gh/curl that log what they were asked to do.
make_stubs() {
  local d="$1"; mkdir -p "$d/bin"
  cat > "$d/bin/open" <<EOF
#!/bin/bash
echo "\$*" >> "$d/opened.log"
EOF
  cat > "$d/bin/gh" <<EOF
#!/bin/bash
case "\$1 \$2" in
  "auth status") exit 0 ;;
  "secret set") printf '%s=%s\n' "\$3" "\$(cat)" >> "$d/secrets.log" ;;
  "variable set") printf '%s=%s\n' "\$3" "\$5" >> "$d/vars.log" ;;
  *) echo "unexpected gh \$*" >> "$d/unexpected.log"; exit 1 ;;
esac
EOF
  # The token is sent as a header on stdin (-H @-) so it never shows in `ps`.
  cat > "$d/bin/curl" <<EOF
#!/bin/bash
hdr=\$(cat)
echo "\$hdr" >> "$d/curl-headers.log"
url="\${@: -1}"
case "\$url" in
  */user/tokens/verify)
    if [[ "\$hdr" == *"Bearer bad-token"* ]]; then
      echo '{"success":false,"errors":[{"code":1000,"message":"Invalid API Token"}]}'
    else
      echo '{"result":{"id":"t1","status":"active"},"success":true,"errors":[],"messages":[]}'
    fi ;;
  */workers/subdomain)
    if [ -e "$d/no-subdomain" ]; then echo '{"result":null,"success":false,"errors":[{"code":10007}]}'
    else echo '{"result":{"subdomain":"thomasv"},"success":true,"errors":[]}'; fi ;;
  *) echo "unexpected curl \$url" >> "$d/unexpected.log"; exit 22 ;;
esac
EOF
  chmod +x "$d/bin/"*
}

# run_wizard DIR ANSWERS...: one answer per prompt, in order.
run_wizard() {
  local d="$1"; shift
  printf '%s\n' "$@" | (cd "$ROOT" && ENV_FILE="$d/.env" PATH="$d/bin:$PATH" /bin/bash "$WIZARD") > "$d/out.log" 2>&1
}

ACCOUNT=0123456789abcdef0123456789abcdef
CLIENT_ID=12345-abc.apps.googleusercontent.com
REDIRECT=https://forever-api-dev.thomasv.workers.dev/api/v1/auth/google/callback

echo "Happy path, with one bad token re-entered"
T=$(mktemp -d); make_stubs "$T"
#          banner  account   token      retry? token2     project consent audience redirect client id    secret       save?
run_wizard "$T"   ""      "$ACCOUNT" bad-token y   cf-token-1 ""      ""      ""       ""       "$CLIENT_ID" "g-secret-1" y
status=$?
check "wizard exits 0" "[ $status -eq 0 ]"
check ".env created with mode 600" "[ \"\$(stat -f %Lp '$T/.env')\" = 600 ]"
for kv in "CLOUDFLARE_ACCOUNT_ID='$ACCOUNT'" "CLOUDFLARE_API_TOKEN='cf-token-1'" \
          "CLOUDFLARE_WORKERS_SUBDOMAIN='thomasv'" "GOOGLE_REDIRECT_URI='$REDIRECT'" \
          "GOOGLE_CLIENT_ID='$CLIENT_ID'" "GOOGLE_CLIENT_SECRET='g-secret-1'"; do
  check ".env has $kv" "grep -qxF \"$kv\" '$T/.env'"
done
for kv in "CLOUDFLARE_API_TOKEN=cf-token-1" "CLOUDFLARE_ACCOUNT_ID=$ACCOUNT" \
          "GOOGLE_CLIENT_ID=$CLIENT_ID" "GOOGLE_CLIENT_SECRET=g-secret-1"; do
  check "GitHub secret $kv" "grep -qxF '$kv' '$T/secrets.log'"
done
check "GitHub variable GOOGLE_REDIRECT_URI" "grep -qxF 'GOOGLE_REDIRECT_URI=$REDIRECT' '$T/vars.log'"
check "bad token never saved" "! grep -q bad-token '$T/.env' '$T/secrets.log'"
check "token sent as a header, not an argument" "grep -q 'Authorization: Bearer cf-token-1' '$T/curl-headers.log'"
check "opened the Cloudflare token page" "grep -q 'dash.cloudflare.com/profile/api-tokens' '$T/opened.log'"
check "opened the Google client page" "grep -q 'console.cloud.google.com/auth/clients' '$T/opened.log'"
check "no unexpected stub calls" "[ ! -e '$T/unexpected.log' ]"
check "secrets never echoed" "! grep -q -e cf-token-1 -e g-secret-1 '$T/out.log'"

echo "Re-run keeps saved values on Enter, but refreshes a stale redirect"
sed -i '' "s#^GOOGLE_REDIRECT_URI=.*#GOOGLE_REDIRECT_URI='https://old.example.workers.dev/api/v1/auth/google/callback'#" "$T/.env"
#          banner  account token project consent audience redirect client secret save?
run_wizard "$T"   ""      ""      ""    ""      ""      ""       ""       ""     ""     n
check "token kept" "grep -qxF \"CLOUDFLARE_API_TOKEN='cf-token-1'\" '$T/.env'"
check "client secret kept" "grep -qxF \"GOOGLE_CLIENT_SECRET='g-secret-1'\" '$T/.env'"
check "declining skips GitHub secrets" "[ \$(wc -l < '$T/secrets.log') -eq 4 ]"
check "stale redirect replaced by the default" "grep -qxF \"GOOGLE_REDIRECT_URI='$REDIRECT'\" '$T/.env'"
rm -rf "$T"

echo "No workers.dev subdomain yet; redirect must use the contract's path"
T=$(mktemp -d); make_stubs "$T"; touch "$T/no-subdomain"
CUSTOM=https://api.example.com/api/v1/auth/google/callback
#          banner  account   token      subdomain project consent audience redirect (wrong path)            redirect   client id    secret save?
run_wizard "$T"   ""      "$ACCOUNT" cf-token-1 mysub    ""      ""      ""       https://api.example.com/cb "$CUSTOM" "$CLIENT_ID" s1     n
status=$?
check "wizard exits 0" "[ $status -eq 0 ]"
check "subdomain typed by hand is saved" "grep -qxF \"CLOUDFLARE_WORKERS_SUBDOMAIN='mysub'\" '$T/.env'"
check "opened Workers & Pages to set one up" "grep -q 'workers-and-pages' '$T/opened.log'"
check "redirect without the callback path rejected" "grep -q 'must end in /api/v1/auth/google/callback' '$T/out.log'"
check "custom redirect saved" "grep -qxF \"GOOGLE_REDIRECT_URI='$CUSTOM'\" '$T/.env'"
rm -rf "$T"

echo "Declining to re-enter a bad token stops without saving it"
T=$(mktemp -d); make_stubs "$T"
#          banner  account   token     retry?
run_wizard "$T"   ""      "$ACCOUNT" bad-token n
status=$?
check "wizard exits 1" "[ $status -eq 1 ]"
check "token not saved" "! grep -q CLOUDFLARE_API_TOKEN '$T/.env'"
rm -rf "$T"

echo ".env.example and .gitignore"
for key in CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN CLOUDFLARE_WORKERS_SUBDOMAIN \
           GOOGLE_REDIRECT_URI GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
  check ".env.example lists $key with no value" "grep -qx '$key=' '$ROOT/.env.example'"
  check "wizard writes $key" "grep -q 'write_env $key ' '$WIZARD'"
done
check ".env.example has no values" "[ -f '$ROOT/.env.example' ] && ! grep -qE '^[A-Z_]+=.+' '$ROOT/.env.example'"
check ".env is git-ignored" "git -C '$ROOT' check-ignore -q .env"
check ".env.dev is git-ignored" "git -C '$ROOT' check-ignore -q .env.dev"
check ".env.example is not git-ignored" "! git -C '$ROOT' check-ignore -q .env.example"

echo
if (( FAILS )); then echo "$FAILS check(s) failed"; exit 1; fi
echo "All checks passed"
