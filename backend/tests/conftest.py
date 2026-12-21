"""Tests drive the API over HTTP against a real Postgres (spec #1, seam 1).

TEST_DATABASE_URL must point at a throwaway database. It is required, not
optional: a missing database fails the run instead of skipping it, so CI can
never pass without having talked to Postgres.
"""

import os

import pytest


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.fail("TEST_DATABASE_URL is not set; point it at a throwaway Postgres database")
    return url


# A port nothing listens on, for "the database is down".
UNREACHABLE_DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none"


@pytest.fixture
def new_database(database_url):
    """Makes brand-new, empty databases (call it for each), all dropped afterwards."""
    import asyncio
    import secrets
    from urllib.parse import urlsplit, urlunsplit

    import asyncpg

    made: list[str] = []

    async def admin(sql: str) -> None:
        conn = await asyncpg.connect(database_url)
        try:
            await conn.execute(sql)
        finally:
            await conn.close()

    def make() -> str:
        name = f"forever_test_{secrets.token_hex(4)}"
        asyncio.run(admin(f'CREATE DATABASE "{name}"'))
        made.append(name)
        return urlunsplit(urlsplit(database_url)._replace(path=f"/{name}"))

    yield make
    for name in made:
        asyncio.run(admin(f'DROP DATABASE "{name}" WITH (FORCE)'))


@pytest.fixture
def fresh_database_url(new_database):
    """A brand-new, empty database for one test, dropped afterwards."""
    return new_database()


# ── Sign-in fixtures (#6) ────────────────────────────────────────────────────
# Tests never call Google. FakeGoogle stands in for its token and userinfo
# endpoints behind Settings.fetch_json, the same seam worker.py fills with JS
# fetch, so our own handling of Google's answers is exercised.

TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"


class FakeGoogle:
    def __init__(self) -> None:
        self._codes: dict[str, dict] = {}
        self.token_requests: list[dict[str, str]] = []

    def will_sign_in(self, code: str, email: str, name: str = "Someone", sub: str | None = None,
                     email_verified: bool = True) -> None:
        """The next consent for this code returns this Google account."""
        self._codes[code] = {
            "sub": sub or f"sub-{email}",
            "email": email,
            "email_verified": email_verified,
            "name": name,
            "picture": f"https://example.test/{email}.png",
        }

    async def fetch_json(self, method: str, url: str, headers: dict[str, str], body: str | None):
        from urllib.parse import parse_qsl

        if method == "POST" and url == TOKEN_URL:
            form = dict(parse_qsl(body or ""))
            self.token_requests.append(form)
            if form.get("code") not in self._codes:
                return 400, {"error": "invalid_grant"}
            return 200, {"access_token": f"token-{form['code']}", "token_type": "Bearer"}
        if method == "GET" and url == USERINFO_URL:
            code = headers.get("Authorization", "").removeprefix("Bearer token-")
            if code not in self._codes:
                return 401, {"error": "invalid_token"}
            return 200, self._codes[code]
        raise AssertionError(f"unexpected request to Google: {method} {url}")


@pytest.fixture
def migrated_database_url(fresh_database_url):
    """A fresh database with the real migrations applied."""
    import asyncio

    from forever_api.migrate import migrate

    asyncio.run(migrate(fresh_database_url))
    return fresh_database_url


@pytest.fixture
def google():
    return FakeGoogle()


# Who may create a Workspace (#31) in tests that aren't about the allowlist:
# the people they sign in as their own couple. test_invite_only.py sets its own.
TEST_CREATORS = frozenset({
    "thomas@example.com", "helena@example.com", "other@example.com", "someone@example.com",
    "attacker@example.com", "third@example.com", "someone-else@example.com", "x@example.com", "anu@example.com",
})


@pytest.fixture
def settings_overrides() -> dict:
    """Settings a test module changes for its `api` (override this fixture)."""
    return {}


@pytest.fixture
def api(migrated_database_url, google, settings_overrides):
    """Makes clients (one per browser) against the same app and database."""
    from fastapi.testclient import TestClient

    from forever_api.app import create_app
    from forever_api.config import GoogleConfig, Settings
    from forever_api.storage import MemoryFileStore

    settings = Settings(**{
        "database_url": migrated_database_url,
        "version": "test",
        "google": GoogleConfig(
            client_id="client-id",
            client_secret="client-secret",
            redirect_uri="https://testserver/api/v1/auth/google/callback",
        ),
        "session_secret": "test-session-secret",
        "fetch_json": google.fetch_json,
        "allowed_origins": frozenset({"https://app.example.test"}),
        "files": MemoryFileStore(),
        "workspace_creators": TEST_CREATORS,
        **settings_overrides,
    })
    app = create_app(lambda _request: settings)

    def new_browser() -> TestClient:
        # https: the session cookie is Secure, so plain http would drop it.
        return TestClient(app, base_url="https://testserver")

    return new_browser


def sign_in(browser, google: FakeGoogle, email: str, name: str = "Someone", return_to: str | None = None):
    """Walk the whole Google flow in this browser; return the callback response."""
    from urllib.parse import parse_qs, urlsplit

    params = {"returnTo": return_to} if return_to else {}
    start = browser.get("/api/v1/auth/google/start", params=params, follow_redirects=False)
    assert start.status_code == 302, start.text
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    code = f"code-for-{email}"
    google.will_sign_in(code, email, name)
    return browser.get(
        "/api/v1/auth/google/callback", params={"code": code, "state": state}, follow_redirects=False
    )
