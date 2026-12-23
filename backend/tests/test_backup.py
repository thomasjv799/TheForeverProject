"""Nightly backup and restore (#19): every table as JSON, loaded back into a
freshly migrated database. Sessions stay out: a restore must not revive logins."""

import asyncio
import datetime
import json
import shutil
from zoneinfo import ZoneInfo

import asyncpg
import pytest

from conftest import sign_in
from forever_api import backup
from forever_api.migrate import DEFAULT_DIR, migrate


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def seeded(api, google, migrated_database_url):
    """A workspace with a spread of types: dates, money, jsonb, nested rows, a file."""
    thomas = api()
    sign_in(thomas, google, "thomas@example.com", "Thomas Varghese")
    made(thomas.post("/api/v1/invites", json={"email": "helena@example.com", "role": "partner"}))
    task = made(thomas.post("/api/v1/tasks", json={"title": "Book the choir", "due": "2027-01-10"}))
    made(thomas.post(f"/api/v1/tasks/{task['id']}/comments", json={"text": "Fr. Joseph says yes"}))
    line = made(thomas.post("/api/v1/budget/categories", json={"name": "Flowers", "budget": 50000}))
    item = made(thomas.post(f"/api/v1/budget/categories/{line['id']}/items", json={"name": "Bouquet", "amount": 4000}))
    made(thomas.post(f"/api/v1/budget/items/{item['id']}/payments", json={"spent": 1500, "note": "Advance"}))
    home = made(thomas.post("/api/v1/households", json={"name": "The Kurians", "side": "bride"}))
    made(thomas.post("/api/v1/guests", json={"name": "Annamma Kurian", "householdId": home["id"]}))
    made(thomas.post("/api/v1/files", files={"file": ("menu.pdf", b"%PDF-1.7 appam and stew", "application/pdf")}))
    made(thomas.post("/api/v1/decisions", json={
        "question": "Which florist?", "options": [{"label": "Rose & Co"}, {"label": "Our aunt"}], "chosenIndex": 1,
        "deciders": [thomas.get("/api/v1/me").json()["member"]["id"]], "link": {"type": "budgetCategory", "id": line["id"]},
    }))
    made(thomas.post("/api/v1/me/journal", json={"text": "Booked the church today."}))
    made(thomas.post("/api/v1/me/goals", json={"title": "Run 5 km", "period": "week", "current": 2.5, "target": 5}))
    alerts = thomas.put("/api/v1/me/alerts", json={"enabled": True, "days": {"task": [7, 1], "vendor_payment": [14], "function": [], "shopping": [1]}})
    assert alerts.status_code == 200, alerts.text
    made(thomas.post("/api/v1/me/alerts/recipients", json={"name": "Amma", "email": "amma@example.com"}))
    rules = thomas.get("/api/v1/me/challenge").json()["rules"]
    today = datetime.datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    logged = thomas.put(f"/api/v1/me/challenge/days/{today}", json={
        "done": {r["id"]: True for r in rules if r["kind"] == "check"}, "waterMl": 2600, "weightKg": 78.5,
    })
    assert logged.status_code == 200, logged.text
    return migrated_database_url


async def tables_of(url: str) -> dict[str, list[str]]:
    """Every table's rows, as sorted JSON text."""
    conn = await asyncpg.connect(url)
    try:
        names = [r["table_name"] for r in await conn.fetch(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
        )]
        return {n: sorted(r[0] for r in await conn.fetch(f'SELECT to_jsonb(t)::text FROM "{n}" t')) for n in names}
    finally:
        await conn.close()


def restored_copy(document: str, new_database) -> str:
    target = new_database()
    asyncio.run(migrate(target))
    asyncio.run(backup.restore(target, document))
    return target


def test_a_backup_restores_every_table_except_sessions(seeded, new_database):
    written: dict[str, str] = {}

    async def put(key: str, text: str) -> None:
        written[key] = text

    key = asyncio.run(backup.nightly(seeded, put, today="2026-12-16"))

    assert key == "forever-2026-12-16.json"
    before = asyncio.run(tables_of(seeded))
    after = asyncio.run(tables_of(restored_copy(written[key], new_database)))
    assert before["sessions"] and after["sessions"] == []
    for table in before.keys() - {"sessions", "schema_migrations"}:
        assert after[table] == before[table], table
    assert sum(len(rows) for rows in before.values()) > 20  # the seed really reached many tables


def test_the_seed_puts_a_value_of_every_column_type_through_the_round_trip(seeded):
    """Guards the test above: a type only in empty tables would round-trip untested."""
    async def types(url):
        conn = await asyncpg.connect(url)
        try:
            rows = await conn.fetch(
                "SELECT table_name, udt_name FROM information_schema.columns WHERE table_schema = 'public'"
            )
            filled = {n for n in {r["table_name"] for r in rows}
                      if await conn.fetchval(f'SELECT EXISTS (SELECT 1 FROM "{n}")')}
            return ({r["udt_name"] for r in rows},
                    {r["udt_name"] for r in rows if r["table_name"] in filled - {"sessions", "schema_migrations"}})
        finally:
            await conn.close()

    every, seeded_types = asyncio.run(types(seeded))

    assert every - seeded_types == set()


def test_every_table_is_in_the_backup_except_sessions_and_migrations(seeded):
    document = json.loads(asyncio.run(backup.export_json(seeded)))

    all_tables = set(asyncio.run(tables_of(seeded)))
    assert set(document["tables"]) == all_tables - {"sessions", "schema_migrations"}
    assert document["manifest"]["counts"]["tasks"] == 1
    assert document["manifest"]["migrations"][-1] == sorted(p.name for p in DEFAULT_DIR.glob("*.sql"))[-1]


def test_restore_refuses_a_database_that_already_has_data(seeded, new_database):
    document = asyncio.run(backup.export_json(seeded))
    target = restored_copy(document, new_database)

    with pytest.raises(backup.RestoreRefused, match="not empty"):
        asyncio.run(backup.restore(target, document))
    assert asyncio.run(tables_of(target))["tasks"] == asyncio.run(tables_of(seeded))["tasks"]


def test_restore_refuses_a_database_at_another_migration_level(seeded, new_database, tmp_path):
    document = asyncio.run(backup.export_json(seeded))
    for path in sorted(DEFAULT_DIR.glob("*.sql"))[:-1]:  # all but the newest migration
        shutil.copy(path, tmp_path)
    older = new_database()
    asyncio.run(migrate(older, tmp_path))

    with pytest.raises(backup.RestoreRefused, match="migration"):
        asyncio.run(backup.restore(older, document))
