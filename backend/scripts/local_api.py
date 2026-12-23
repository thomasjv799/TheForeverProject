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

With --fresh-workspace the first partner signs in to a new, empty workspace
instead: no other partner, no functions, Onboarding still to do (#37).

With --invited-partner the local couple is set up as usual, except that the
second partner has only just joined by invite: the session is hers, and her
personal steps of Onboarding are still to do (#39).

With --signed-out it prints FOREVER_SESSION= (empty) instead, so the app
starts signed out, and "Continue with Google" works without Google: the
consent page is a local stand-in that signs in the local couple's first
partner and sends the browser back to --app-origin's callback. Add
--sign-in-as EMAIL to have the stand-in sign in someone else: an email with
no invite that isn't the first partner's gets no workspace, which is how the
smoke tests reach the invite-only screen (#31). Only the first partner is on
WORKSPACE_CREATORS here.

The smoke tests start it themselves (shared/testing/local_api.py) with
--throwaway: a database and uploads folder of its own, named at random and
removed when it stops, so several smoke runs (one per worktree) can go at once.
Local runs only: it never touches a deployed database unless --database-url says so.
"""

import argparse
import asyncio
import dataclasses
import datetime as dt
import json
import os
import re
import secrets
import shutil
import signal
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlencode, urlsplit, urlunsplit

import asyncpg
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from forever_api import budget, calendar, checkins, decisions, google, guests, journey, membership, myspace, sessions, shopping, slack, tasks, vendors  # noqa: E402
from forever_api.config import CheckinsConfig, GoogleConfig  # noqa: E402
from forever_api.google import GoogleIdentity  # noqa: E402
from forever_api.migrate import migrate  # noqa: E402

DEFAULT_DATABASE = "postgresql://postgres:test@127.0.0.1:55432/forever_local"
# The screens name members by the mock's short names (shared/data/apiBase.ts), so the
# local couple has the mock's partners; the tests sign in as the first.
PARTNERS = [
    GoogleIdentity(sub="local-joel", email="joel@forever.localhost", name="Joel", avatar_url=None),
    GoogleIdentity(sub="local-tara", email="tara@forever.localhost", name="Tara", avatar_url=None),
]
# Who `--as-role` invites and signs in. Their names aren't any of the mock's.
OTHERS = {
    "coordinator": GoogleIdentity(sub="local-rosamma", email="rosamma@forever.localhost", name="Rosamma", avatar_url=None),
    "helper": GoogleIdentity(sub="local-jobin", email="jobin@forever.localhost", name="Jobin", avatar_url=None),
}
# Only the first partner may create a workspace (#31), as in prod.
CREATORS = frozenset({PARTNERS[0].email})
# The screens default new tasks to the wedding, as on dev.
FUNCTIONS = [
    {"name": "Holy Matrimony", "subtitle": "Wedding Mass", "date": dt.date(2027, 2, 13), "time": "11:00",
     "venue": "St. Eulalia Church, Mayilkara", "color": "#B08D57", "guestEvent": True},
    {"name": "Reception", "subtitle": "Lunch at Nila Auditorium", "date": dt.date(2027, 2, 13), "time": "13:00",
     "venue": "Nila Auditorium, Mayilkara", "color": "#2F6F73", "guestEvent": True},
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


async def _join_as(conn: asyncpg.Connection, partner: membership.Caller, role: membership.Role) -> str:
    """Someone invited as `role` and signed in; their user id. The workspace first gets one of everything, named
    "Secret ..." where the role may not see it (docs/access.md): a coordinator has the bride's side and the first
    function, a helper one task."""
    first, second = (f["id"] for f in (await calendar.list_functions(conn, partner))[:2])
    await vendors.create_vendor(conn, partner, {"name": "Secret Caterers", "category": "Catering", "status": "booked", "functionIds": [first]})
    line = await budget.create_category(conn, partner, {"name": "Secret budget line", "budget": 90000})
    item = await budget.create_item(conn, partner, line["id"], {"name": "Secret item", "amount": 40000})
    assert item is not None
    # The bride's family has paid some of it; every other source is out of a bride's-side coordinator's sight.
    for source in await budget.list_sources(conn, partner):
        if source["side"] == "bride":
            await budget.create_payment(conn, partner, item["id"], {"spent": 25000, "sourceId": source["id"]})
        if source["side"] != "bride" or role == "helper":
            await budget.update_source(conn, partner, source["id"], {"name": f"Secret {source['name']}"})
    await shopping.create_item(conn, partner, {"title": "Secret saree", "list": "Gifts"})
    await journey.create_memory(conn, partner, {"title": "Secret first date", "date": "2023-05-14"})
    await decisions.create_decision(conn, partner, {"question": "Secret question?", "options": [{"label": "Secret option"}]})
    hers = "Illickal family" if role == "coordinator" else "Secret Illickal family"
    for name, side in ((hers, "bride"), ("Secret Perumbara family", "groom")):
        home = await guests.create_household(conn, partner, {"name": name, "side": side})
        await guests.create_guest(conn, partner, {"name": name, "householdId": home["id"], "headcount": 3, "rsvp": {first: "yes"}})
    invited = OTHERS[role]
    coordinates = role == "coordinator"
    await membership.create_invite(conn, partner, invited.email, role, ["bride"] if coordinates else [], [first] if coordinates else [], None)
    user_id = await membership.sign_in(conn, invited, CREATORS)
    joined = await membership.caller_for(conn, user_id)
    assert joined is not None
    due = dt.datetime.now(dt.UTC).date() + dt.timedelta(days=2)
    await tasks.create_task(conn, partner, {"title": "Seat the choir" if coordinates else "Secret choir task", "due": due, "functionId": first})
    await tasks.create_task(conn, partner, {"title": "Secret task", "due": due, "functionId": second})
    await tasks.create_task(conn, partner, {"title": "Collect the flowers", "due": due, "owners": [joined.member_id], "functionId": second if role == "helper" else first})
    return user_id


async def _prepare(url: str, fresh_workspace: bool = False, invited_partner: bool = False, as_role: membership.Role | None = None) -> str:
    """The database ready, the local partner signed in; their session token."""
    await _ensure_database(url)
    await migrate(url)
    conn = await asyncpg.connect(url)
    try:
        me, other = PARTNERS
        user_id = await membership.sign_in(conn, me, CREATORS)
        caller = await membership.caller_for(conn, user_id)
        assert caller is not None
        if fresh_workspace:
            return await sessions.start_session(conn, user_id, "local smoke tests")
        if await membership.other_partner(conn, caller) is None:
            await membership.create_invite(conn, caller, other.email, "partner", [], [], None)
            await membership.sign_in(conn, other, CREATORS)
        tara_user = await membership.sign_in(conn, other, CREATORS)
        tara = await membership.caller_for(conn, tara_user)
        assert tara is not None
        if not invited_partner:
            # She has been planning too: her personal steps are done (#39).
            await membership.finish_personal_onboarding(conn, tara)
        # The other partner's My space (#36): one goal she shows, one she keeps Private.
        if not invited_partner and not await myspace.list_goals(conn, tara):
            await myspace.create_goal(conn, tara, {"title": "Swim twice a week", "period": "month", "current": 3, "target": 8, "unit": "sessions"})
            await myspace.create_goal(conn, tara, {"title": "Write my vows", "period": "month", "visibility": "private"})
        if not await calendar.list_functions(conn, caller):
            for fields in FUNCTIONS:
                await calendar.create_function(conn, caller, fields)
        # The countdown counts down to The wedding (#33): the first function.
        if (await membership.workspace(conn, caller.workspace_id))["weddingFunctionId"] is None:
            listed = await calendar.list_functions(conn, caller)
            ceremony = next((f for f in listed if f["name"] == FUNCTIONS[0]["name"]), None)
            if ceremony is not None:
                await membership.mark_the_wedding(conn, caller.workspace_id, ceremony["id"])
        # The local couple is set up already: no Onboarding (#37).
        await membership.finish_onboarding(conn, caller.workspace_id, False)
        if as_role is not None:
            user_id = await _join_as(conn, caller, as_role)
        return await sessions.start_session(conn, tara_user if invited_partner else user_id, "local smoke tests")
    finally:
        await conn.close()


# The Slack check-in (#64), set up with no real Slack or language model behind it: the smoke tests sign
# events with this secret, and the "model" reads only an amount of water ("another 500 ml").
SLACK_SIGNING_SECRET = "local-signing-secret"


async def _fake_slack_and_model(_method: str, url: str, _headers, body: str | None):
    if url == slack.POST_MESSAGE_URL:
        return 200, {"ok": True}
    if url == checkins.MODEL_URL:
        said = re.search(r"another (\d+) ml", json.loads(json.loads(body or "{}")["messages"][1]["content"])["message"])
        read = {"understood": said is not None, "day": "unsaid", "rules": [], "weightKg": None, "note": None,
                "water": {"how": "add", "ml": int(said[1])} if said else {"how": "none", "ml": 0}}
        return 200, {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(read)}}]}
    return 404, {"error": "not_found"}


CONSENT_PATH = "/local-google/consent"


def _google_as(email: str):
    """Google's token and userinfo answers, always for this email (a partner's
    own account, or a stranger's)."""
    me = next((p for p in PARTNERS if p.email == email), None) or GoogleIdentity(
        sub=f"local-{email}", email=email, name=email.split("@")[0].title(), avatar_url=None
    )

    async def fetch_json(method: str, url: str, headers, body: str | None):
        if method == "POST" and url == google.TOKEN_URL:
            return 200, {"access_token": "local", "token_type": "Bearer"}
        if method == "GET" and url == google.USERINFO_URL:
            return 200, {"sub": me.sub, "email": me.email, "email_verified": True, "name": me.name}
        return 404, {"error": "not_found"}

    return fetch_json


def _signed_out_app(port: int, app_origin: str, email: str):
    """The app with sign-in on, Google played locally: the consent page
    agrees at once, as `email`, and returns to the app's callback with a code."""
    from fastapi import Request
    from fastapi.responses import RedirectResponse

    from forever_api.app import create_app
    from forever_api.config import from_environ

    google.AUTH_URL = f"http://127.0.0.1:{port}{CONSENT_PATH}"
    settings = dataclasses.replace(
        from_environ(os.environ),
        google=GoogleConfig("local", "local", f"{app_origin.rstrip('/')}/api/v1/auth/google/callback"),
        session_secret=secrets.token_urlsafe(32),
        fetch_json=_google_as(email),
    )
    app = create_app(lambda _request: settings)

    @app.get(CONSENT_PATH)
    async def consent(request: Request):
        q = request.query_params
        return RedirectResponse(f"{q['redirect_uri']}?{urlencode({'code': 'local', 'state': q['state']})}", 302)

    return app


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the API locally, signed in, for the smoke tests.")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--database-url", default=os.environ.get("LOCAL_DATABASE_URL", DEFAULT_DATABASE))
    parser.add_argument("--files-dir", default=str(ROOT / ".local-files"))
    parser.add_argument("--throwaway", action="store_true",
                        help="use a new database and uploads folder, removed on exit (ignores --database-url and --files-dir)")
    parser.add_argument("--signed-out", action="store_true",
                        help="print no session; sign in through a local stand-in for Google")
    parser.add_argument("--sign-in-as", default=PARTNERS[0].email, metavar="EMAIL",
                        help="who the stand-in for Google signs in (with --signed-out); default the first partner")
    parser.add_argument("--fresh-workspace", action="store_true",
                        help="sign in to a new, empty workspace whose Onboarding is still to do")
    parser.add_argument("--invited-partner", action="store_true",
                        help="sign in as the second partner, just joined, whose personal steps are still to do")
    parser.add_argument("--as-role", choices=sorted(OTHERS),
                        help="sign in as someone invited in this role, to a workspace with one of everything")
    parser.add_argument("--partner-names", nargs=2, metavar=("FIRST", "SECOND"),
                        help="call the partners this instead of the demo couple's names")
    parser.add_argument("--app-origin", default="http://127.0.0.1:4171",
                        help="where the app runs, for the sign-in callback (with --signed-out)")
    args = parser.parse_args()
    if args.partner_names:
        PARTNERS[:] = [dataclasses.replace(p, name=name) for p, name in zip(PARTNERS, args.partner_names, strict=True)]
    if args.throwaway:
        parts = urlsplit(str(args.database_url))
        args.database_url = urlunsplit(parts._replace(path=f"/forever_local_{secrets.token_hex(4)}"))
        args.files_dir = tempfile.mkdtemp(prefix="forever-local-files-")

    os.environ.pop("RESEND_API_KEY", None)  # a local run emails nobody, whatever the shell has set (#64)
    token = asyncio.run(_prepare(args.database_url, args.fresh_workspace, args.invited_partner, args.as_role))
    os.environ.update(DATABASE_URL=args.database_url, APP_VERSION="local", FILES_DIR=args.files_dir,
                      WORKSPACE_CREATORS=",".join(CREATORS))
    Path(args.files_dir).mkdir(exist_ok=True)
    print(f"FOREVER_API_URL=http://127.0.0.1:{args.port}", flush=True)
    print(f"FOREVER_SESSION={'' if args.signed_out else token}", flush=True)

    if args.signed_out:
        app = _signed_out_app(args.port, args.app_origin, args.sign_in_as)
    else:
        from forever_api import main as served  # reads the environment set above

        served._settings = dataclasses.replace(
            served._settings, checkins=CheckinsConfig("local", SLACK_SIGNING_SECRET, "local"), fetch_json=_fake_slack_and_model)
        app = served.app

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
