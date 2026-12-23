"""API-mode smoke tests run against the API on this machine, not the dev Worker.

Each smoke run is thousands of requests, and on the dev Worker those spend the
account's daily Hyperdrive queries (100,000, shared by dev and prod). So in
API mode the apps' tests/smoke.py call use_local_api() first: it starts
backend/scripts/local_api.py on a free port with --throwaway (a database of its own in the local Postgres, dropped afterwards; Joel and
Tara as partners, signed in as Joel; the wedding and reception), points FOREVER_API_URL and FOREVER_SESSION at it for the
build and the preview proxy (the environment wins over .env.local), and stops
it when the test exits.

use_local_api(signed_out=True, app_origin=...) starts it with --signed-out:
FOREVER_SESSION is empty, so the preview proxy adds no session and passes the
browser's own cookies; "Continue with Google" signs in as Joel through a
local stand-in for Google and returns to app_origin. Add sign_in_as=EMAIL to
have the stand-in sign in someone else; an email with no invite gets no
workspace, which reaches the invite-only screen (#31).

use_local_api(fresh_workspace=True) starts it with --fresh-workspace: signed
in as Joel to a new, empty workspace (no Tara, no functions) whose
Onboarding is still to do (#37). Use it with a throwaway database, as here.

use_local_api(invited_partner=True) starts it with --invited-partner: the
local couple set up as usual, but signed in as Tara, who has just joined by
invite and whose personal steps of Onboarding are still to do (#39).

use_local_api(partner_names=['First', 'Second']) calls the two partners something
other than the demo couple's names, which the screens otherwise know them by.

SMOKE_API=remote keeps the old behaviour: the API that FOREVER_API_URL names
(the environment or .env.local), signed in with FOREVER_SESSION. Use it
sparingly, to check a deploy.

Needs uv and the tests' Postgres: docker start forever-test-pg.
"""

import atexit
import os
import signal
import socket
import subprocess
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / 'backend' / 'scripts' / 'local_api.py'


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def use_local_api(signed_out: bool = False, app_origin: str = 'http://127.0.0.1:4171', sign_in_as: str | None = None,
                  fresh_workspace: bool = False, invited_partner: bool = False, as_role: str | None = None, partner_names: list[str] | None = None) -> None:
    if os.environ.get('SMOKE_API') == 'remote':
        if signed_out or fresh_workspace or invited_partner or as_role or partner_names:
            raise SystemExit('The signed-out, fresh-workspace, invited-partner and role smoke tests need the local API (unset SMOKE_API).')
        print('API: the remote one FOREVER_API_URL names (SMOKE_API=remote)')
        return
    port = _free_port()
    extra = ['--signed-out', '--app-origin', app_origin] if signed_out else []
    if signed_out and sign_in_as:
        extra += ['--sign-in-as', sign_in_as]
    if fresh_workspace:
        extra.append('--fresh-workspace')
    if invited_partner:
        extra.append('--invited-partner')
    if as_role:
        extra += ['--as-role', as_role]
    if partner_names:
        extra += ['--partner-names', *partner_names]
    proc = subprocess.Popen(
        ['uv', 'run', '--project', str(REPO / 'backend'), 'python', str(SCRIPT), '--port', str(port), '--throwaway', *extra],
        stdout=subprocess.PIPE, text=True, start_new_session=True,
        # The backend's own environment, even when this test runs under another one.
        env={k: v for k, v in os.environ.items() if k != 'VIRTUAL_ENV'},
    )

    def stop() -> None:
        if proc.poll() is None:
            os.killpg(proc.pid, signal.SIGTERM)
            proc.wait(10)

    atexit.register(stop)
    found: dict[str, str] = {}
    assert proc.stdout is not None
    while len(found) < 2:
        line = proc.stdout.readline()
        if not line:
            raise SystemExit('The local API did not start (is its Postgres up? docker start forever-test-pg). '
                             'SMOKE_API=remote runs against FOREVER_API_URL instead.')
        key, _, value = line.strip().partition('=')
        if key in ('FOREVER_API_URL', 'FOREVER_SESSION'):
            found[key] = value
    end = time.time() + 30
    while time.time() < end:
        with socket.socket() as s:
            if s.connect_ex(('127.0.0.1', port)) == 0:
                break
        time.sleep(0.2)
    else:
        stop()
        raise SystemExit('The local API did not open its port.')
    os.environ.update(found)
    print(f'API: local, {found["FOREVER_API_URL"]} (SMOKE_API=remote for FOREVER_API_URL)')
