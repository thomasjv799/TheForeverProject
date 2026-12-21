"""The API on this machine, signed in, for the apps' API-mode smoke tests.

Running them against the dev Worker spends its daily Hyperdrive queries (one
smoke run is thousands of requests; a few runs used 89,000 of the 100,000 on
2026-12-17). This runs the same app (forever_api.main) on 127.0.0.1 over a
local Postgres instead, with a workspace and a session made without Google:

    cd backend && uv run python scripts/local_api.py [--port 8788]

It creates the database if it's missing (default: `forever_local` in the
tests' container, `docker start forever-test-pg`), migrates it, signs in the
local couple's first partner, then prints two lines and serves until stopped:

    FOREVER_API_URL=http://127.0.0.1:8788
    FOREVER_SESSION=<a session token>

The smoke tests start it themselves (shared/testing/local_api.py) with
--throwaway: a database and uploads folder of its own, named at random and
removed when it stops, so several smoke runs (one per worktree) can go at once.
Local runs only: it never touches a deployed database unless --database-url says so.
"""

import argparse
import asyncio
import datetime as dt
import os
import secrets
import shutil
import signal
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import asyncpg
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from forever_api import calendar, membership, sessions  # noqa: E402
from forever_api.google import GoogleIdentity  # noqa: E402
from forever_api.migrate import migrate  # noqa: E402

DEFAULT_DATABASE = "postgresql://postgres:test@127.0.0.1:55432/forever_local"
# The screens name members by the mock's short names (shared/data/apiBase.ts), so the
# local couple has the mock's partners; the tests sign in as the first.
PARTNERS = [
    GoogleIdentity(sub="local-thomas", email="thomas@forever.localhost", name="Thomas", avatar_url=None),
    GoogleIdentity(sub="local-helena", email="helena@forever.localhost", name="Helena", avatar_url=None),
]
# The screens default new tasks to the wedding, as on dev.
FUNCTIONS = [
    {"name": "Holy Matrimony", "subtitle": "Wedding Mass", "date": dt.date(2027, 1, 30), "time": "11:00",
     "venue": "St. Francis Assisi Church, Poonthoppu", "color": "#B08D57", "guestEvent": True},
    {"name": "Reception", "subtitle": "Lunch at Assisi Auditorium", "date": dt.date(2027, 1, 30), "time": "13:00",
     "venue": "Assisi Auditorium, Poonthoppu", "color": "#2F6F73", "guestEvent": True},
]


async def _ensure_database(url: str) -> None:
    parts = urlsplit(url)
    name = parts.path.lstrip("/")
    admin = urlunsplit(parts._replace(path="/postgres"))
    conn = await asyncpg.connect(admin)
    try:
        if not await conn.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", name):
            await conn.execute(f'CREATE DATABASE "{name}"')
    finally:
        await conn.close()


async def _drop_database(url: str) -> None:
    parts = urlsplit(url)
    conn = await asyncpg.connect(urlunsplit(parts._replace(path="/postgres")))
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{parts.path.lstrip("/")}" WITH (FORCE)')
    finally:
        await conn.close()


async def _prepare(url: str) -> str:
    """The database ready, the local partner signed in; their session token."""
    await _ensure_database(url)
    await migrate(url)
    conn = await asyncpg.connect(url)
    try:
        me, other = PARTNERS
        user_id = await membership.sign_in(conn, me)
        caller = await membership.caller_for(conn, user_id)
        assert caller is not None
        if await membership.other_partner(conn, caller) is None:
            await membership.create_invite(conn, caller, other.email, "partner", [], [], None)
            await membership.sign_in(conn, other)
        if not await calendar.list_functions(conn, caller):
            for fields in FUNCTIONS:
                await calendar.create_function(conn, caller, fields)
        return await sessions.start_session(conn, user_id, "local smoke tests")
    finally:
        await conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the API locally, signed in, for the smoke tests.")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--database-url", default=os.environ.get("LOCAL_DATABASE_URL", DEFAULT_DATABASE))
    parser.add_argument("--files-dir", default=str(ROOT / ".local-files"))
    parser.add_argument("--throwaway", action="store_true",
                        help="use a new database and uploads folder, removed on exit (ignores --database-url and --files-dir)")
    args = parser.parse_args()
    if args.throwaway:
        parts = urlsplit(args.database_url)
        args.database_url = urlunsplit(parts._replace(path=f"/forever_local_{secrets.token_hex(4)}"))
        args.files_dir = tempfile.mkdtemp(prefix="forever-local-files-")

    token = asyncio.run(_prepare(args.database_url))
    os.environ.update(DATABASE_URL=args.database_url, APP_VERSION="local", FILES_DIR=args.files_dir)
    Path(args.files_dir).mkdir(exist_ok=True)
    print(f"FOREVER_API_URL=http://127.0.0.1:{args.port}", flush=True)
    print(f"FOREVER_SESSION={token}", flush=True)

    from forever_api.main import app  # reads the environment set above

    # uvicorn shuts down on SIGTERM, then sends it again to this process; exit
    # normally on it, so the clean-up below runs instead of the default kill.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")
    finally:
        if args.throwaway:
            asyncio.run(_drop_database(args.database_url))
            shutil.rmtree(args.files_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
