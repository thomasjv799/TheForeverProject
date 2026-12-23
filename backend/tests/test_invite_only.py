"""Invite-only (#31): only WORKSPACE_CREATORS may create a Workspace.

Someone with a pending invite joins as before. Anyone else is signed in but
gets no Workspace: every member route answers 403 `/problems/invite-only`, so
the app can tell them apart from a signed-out visitor (401).
"""

import asyncio

import asyncpg
import pytest

from conftest import sign_in


@pytest.fixture
def settings_overrides():
    # Stored lower-cased; the Worker reads them from a comma-separated secret.
    return {"workspace_creators": frozenset({"joel@example.com"})}


def workspaces(database_url: str) -> int:
    async def count() -> int:
        conn = await asyncpg.connect(database_url)
        try:
            return await conn.fetchval("SELECT count(*) FROM workspaces")
        finally:
            await conn.close()

    return asyncio.run(count())


def assert_invite_only(browser):
    response = browser.get("/api/v1/me")
    assert response.status_code == 403, response.text
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["type"] == "/problems/invite-only"
    assert response.json()["title"] == "This is invite-only. Ask your partner to invite you."


def test_an_allowlisted_email_gets_a_new_workspace(api, google, migrated_database_url):
    joel = api()
    sign_in(joel, google, "joel@example.com", "Joel Maruthodi")

    me = joel.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["member"]["role"] == "partner"
    assert workspaces(migrated_database_url) == 1


def test_anyone_else_is_signed_in_without_a_workspace(api, google, migrated_database_url):
    stranger = api()
    response = sign_in(stranger, google, "stranger@example.com", "Stranger", return_to="/guests")

    assert response.status_code == 302
    assert response.headers["location"] == "/guests"
    assert_invite_only(stranger)
    assert stranger.get("/api/v1/tasks").json()["type"] == "/problems/invite-only"
    assert workspaces(migrated_database_url) == 0


def test_the_allowlist_ignores_case(api, google):
    joel = api()
    sign_in(joel, google, "Joel@Example.COM", "Joel Maruthodi")

    assert joel.get("/api/v1/me").status_code == 200


def test_an_invited_email_joins_whether_or_not_it_is_allowlisted(api, google, migrated_database_url):
    joel = api()
    sign_in(joel, google, "joel@example.com", "Joel Maruthodi")
    assert joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"}).status_code == 201

    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara")

    assert tara.get("/api/v1/me").json()["workspace"]["id"] == joel.get("/api/v1/me").json()["workspace"]["id"]
    assert workspaces(migrated_database_url) == 1


class TestAnAllowlistedEmailWithAnInvite:
    @pytest.fixture
    def settings_overrides(self):
        return {"workspace_creators": frozenset({"joel@example.com", "tara@example.com"})}

    def test_joins_rather_than_creating_a_workspace(self, api, google, migrated_database_url):
        joel = api()
        sign_in(joel, google, "joel@example.com", "Joel Maruthodi")
        assert joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"}).status_code == 201

        tara = api()
        sign_in(tara, google, "tara@example.com", "Tara")

        assert tara.get("/api/v1/me").json()["workspace"]["id"] == joel.get("/api/v1/me").json()["workspace"]["id"]
        assert workspaces(migrated_database_url) == 1


def test_someone_refused_early_can_be_invited_and_join_later(api, google, migrated_database_url):
    """Story 8: signing in before the invite leaves no workspace in its way."""
    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara")
    assert_invite_only(tara)

    joel = api()
    sign_in(joel, google, "joel@example.com", "Joel Maruthodi")
    assert joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"}).status_code == 201
    sign_in(tara, google, "tara@example.com", "Tara")

    assert tara.get("/api/v1/me").json()["member"]["role"] == "partner"
    assert workspaces(migrated_database_url) == 1


def test_someone_without_a_workspace_can_sign_out(api, google):
    stranger = api()
    sign_in(stranger, google, "stranger@example.com", "Stranger")

    assert stranger.post("/api/v1/auth/signout").status_code == 204
    assert stranger.get("/api/v1/me").status_code == 401


def test_connecting_an_mcp_client_without_a_workspace_says_why(api, google):
    """Not a loop back to Google: signing in again wouldn't change anything."""
    from oauth_flow import authorize_params, pkce, register

    stranger = api()
    sign_in(stranger, google, "stranger@example.com", "Stranger")
    _, challenge = pkce()

    page = stranger.get("/oauth/authorize", params=authorize_params(register(stranger), challenge),
                        follow_redirects=False)

    assert page.status_code == 403
    assert "This is invite-only. Ask your partner to invite you." in page.text


class TestAnEmptyList:
    @pytest.fixture
    def settings_overrides(self):
        return {"workspace_creators": frozenset()}

    def test_lets_nobody_create_a_workspace(self, api, google, migrated_database_url):
        joel = api()
        sign_in(joel, google, "joel@example.com", "Joel Maruthodi")

        assert_invite_only(joel)
        assert workspaces(migrated_database_url) == 0

    def test_still_lets_existing_members_in(self, api, google, migrated_database_url):
        from forever_api import membership
        from forever_api.google import GoogleIdentity

        async def seed() -> None:
            conn = await asyncpg.connect(migrated_database_url)
            try:
                who = GoogleIdentity(sub="sub-joel@example.com", email="joel@example.com", name="Joel", avatar_url=None)
                await membership.sign_in(conn, who, frozenset({"joel@example.com"}))
            finally:
                await conn.close()

        asyncio.run(seed())
        joel = api()
        sign_in(joel, google, "joel@example.com", "Joel")

        assert joel.get("/api/v1/me").status_code == 200


def test_the_list_is_read_from_a_comma_separated_value():
    from forever_api.config import from_environ

    def creators(value: str | None) -> frozenset[str]:
        environ = {"DATABASE_URL": "postgresql://x/y"}
        if value is not None:
            environ["WORKSPACE_CREATORS"] = value
        return from_environ(environ).workspace_creators

    assert creators(" Joel@Example.com , tara@example.com,,") == {"joel@example.com", "tara@example.com"}
    assert creators("") == frozenset()
    assert creators(" ") == frozenset()  # what CI sends when the GitHub secret is unset
    assert creators(None) == frozenset()
