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

The smoke tests start it themselves (shared/testing/local_api.py). Local runs
only: it never touches a deployed database unless --database-url says so.
"""

import argparse
import asyncio
import datetime as dt
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import asyncpg
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from forever_api import calendar, membership, myspace, sessions  # noqa: E402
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
        # The other partner's My space (#36): one goal she shows, one she keeps Private.
        helena = await membership.caller_for(conn, await membership.sign_in(conn, other))
        assert helena is not None
        if not await myspace.list_goals(conn, helena):
            await myspace.create_goal(conn, helena, {"title": "Swim twice a week", "period": "month", "current": 3, "target": 8, "unit": "sessions"})
            await myspace.create_goal(conn, helena, {"title": "Write my vows", "period": "month", "visibility": "private"})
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
    args = parser.parse_args()

    token = asyncio.run(_prepare(args.database_url))
    os.environ.update(DATABASE_URL=args.database_url, APP_VERSION="local", FILES_DIR=args.files_dir)
    Path(args.files_dir).mkdir(exist_ok=True)
    print(f"FOREVER_API_URL=http://127.0.0.1:{args.port}", flush=True)
    print(f"FOREVER_SESSION={token}", flush=True)

    from forever_api.main import app  # reads the environment set above

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
