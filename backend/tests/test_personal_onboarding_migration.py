"""Migration 0021 (#39): partners of a workspace that was already set up
count as having finished their personal steps, so nobody already planning is
sent to them; partners of a workspace still to set up don't."""

import asyncio
import datetime as dt
import shutil
from pathlib import Path

import asyncpg
import pytest

from conftest import sign_in
from forever_api.migrate import DEFAULT_DIR, migrate


@pytest.fixture
def migrated_database_url(fresh_database_url, tmp_path):
    """Overrides conftest's: only up to 0020, so each test can add rows first."""
    before = tmp_path / "before-0021"
    before.mkdir()
    for f in Path(DEFAULT_DIR).glob("*.sql"):
        if f.name < "0021":
            shutil.copy(f, before / f.name)
    asyncio.run(migrate(fresh_database_url, before))
    return fresh_database_url


def existing_couple(url, *, onboarded):
    """Thomas and Helena, partners of a workspace made before 0021; then migrate."""
    async def run():
        conn = await asyncpg.connect(url)
        try:
            await conn.execute("INSERT INTO workspaces (id, onboarded_at) VALUES ('w1', $1)",
                               dt.datetime.now(dt.UTC) if onboarded else None)
            for i, (email, name) in enumerate((("thomas@example.com", "Thomas"), ("helena@example.com", "Helena"))):
                await conn.execute("INSERT INTO users (id, google_sub, email, name) VALUES ($1, $2, $3, $4)",
                                   f"u{i}", f"sub-{email}", email, name)
                await conn.execute("INSERT INTO members (id, workspace_id, user_id, role, name, initials, color, joined_at)"
                                   " VALUES ($1, 'w1', $2, 'partner', $3, $4, '#B08D57', now() + make_interval(secs => $5))",
                                   f"m{i}", f"u{i}", name, name[0], i)
        finally:
            await conn.close()
        await migrate(url)

    asyncio.run(run())


def me(api, google, email, name):
    browser = api()
    sign_in(browser, google, email, name)
    response = browser.get("/api/v1/me")
    assert response.status_code == 200, response.text
    return response.json()


def test_partners_of_a_set_up_workspace_count_as_done(migrated_database_url, api, google):
    existing_couple(migrated_database_url, onboarded=True)

    for email, name in (("thomas@example.com", "Thomas"), ("helena@example.com", "Helena")):
        body = me(api, google, email, name)
        assert body["onboarding"] is None
        assert body["personalOnboardedAt"] is not None


def test_partners_of_a_workspace_still_to_set_up_dont(migrated_database_url, api, google):
    existing_couple(migrated_database_url, onboarded=False)

    helena = me(api, google, "helena@example.com", "Helena")
    assert helena["onboarding"] == "personal"
    assert helena["personalOnboardedAt"] is None
