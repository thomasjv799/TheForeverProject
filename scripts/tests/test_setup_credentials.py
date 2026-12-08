"""Tests for scripts/setup-credentials.sh.

They load the wizard's functions without starting it (everything but the last
line), point ENV_FILE at a temp file and put fake `gh` and `curl` on PATH, so no
network call is made and no real secret is involved.

Run: python3 -m unittest discover -s scripts/tests
"""

import json
import re
import shutil
import subprocess
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "setup-credentials.sh"
EXAMPLE = ROOT / ".env.example"
CONFIG = ROOT / "config" / "auth.json"

FAKE_ACCOUNT_ID = "a" * 32
FAKE_TOKEN = "test-token-not-real-0000000000000000000000"


class WizardHarness(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.env_file = self.tmp / ".env"
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        self.log = self.tmp / "calls.log"
        # Everything but the last line (which starts the wizard). macOS ships
        # bash 3.2, where `source <(...)` doesn't work, so use a file.
        self.lib = self.tmp / "wizard-lib.sh"
        lines = SCRIPT.read_text().splitlines(keepends=True)
        start = [l for l in lines if l.startswith("run_wizard ")]
        assert start == ['run_wizard "$@"; exit\n'], "the wizard's start line has changed"
        self.lib.write_text("".join(l for l in lines if l not in start))

    def fake(self, name, body):
        path = self.bin / name
        path.write_text("#!/usr/bin/env bash\n" + textwrap.dedent(body))
        path.chmod(0o755)

    def bash(self, snippet, stdin=""):
        program = f'source "{self.lib}"\n{snippet}\n'
        env = {
            "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin",
            "HOME": str(self.tmp),
            "ENV_FILE": str(self.env_file),
            "CALL_LOG": str(self.log),
            "REPO_ROOT": str(ROOT),
        }
        return subprocess.run(
            ["bash", "-c", program],
            input=stdin,
            capture_output=True,
            text=True,
            env=env,
            cwd=self.tmp,
        )

    def ok(self, snippet, stdin=""):
        result = self.bash(snippet, stdin)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        return result.stdout


class Validation(WizardHarness):
    def check(self, fn, good, bad):
        for value in good:
            self.assertEqual(self.bash(f"{fn} '{value}'").returncode, 0, f"{fn} should accept {value!r}")
        for value in bad:
            self.assertNotEqual(self.bash(f"{fn} '{value}'").returncode, 0, f"{fn} should reject {value!r}")

    def test_account_id_is_32_hex(self):
        self.check("valid_account_id", [FAKE_ACCOUNT_ID, "0123456789abcdef" * 2],
                   ["", "a" * 31, "g" * 32, "a" * 33, "A" * 32 + " "])

    def test_cloudflare_token_has_no_spaces_and_some_length(self):
        self.check("valid_cf_token", [FAKE_TOKEN],
                   ["", "short", "has space in it but long enough to pass"])

    def test_workers_subdomain(self):
        self.check("valid_subdomain", ["thomas", "my-team-1"],
                   ["", "Thomas", "a.b", "-lead", "has space"])

    def test_subdomain_is_normalised_from_a_pasted_url(self):
        for pasted in ["thomas", "thomas.workers.dev", "https://thomas.workers.dev/", " Thomas.workers.dev "]:
            self.assertEqual(self.ok(f"normalise_subdomain '{pasted}'"), "thomas")

    def test_google_client_id(self):
        self.check("valid_google_client_id", ["123-abc.apps.googleusercontent.com"],
                   ["", "123-abc", "abc.apps.googleusercontent.com.evil"])

    def test_google_client_secret_prefix(self):
        self.check("valid_google_client_secret", ["GOCSPX-test-not-real"],
                   ["", "test-not-real", "GOCSPX-"])

    def test_bucket_name(self):
        self.check("valid_bucket_name", ["forever-tfstate", "abc"],
                   ["", "ab", "Upper", "under_score", "-lead", "a" * 64])

    def test_r2_keys(self):
        self.check("valid_r2_access_key_id", ["0" * 32], ["", "0" * 31, "z" * 32])
        self.check("valid_r2_secret", ["0" * 64], ["", "0" * 63, "z" * 64])


class RedirectUris(WizardHarness):
    def test_prints_dev_and_local_callbacks_from_the_shared_config(self):
        config = json.loads(CONFIG.read_text())
        worker = config["devWorkerName"]
        api_path = config["googleCallbacks"]["apiSignIn"]
        mcp_path = config["googleCallbacks"]["mcpOAuth"]
        out = self.ok("redirect_uris thomas").split()
        self.assertEqual(out, [
            f"https://{worker}.thomas.workers.dev{api_path}",
            f"https://{worker}.thomas.workers.dev{mcp_path}",
            f"http://localhost:8787{api_path}",
            f"http://localhost:8787{mcp_path}",
        ])

    def test_callback_paths_are_the_ones_later_tickets_build(self):
        config = json.loads(CONFIG.read_text())
        self.assertEqual(config["googleCallbacks"], {
            "apiSignIn": "/api/v1/auth/google/callback",
            "mcpOAuth": "/mcp/oauth/google/callback",
        })

    def test_default_allowed_origins_are_the_three_local_apps(self):
        self.assertEqual(self.ok("default_allowed_origins"),
                         "http://localhost:5173,http://localhost:5174,http://localhost:5175")


class CloudflareTokenCheck(WizardHarness):
    def fake_curl(self):
        # Records the URL and stdin; answers per FAKE_CF so tests can choose.
        self.fake("curl", """
            url="${@: -1}"
            printf 'ARGS %s\\n' "$*" >> "$CALL_LOG"
            printf 'STDIN %s\\n' "$(cat)" >> "$CALL_LOG"
            case "$FAKE_CF:$url" in
              user-ok:*/user/tokens/verify) echo '{"success":true,"result":{"status":"active"}}' ;;
              account-ok:*/accounts/*/tokens/verify) echo '{"success": true, "result": {"status": "active"}}' ;;
              *) echo '{"success":false,"errors":[{"code":1000,"message":"Invalid API Token"}]}' ;;
            esac
        """)

    def verify(self, mode):
        self.fake_curl()
        return self.bash(f"FAKE_CF={mode} cf_verify_token '{FAKE_TOKEN}' '{FAKE_ACCOUNT_ID}'")

    def test_active_user_token_passes(self):
        self.assertEqual(self.verify("user-ok").returncode, 0)

    def test_account_owned_token_passes_via_the_account_endpoint(self):
        self.assertEqual(self.verify("account-ok").returncode, 0)
        self.assertIn(f"/accounts/{FAKE_ACCOUNT_ID}/tokens/verify", self.log.read_text())

    def test_invalid_token_fails(self):
        self.assertNotEqual(self.verify("fail").returncode, 0)

    def test_token_goes_only_to_cloudflare_and_never_on_the_command_line(self):
        self.verify("fail")
        log = self.log.read_text()
        args = [l for l in log.splitlines() if l.startswith("ARGS")]
        self.assertTrue(args)
        for line in args:
            self.assertNotIn(FAKE_TOKEN, line)
            urls = re.findall(r"https?://[^\s]+", line)
            self.assertTrue(urls)
            for url in urls:
                self.assertTrue(url.startswith("https://api.cloudflare.com/client/v4/"), url)
        self.assertIn(f"Authorization: Bearer {FAKE_TOKEN}", log)


class EnvFile(WizardHarness):
    def test_values_round_trip_including_quotes(self):
        out = self.ok("""
            write_env A "it's \\"quoted\\" \\$x" >/dev/null
            write_env B plain >/dev/null
            printf '%s|%s' "$(_existing A)" "$(_existing B)"
        """)
        self.assertEqual(out, 'it\'s "quoted" $x|plain')

    def test_rewriting_a_key_replaces_it_and_keeps_other_lines(self):
        self.env_file.write_text("# kept comment\nOTHER='x'\nA='old'\n")
        self.ok("write_env A new >/dev/null")
        self.assertEqual(self.env_file.read_text(), "# kept comment\nOTHER='x'\nA='new'\n")

    def test_new_env_file_is_private(self):
        self.ok("write_env A v >/dev/null")
        self.assertEqual(self.env_file.stat().st_mode & 0o777, 0o600)

    def test_already_have_needs_every_key(self):
        self.env_file.write_text("A='1'\nB=''\n")
        self.assertEqual(self.bash("already_have A").returncode, 0)
        self.assertNotEqual(self.bash("already_have A B").returncode, 0)
        self.assertNotEqual(self.bash("already_have C").returncode, 0)


class SessionSecret(WizardHarness):
    def secret(self):
        return re.search(r"^SESSION_SECRET='(.*)'$", self.env_file.read_text(), re.M).group(1)

    def test_generated_locally_when_absent(self):
        self.ok("ensure_session_secret >/dev/null")
        first = self.secret()
        self.assertGreaterEqual(len(first), 43)
        self.env_file.unlink()
        self.ok("ensure_session_secret >/dev/null")
        self.assertNotEqual(self.secret(), first)

    def test_kept_on_rerun_unless_replace_is_chosen(self):
        self.env_file.write_text("SESSION_SECRET='existing-test-value'\n")
        self.ok("ensure_session_secret >/dev/null", stdin="\n")
        self.assertEqual(self.secret(), "existing-test-value")
        self.ok("ensure_session_secret >/dev/null", stdin="y\n")
        self.assertNotEqual(self.secret(), "existing-test-value")


class GithubSecrets(WizardHarness):
    def setUp(self):
        super().setUp()
        self.fake("gh", """
            [[ "$1 $2" == "auth status" ]] && exit 0
            [[ "$1 $2" == "repo view" ]] && { echo example/repo; exit 0; }
            printf 'gh %s <<%s>> repo=%s\\n' "$*" "$(cat)" "$GH_REPO" >> "$CALL_LOG"
        """)
        values = "\n".join(f"{k}='fake-{k.lower()}'" for k in GITHUB_SECRETS + GITHUB_VARIABLES)
        self.env_file.write_text(values + "\n")

    def calls(self):
        return self.log.read_text() if self.log.exists() else ""

    def test_nothing_is_sent_without_a_yes(self):
        self.ok("push_to_github >/dev/null", stdin="\n")
        self.assertEqual(self.calls(), "")

    def test_yes_sets_each_secret_with_the_value_on_stdin(self):
        self.ok("push_to_github >/dev/null", stdin="y\n")
        calls = self.calls()
        for name in GITHUB_SECRETS:
            self.assertIn(f"gh secret set {name} <<fake-{name.lower()}>> repo=example/repo", calls)
            self.assertNotIn(f"fake-{name.lower()} <<", calls)
        for name in GITHUB_VARIABLES:
            self.assertIn(f"gh variable set {name} --body fake-{name.lower()}", calls)


GITHUB_SECRETS = [
    "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID",
    "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "SESSION_SECRET",
    "R2_TF_STATE_ACCESS_KEY_ID", "R2_TF_STATE_SECRET_ACCESS_KEY",
]
GITHUB_VARIABLES = ["CF_WORKERS_SUBDOMAIN", "R2_TF_STATE_BUCKET"]


class WholeWizard(WizardHarness):
    """Runs every stage with scripted answers and fake open, curl and gh."""

    def setUp(self):
        super().setUp()
        # Whichever opener open_url finds first on this platform, log it the same way.
        for opener in ("open", "xdg-open", "wslview", "explorer.exe"):
            self.fake(opener, 'printf "open %s\\n" "$*" >> "$CALL_LOG"')
        self.fake("curl", """
            cat >/dev/null
            printf 'curl %s\\n' "${@: -1}" >> "$CALL_LOG"
            echo '{"success":true,"result":{"status":"active"}}'
        """)
        self.fake("gh", """
            [[ "$1 $2" == "auth status" ]] && exit 0
            [[ "$1 $2" == "repo view" ]] && { echo example/repo; exit 0; }
            printf 'gh %s %s %s\\n' "$1" "$2" "$3" >> "$CALL_LOG"
        """)

    def run_wizard(self, answers):
        return self.bash('run_wizard', stdin="\n".join(answers) + "\n")

    def first_run(self):
        return self.run_wizard([
            "",                                    # banner
            FAKE_ACCOUNT_ID, "",                   # 1 account ID
            "https://thomas.workers.dev", "",      # 2 subdomain
            FAKE_TOKEN, "",                        # 3 API token
            "forever-tfstate", "",                 # 4 bucket
            "0" * 32, "0" * 64, "",                # 5 R2 keys
            "",                                    # 6 consent screen
            "123-abc.apps.googleusercontent.com", "GOCSPX-test-not-real", "",  # 7 client
            "", "",                                # 8 origins (keep default), pause
            "y", "",                               # 9 GitHub
        ])

    def test_first_run_fills_env_and_github(self):
        result = self.first_run()
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout[-2000:])
        env = self.env_file.read_text()
        for key in RepoFiles().example():
            self.assertRegex(env, rf"(?m)^{key}='.+'$")
        self.assertIn("CF_WORKERS_SUBDOMAIN='thomas'", env)
        self.assertIn("https://forever-api-dev.thomas.workers.dev/mcp/oauth/google/callback", result.stdout)
        calls = self.log.read_text()
        for name in GITHUB_SECRETS:
            self.assertIn(f"gh secret set {name}", calls)
        self.assertIn("open https://dash.cloudflare.com/profile/api-tokens", calls)
        self.assertIn("open https://console.cloud.google.com/auth/clients", calls)
        self.assertNotIn(FAKE_TOKEN, calls)

    def test_rerun_with_enter_everywhere_keeps_everything(self):
        self.assertEqual(self.first_run().returncode, 0)
        before = self.env_file.read_text()
        self.log.unlink()
        result = self.run_wizard([
            "",          # banner
            "", "",      # 1 keep, pause
            "", "",      # 2
            "", "",      # 3
            "", "",      # 4
            "", "",      # 5
                         # 6 skipped: client already saved
            "", "",      # 7
            "", "", "",  # 8 keep session secret, keep origins, pause
            "", "",      # 9 decline GitHub, pause
        ])
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout[-2000:])
        self.assertEqual(self.env_file.read_text(), before)
        self.assertNotIn("gh secret", self.log.read_text() if self.log.exists() else "")


class RepoFiles(unittest.TestCase):
    def written_keys(self):
        # Real calls pass a quoted value; the library's own comments don't.
        return set(re.findall(r'write_env ([A-Z][A-Z0-9_]*) "', SCRIPT.read_text()))

    def example(self):
        lines = EXAMPLE.read_text().splitlines()
        keys = {}
        for i, line in enumerate(lines):
            if re.match(r"^[A-Z0-9_]+=", line):
                key, value = line.split("=", 1)
                keys[key] = (value, lines[i - 1] if i else "")
        return keys

    def test_env_is_ignored_and_example_is_not(self):
        def ignored(name):
            return subprocess.run(["git", "check-ignore", "-q", name], cwd=ROOT).returncode == 0
        self.assertTrue(ignored(".env"))
        self.assertTrue(ignored(".env.local"))
        self.assertFalse(ignored(".env.example"))

    def test_example_covers_what_the_wizard_writes_with_no_values(self):
        example = self.example()
        self.assertLessEqual(self.written_keys(), set(example))
        for key, (value, comment) in example.items():
            self.assertEqual(value, "", key)
            self.assertTrue(comment.startswith("# "), f"{key} needs a one-line comment above it")

    def test_github_names_are_all_written_by_the_wizard(self):
        script = SCRIPT.read_text()
        self.assertLessEqual(set(GITHUB_SECRETS + GITHUB_VARIABLES), self.written_keys())
        self.assertEqual(set(re.findall(r"^GITHUB_SECRETS=\(([^)]*)\)", script, re.M)[0].split()),
                         set(GITHUB_SECRETS))
        self.assertEqual(set(re.findall(r"^GITHUB_VARIABLES=\(([^)]*)\)", script, re.M)[0].split()),
                         set(GITHUB_VARIABLES))


if __name__ == "__main__":
    unittest.main()
