"""The migration runner CI uses to bring a database up to date before deploy."""

import asyncio

import asyncpg
import pytest

from forever_api.migrate import MigrationFailed, migrate


def write(directory, name: str, sql: str) -> None:
    (directory / name).write_text(sql)


def tables(url: str) -> set[str]:
    async def run():
        conn = await asyncpg.connect(url)
        try:
            rows = await conn.fetch("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
            return {r["tablename"] for r in rows}
        finally:
            await conn.close()

    return asyncio.run(run())


def test_applies_pending_migrations_in_name_order(fresh_database_url, tmp_path):
    write(tmp_path, "0002_add_b.sql", "CREATE TABLE b (id int REFERENCES a (id));")
    write(tmp_path, "0001_add_a.sql", "CREATE TABLE a (id int PRIMARY KEY);")

    applied = asyncio.run(migrate(fresh_database_url, tmp_path))

    assert applied == ["0001_add_a.sql", "0002_add_b.sql"]
    assert {"a", "b"} <= tables(fresh_database_url)


def test_running_again_applies_only_new_migrations(fresh_database_url, tmp_path):
    write(tmp_path, "0001_add_a.sql", "CREATE TABLE a (id int PRIMARY KEY);")
    asyncio.run(migrate(fresh_database_url, tmp_path))

    assert asyncio.run(migrate(fresh_database_url, tmp_path)) == []

    write(tmp_path, "0002_add_b.sql", "CREATE TABLE b (id int);")
    assert asyncio.run(migrate(fresh_database_url, tmp_path)) == ["0002_add_b.sql"]


def test_a_failing_migration_is_rolled_back_and_stops_the_run(fresh_database_url, tmp_path):
    write(tmp_path, "0001_add_a.sql", "CREATE TABLE a (id int PRIMARY KEY);")
    write(tmp_path, "0002_broken.sql", "CREATE TABLE half (id int); SELECT * FROM no_such_table;")
    write(tmp_path, "0003_add_c.sql", "CREATE TABLE c (id int);")

    with pytest.raises(MigrationFailed, match="0002_broken.sql"):
        asyncio.run(migrate(fresh_database_url, tmp_path))

    assert tables(fresh_database_url) & {"a", "half", "c"} == {"a"}

    # Fixed, it applies on the next run, followed by the rest.
    write(tmp_path, "0002_broken.sql", "CREATE TABLE half (id int);")
    assert asyncio.run(migrate(fresh_database_url, tmp_path)) == ["0002_broken.sql", "0003_add_c.sql"]
