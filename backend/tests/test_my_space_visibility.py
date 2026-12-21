"""My space visibility (#36, ADR 0006).

Each goal, habit and grooming item is Visible (the other partner reads it in
full, read-only) or Private (it only counts in the partner's status). New
items start Visible. Shared goals are both partners' anyway, the Journal goes
to nobody but its owner, and coordinators and helpers get nothing of My space.
"""

import asyncio
import shutil

import asyncpg
import pytest

from conftest import sign_in
from forever_api.migrate import DEFAULT_DIR, migrate

STATUS = "/api/v1/partner/status"
PARTNER = {"goals": "/api/v1/partner/goals", "habits": "/api/v1/partner/habits", "grooming": "/api/v1/partner/grooming"}
MINE = {"goals": "/api/v1/me/goals", "habits": "/api/v1/me/habits", "grooming": "/api/v1/me/grooming"}
NEW = {
    "goals": {"title": "Run 5 km", "period": "month", "current": 2, "target": 5},
    "habits": {"title": "Sleep by 11", "cadence": "daily"},
    "grooming": {"kind": "routine", "title": "Facial", "when": "10 days before"},
}


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def add(browser, area, **fields):
    response = browser.post(MINE[area], json={**NEW[area], **fields})
    assert response.status_code == 201, response.text
    return response.json()


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


# ── Visibility on the owner's items ──────────────────────────────────────────

@pytest.mark.parametrize("area", ["goals", "habits", "grooming"])
def test_new_items_start_visible_and_the_owner_can_make_them_private(thomas, area):
    item = add(thomas, area)
    assert item["visibility"] == "visible"

    changed = ok(thomas.patch(f"{MINE[area]}/{item['id']}", json={"visibility": "private"}))
    assert changed["visibility"] == "private"
    assert ok(thomas.patch(f"{MINE[area]}/{item['id']}", json={"visibility": "visible"}))["visibility"] == "visible"


@pytest.mark.parametrize("area", ["goals", "habits", "grooming"])
def test_the_old_summary_value_is_refused(thomas, area):
    assert thomas.post(MINE[area], json={**NEW[area], "visibility": "summary"}).status_code == 400


# ── The other partner reads Visible items, read-only ─────────────────────────

@pytest.mark.parametrize("area", ["goals", "habits", "grooming"])
def test_the_partner_reads_visible_items_in_full_and_never_private_ones(thomas, helena, area):
    shown = add(helena, area, title="Shown to Thomas")
    add(helena, area, title="Kept to herself", visibility="private")

    seen = ok(thomas.get(PARTNER[area]))

    assert seen == [ok(helena.get(MINE[area]))[0]]
    assert seen[0]["id"] == shown["id"]
    assert "Kept to herself" not in str(seen)


def test_visible_habits_come_with_their_history_and_streak(thomas, helena):
    habit = add(helena, "habits", startDate="2026-12-01")
    ok(helena.put(f"{MINE['habits']}/{habit['id']}/history/2026-12-01", json={"done": True}))

    [seen] = ok(thomas.get(PARTNER["habits"]))

    assert seen["history"] == [{"date": "2026-12-01", "done": True}]
    assert "streak" in seen


def test_shared_goals_are_not_repeated_among_the_partners_goals(thomas, helena):
    add(helena, "goals", title="Our home fund", shared=True)

    assert ok(thomas.get(PARTNER["goals"])) == []
    assert [g["title"] for g in ok(thomas.get(MINE["goals"]))] == ["Our home fund"]


def test_making_an_item_private_takes_it_out_of_the_partners_view(thomas, helena):
    goal = add(helena, "goals")
    assert len(ok(thomas.get(PARTNER["goals"]))) == 1

    ok(helena.patch(f"{MINE['goals']}/{goal['id']}", json={"visibility": "private"}))

    assert ok(thomas.get(PARTNER["goals"])) == []


@pytest.mark.parametrize("area", ["goals", "habits", "grooming"])
def test_the_partner_cannot_change_or_delete_visible_items(thomas, helena, area):
    item = add(helena, area)

    assert thomas.patch(f"{MINE[area]}/{item['id']}", json={"title": "Mine now"}).status_code == 404
    assert thomas.delete(f"{MINE[area]}/{item['id']}").status_code == 404
    assert ok(helena.get(MINE[area]))[0]["title"] == NEW[area]["title"]


def test_a_habit_tick_on_the_partners_habit_is_refused(thomas, helena):
    habit = add(helena, "habits")
    assert thomas.put(f"{MINE['habits']}/{habit['id']}/history/2026-12-01", json={"done": True}).status_code == 404


def test_the_partner_reads_go_both_ways(thomas, helena):
    add(thomas, "grooming", title="Beard trim")
    add(helena, "grooming", title="Makeup trial", kind="appointment", date="2027-01-16")

    assert [x["title"] for x in ok(helena.get(PARTNER["grooming"]))] == ["Beard trim"]
    assert [x["title"] for x in ok(thomas.get(PARTNER["grooming"]))] == ["Makeup trial"]


@pytest.mark.parametrize("area", ["goals", "habits", "grooming"])
def test_partner_reads_are_404_without_a_second_partner(thomas, area):
    response = thomas.get(PARTNER[area])
    assert response.status_code == 404
    assert response.json()["type"] == "/problems/no-partner"


# ── Status counts Private items too ──────────────────────────────────────────

def test_private_items_count_in_status_without_their_titles(thomas, helena):
    add(helena, "goals", title="Visible goal", current=5, target=5)
    add(helena, "goals", title="Secret goal", visibility="private", current=0, target=5)
    add(helena, "habits", title="Secret habit", visibility="private")
    add(helena, "grooming", title="Secret facial", visibility="private", done=True)
    add(helena, "goals", title="Our home fund", shared=True)

    status = ok(thomas.get(STATUS))

    assert status["goals"] == {"done": 1, "total": 2, "progress": 0.5}
    assert status["habits"] == {"doneToday": 0, "total": 1}
    assert status["grooming"] == {"done": 1, "total": 1}
    assert "Secret" not in str(status) and "Visible goal" not in str(status)


def test_an_all_private_area_still_shows_its_numbers(thomas, helena):
    add(helena, "grooming", visibility="private")

    assert ok(thomas.get(STATUS))["grooming"] == {"done": 0, "total": 1}


# ── The Journal ──────────────────────────────────────────────────────────────

def test_the_journal_is_returned_only_to_its_owner(thomas, helena, amma, jerin):
    entry = helena.post("/api/v1/me/journal", json={"text": "Dear diary"})
    assert entry.status_code == 201

    assert [e["text"] for e in ok(helena.get("/api/v1/me/journal"))] == ["Dear diary"]
    assert ok(thomas.get("/api/v1/me/journal")) == []
    assert thomas.patch(f"/api/v1/me/journal/{entry.json()['id']}", json={"text": "x"}).status_code == 404
    assert thomas.get("/api/v1/partner/journal").status_code == 404
    for path in (STATUS, *PARTNER.values()):
        assert "Dear diary" not in thomas.get(path).text
    for member in (amma, jerin):
        assert member.get("/api/v1/me/journal").status_code == 403


# ── Coordinators and helpers ─────────────────────────────────────────────────

def test_coordinators_and_helpers_get_nothing_of_my_space(thomas, helena, amma, jerin):
    for area in ("goals", "habits", "grooming"):
        add(thomas, area)
        add(helena, area)
    for member in (amma, jerin):
        for path in (STATUS, *PARTNER.values(), *MINE.values(), "/api/v1/me/journal", "/api/v1/me/challenge"):
            assert member.get(path).status_code == 403, (path, member.get(path).text)


# ── The migration ────────────────────────────────────────────────────────────

MIGRATION = "0019_my_space_visible_or_private.sql"


def test_the_migration_makes_every_existing_item_private_and_new_ones_visible(fresh_database_url, tmp_path):
    for path in sorted(DEFAULT_DIR.glob("*.sql")):
        if path.name < MIGRATION:
            shutil.copy(path, tmp_path / path.name)
    asyncio.run(migrate(fresh_database_url, tmp_path))

    async def seed():
        conn = await asyncpg.connect(fresh_database_url)
        try:
            await conn.execute("INSERT INTO workspaces (id) VALUES ('w')")
            await conn.execute("INSERT INTO users (id, google_sub, email, name) VALUES ('u', 'sub', 'a@example.com', 'A')")
            await conn.execute(
                "INSERT INTO members (id, workspace_id, user_id, role, name, initials, color)"
                " VALUES ('m', 'w', 'u', 'partner', 'A', 'A', '#000000')"
            )
            for vis in ("summary", "private"):
                await conn.execute(
                    "INSERT INTO goals (id, workspace_id, owner_id, title, period, visibility) VALUES ($1, 'w', 'm', 'G', 'month', $2)",
                    f"g-{vis}", vis,
                )
                await conn.execute(
                    "INSERT INTO habits (id, workspace_id, owner_id, title, cadence, start_date, visibility)"
                    " VALUES ($1, 'w', 'm', 'H', 'daily', '2026-12-01', $2)",
                    f"h-{vis}", vis,
                )
                await conn.execute(
                    "INSERT INTO grooming_items (id, workspace_id, owner_id, kind, title, visibility) VALUES ($1, 'w', 'm', 'routine', 'R', $2)",
                    f"r-{vis}", vis,
                )
        finally:
            await conn.close()

    asyncio.run(seed())
    shutil.copy(DEFAULT_DIR / MIGRATION, tmp_path / MIGRATION)
    assert asyncio.run(migrate(fresh_database_url, tmp_path)) == [MIGRATION]

    async def check():
        conn = await asyncpg.connect(fresh_database_url)
        try:
            for table in ("goals", "habits", "grooming_items"):
                assert {r["visibility"] for r in await conn.fetch(f"SELECT visibility FROM {table}")} == {"private"}
            await conn.execute("INSERT INTO goals (id, workspace_id, owner_id, title, period) VALUES ('g-new', 'w', 'm', 'G', 'month')")
            await conn.execute("INSERT INTO habits (id, workspace_id, owner_id, title, cadence, start_date) VALUES ('h-new', 'w', 'm', 'H', 'daily', '2026-12-01')")
            await conn.execute("INSERT INTO grooming_items (id, workspace_id, owner_id, kind, title) VALUES ('r-new', 'w', 'm', 'routine', 'R')")
            for table, key in (("goals", "g-new"), ("habits", "h-new"), ("grooming_items", "r-new")):
                assert await conn.fetchval(f"SELECT visibility FROM {table} WHERE id = $1", key) == "visible"
            with pytest.raises(asyncpg.CheckViolationError):
                await conn.execute("UPDATE goals SET visibility = 'summary' WHERE id = 'g-new'")
        finally:
            await conn.close()

    asyncio.run(check())
