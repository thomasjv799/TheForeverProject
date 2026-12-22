"""Migration 0016 (#33): a workspace's church, reception venue and wedding
date-time move onto its wedding and reception Functions, which are created if
missing, and the wedding Function becomes The wedding.

Each test starts from a database migrated to 0015 with a workspace in the old
shape, applies the rest, then reads the result through the API."""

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
    """Overrides conftest's: only up to 0015, so each test can add old-shape rows first."""
    before = tmp_path / "before-0016"
    before.mkdir()
    for f in Path(DEFAULT_DIR).glob("*.sql"):
        if f.name < "0016":
            shutil.copy(f, before / f.name)
    asyncio.run(migrate(fresh_database_url, before))
    return fresh_database_url


def legacy_workspace(url, *, wedding_date_time=None, church=None, reception_venue=None, functions=()):
    """A workspace as it was before 0016, with Thomas as its partner; then migrate."""
    async def run():
        conn = await asyncpg.connect(url)
        try:
            await conn.execute("INSERT INTO users (id, google_sub, email, name) VALUES ('u1', $1, $2, 'Thomas')",
                               f"sub-{EMAIL}", EMAIL)
            await conn.execute(
                "INSERT INTO workspaces (id, wedding_date_time, church, reception_venue) VALUES ('w1', $1::text::timestamptz, $2, $3)",
                wedding_date_time, church, reception_venue,
            )
            await conn.execute("INSERT INTO members (id, workspace_id, user_id, role, name, initials, color)"
                               " VALUES ('m1', 'w1', 'u1', 'partner', 'Thomas', 'T', '#B08D57')")
            for i, f in enumerate(functions):
                await conn.execute(
                    "INSERT INTO functions (id, workspace_id, name, date, time, venue, notes)"
                    " VALUES ($1, 'w1', $2, $3::text::date, $4, $5, $6)",
                    f"f{i}", f["name"], f["date"], f.get("time"), f.get("venue"), f.get("notes"),
                )
        finally:
            await conn.close()
        await migrate(url)

    asyncio.run(run())


def as_thomas(api, google):
    browser = api()
    sign_in(browser, google, EMAIL, "Thomas")
    workspace = browser.get("/api/v1/workspace").json()
    functions = {f["name"]: f for f in browser.get("/api/v1/functions").json()}
    return workspace, functions


def test_church_and_reception_venue_move_onto_the_existing_functions(api, google, migrated_database_url):
    legacy_workspace(
        migrated_database_url,
        wedding_date_time="2027-01-30T11:00:00+05:30", church="St. Francis Assisi Church",
        reception_venue="Assisi Auditorium",
        functions=[{"name": "Holy Matrimony", "date": "2027-01-30"},
                   {"name": "Reception", "date": "2027-01-30", "time": "13:00"},
                   {"name": "Engagement", "date": "2026-08-16", "time": "10:30", "venue": "Parish hall"}],
    )

    workspace, functions = as_thomas(api, google)

    assert set(functions) == {"Holy Matrimony", "Reception", "Engagement"}
    assert workspace["weddingFunctionId"] == functions["Holy Matrimony"]["id"]
    assert workspace["weddingDateTime"] == "2027-01-30T11:00:00+05:30"
    assert functions["Holy Matrimony"]["venue"] == "St. Francis Assisi Church"
    assert functions["Holy Matrimony"]["time"] == "11:00"
    assert functions["Reception"]["venue"] == "Assisi Auditorium"
    assert functions["Engagement"]["venue"] == "Parish hall"


def test_the_wedding_is_found_by_its_date_whatever_its_name(api, google, migrated_database_url):
    legacy_workspace(
        migrated_database_url, wedding_date_time="2027-01-30T05:30:00Z", church="St. Mary's",
        functions=[{"name": "Reception lunch", "date": "2027-01-30", "time": "13:00"},
                   {"name": "Minnukettu", "date": "2027-01-30"}],
    )

    workspace, functions = as_thomas(api, google)

    assert workspace["weddingFunctionId"] == functions["Minnukettu"]["id"]
    assert workspace["weddingDateTime"] == "2027-01-30T11:00:00+05:30"
    assert functions["Minnukettu"]["venue"] == "St. Mary's"
    assert functions["Reception lunch"]["venue"] is None


def test_missing_wedding_and_reception_functions_are_created(api, google, migrated_database_url):
    legacy_workspace(migrated_database_url, wedding_date_time="2027-01-24T10:30:00+05:30",
                     church="St. Mary's Forane Church", reception_venue="Le Meridien")

    workspace, functions = as_thomas(api, google)

    assert set(functions) == {"Wedding", "Reception"}
    wedding, reception = functions["Wedding"], functions["Reception"]
    assert workspace["weddingFunctionId"] == wedding["id"]
    assert workspace["weddingDateTime"] == "2027-01-24T10:30:00+05:30"
    assert (wedding["date"], wedding["time"], wedding["venue"]) == ("2027-01-24", "10:30", "St. Mary's Forane Church")
    assert (reception["date"], reception["time"], reception["venue"]) == ("2027-01-24", None, "Le Meridien")


def test_a_church_without_a_date_makes_an_undated_wedding(api, google, migrated_database_url):
    legacy_workspace(migrated_database_url, church="St. Mary's")

    workspace, functions = as_thomas(api, google)

    assert set(functions) == {"Wedding"}
    assert functions["Wedding"]["date"] is None
    assert functions["Wedding"]["venue"] == "St. Mary's"
    assert workspace["weddingFunctionId"] == functions["Wedding"]["id"]
    assert workspace["weddingDateTime"] is None


def test_a_venue_already_on_the_function_is_kept_and_the_church_noted(api, google, migrated_database_url):
    legacy_workspace(
        migrated_database_url, wedding_date_time="2027-01-30T11:00:00+05:30", church="St. Francis Assisi Church",
        functions=[{"name": "Holy Matrimony", "date": "2027-01-30", "venue": "St. Francis Assisi Church, Poonthoppu",
                    "notes": "Choir at 10:30"}],
    )

    _, functions = as_thomas(api, google)

    wedding = functions["Holy Matrimony"]
    assert wedding["venue"] == "St. Francis Assisi Church, Poonthoppu"
    assert wedding["notes"] == "Choir at 10:30\nChurch: St. Francis Assisi Church"


def test_a_workspace_with_nothing_set_gets_no_functions(api, google, migrated_database_url):
    legacy_workspace(migrated_database_url)

    workspace, functions = as_thomas(api, google)

    assert functions == {}
    assert workspace["weddingFunctionId"] is None
    assert workspace["weddingDateTime"] is None
    assert "church" not in workspace and "receptionVenue" not in workspace
