"""Migration 0020 (#37): a workspace that already has Functions was set up
before Onboarding existed, so its couple isn't sent through it; an empty one
still is."""

import asyncio
import shutil
from pathlib import Path

import asyncpg
import pytest

from conftest import sign_in
from forever_api.migrate import DEFAULT_DIR, migrate

EMAIL = "thomas@example.com"


@pytest.fixture
def migrated_database_url(fresh_database_url, tmp_path):
    """Overrides conftest's: only up to 0019, so each test can add rows first."""
    before = tmp_path / "before-0020"
    before.mkdir()
    for f in Path(DEFAULT_DIR).glob("*.sql"):
        if f.name < "0020":
            shutil.copy(f, before / f.name)
    asyncio.run(migrate(fresh_database_url, before))
    return fresh_database_url


def existing_workspace(url, *, functions=()):
    """A workspace made before 0020, with Thomas as its partner; then migrate."""
    async def run():
        conn = await asyncpg.connect(url)
        try:
            await conn.execute("INSERT INTO users (id, google_sub, email, name) VALUES ('u1', $1, $2, 'Thomas')",
                               f"sub-{EMAIL}", EMAIL)
            await conn.execute("INSERT INTO workspaces (id) VALUES ('w1')")
            await conn.execute("INSERT INTO members (id, workspace_id, user_id, role, name, initials, color)"
                               " VALUES ('m1', 'w1', 'u1', 'partner', 'Thomas', 'T', '#B08D57')")
            for i, name in enumerate(functions):
                await conn.execute("INSERT INTO functions (id, workspace_id, name) VALUES ($1, 'w1', $2)", f"f{i}", name)
        finally:
            await conn.close()
        await migrate(url)

    asyncio.run(run())


def me(api, google):
    browser = api()
    sign_in(browser, google, EMAIL, "Thomas")
    response = browser.get("/api/v1/me")
    assert response.status_code == 200, response.text
    return response.json()


def test_a_workspace_with_functions_counts_as_onboarded(migrated_database_url, api, google):
    existing_workspace(migrated_database_url, functions=["Holy Matrimony", "Reception"])

    body = me(api, google)

    assert body["onboarding"] is None
    assert body["workspace"]["onboardedAt"] is not None
    assert body["workspace"]["onboardingSkipped"] is False


def test_an_empty_workspace_still_gets_onboarding(migrated_database_url, api, google):
    existing_workspace(migrated_database_url)

    body = me(api, google)

    assert body["onboarding"] == "workspace"
    assert body["workspace"]["onboardedAt"] is None
