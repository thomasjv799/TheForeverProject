"""Backups (#19): every table as JSON in one document, and loading one back.

A Python Worker can't run pg_dump, so the nightly cron (worker.py) calls
`nightly`, which writes `forever-YYYY-MM-DD.json` to the BACKUPS bucket.
Postgres does the JSON both ways (json_agg out, json_populate_recordset in),
so dates, uuids, money and jsonb round-trip exactly.

    {"manifest": {"format": 1, "takenAt": ..., "migrations": [...], "counts": {table: n}},
     "tables": {table: [row, ...]}}

Sessions stay out (a restore must not bring back old logins; people sign in
again), and so does schema_migrations (the target is migrated instead).

Restore, into a new database migrated to the backup's level:

    DATABASE_URL=postgresql://... python -m forever_api.backup restore forever-2026-12-16.json
"""

import asyncio
import datetime
import json
import os
import sys
from collections.abc import Awaitable, Callable
from typing import Any

import asyncpg

from forever_api import db

FORMAT = 1
EXCLUDED = frozenset({"sessions", "schema_migrations"})


class RestoreRefused(Exception):
    """The target database isn't one this backup may be loaded into."""


async def _tables(conn: asyncpg.Connection) -> list[str]:
    rows = await conn.fetch(
        "SELECT table_name FROM information_schema.tables"
        " WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
    )
    return [r["table_name"] for r in rows if r["table_name"] not in EXCLUDED]


async def _migrations(conn: asyncpg.Connection) -> list[str]:
    return [r["name"] for r in await conn.fetch("SELECT name FROM schema_migrations ORDER BY name")]


def _quoted(table: str) -> str:
    return '"' + table.replace('"', '""') + '"'


async def export_json(database_url: str) -> str:
    """The whole database (less EXCLUDED) as one JSON document, read in one snapshot."""
    async with db.connect(database_url) as conn:
        async with conn.transaction(isolation="repeatable_read", readonly=True):
            tables = await _tables(conn)
            rows: dict[str, str] = {}
            counts: dict[str, int] = {}
            for t in tables:
                row = await conn.fetchrow(
                    f"SELECT coalesce(json_agg(t), '[]'::json)::text AS rows, count(*) AS n FROM {_quoted(t)} t"
                )
                assert row is not None  # an aggregate always returns a row
                rows[t], counts[t] = row["rows"], row["n"]
            manifest = {
                "format": FORMAT,
                "takenAt": datetime.datetime.now(datetime.UTC).isoformat(),
                "migrations": await _migrations(conn),
                "counts": counts,
            }
    # Rows stay as Postgres wrote them (exact numbers); only the frame is built here.
    body = ",".join(f"{json.dumps(t)}:{text}" for t, text in rows.items())
    return f'{{"manifest":{json.dumps(manifest)},"tables":{{{body}}}}}'


def india_today() -> str:
    """Today's date where the couple are (IST, no daylight saving)."""
    return (datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=5, minutes=30)).date().isoformat()


async def nightly(database_url: str, put: Callable[[str, str], Awaitable[None]], today: str | None = None) -> str:
    """Export and store under the day's key (today in India unless given). Returns the key."""
    key = f"forever-{today or india_today()}.json"
    await put(key, await export_json(database_url))
    return key


async def _load_order(conn: asyncpg.Connection, tables: list[str]) -> list[str]:
    """Tables so each comes after the tables its foreign keys point to."""
    edges = await conn.fetch(
        "SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent"
        " FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace"
    )
    needs = {t: set() for t in tables}
    for e in edges:
        child, parent = e["child"].strip('"'), e["parent"].strip('"')
        if child in needs and parent in needs and child != parent:  # a self-reference loads in one statement
            needs[child].add(parent)
    order: list[str] = []
    while needs:
        ready = sorted(t for t, deps in needs.items() if not deps)
        if not ready:
            raise RestoreRefused(f"foreign keys form a cycle among {sorted(needs)}")
        for t in ready:
            order.append(t)
            del needs[t]
        for deps in needs.values():
            deps.difference_update(ready)
    return order


async def restore(database_url: str, document: str) -> dict[str, int]:
    """Load a backup into an empty database migrated to the same level. Returns row counts."""
    manifest: dict[str, Any] = json.loads(document)["manifest"]
    if manifest.get("format") != FORMAT:
        raise RestoreRefused(f"unknown backup format {manifest.get('format')!r}")
    async with db.connect(database_url) as conn:
        migrations = await _migrations(conn)
        if migrations != manifest["migrations"]:
            raise RestoreRefused(
                f"the backup is at migration {manifest['migrations'][-1:]}, the database at {migrations[-1:]};"
                " migrate a new database to the backup's level (check out the release that took it)"
            )
        tables = await _tables(conn)
        if sorted(tables) != sorted(manifest["counts"]):
            raise RestoreRefused("the backup's tables don't match the database's")
        for t in tables:
            if await conn.fetchval(f"SELECT EXISTS (SELECT 1 FROM {_quoted(t)})"):
                raise RestoreRefused(f"the database is not empty ({t} has rows); restore only into a new one")
        async with conn.transaction():
            for t in await _load_order(conn, tables):
                # Postgres reads the table's slice of the document itself, so values keep their exact text.
                await conn.execute(
                    f"INSERT INTO {_quoted(t)} SELECT * FROM json_populate_recordset(NULL::{_quoted(t)}, $1::json -> 'tables' -> $2)",
                    document, t,
                )
            counts: dict[str, int] = {t: int(await conn.fetchval(f"SELECT count(*) FROM {_quoted(t)}") or 0) for t in tables}
            if counts != manifest["counts"]:
                raise RestoreRefused(f"row counts differ after loading: {counts} != {manifest['counts']}")
    return counts


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[1] not in {"export", "restore"}:
        print("usage: python -m forever_api.backup export|restore FILE   (DATABASE_URL names the database)",
              file=sys.stderr)
        return 2
    url, path = os.environ["DATABASE_URL"], argv[2]
    if argv[1] == "export":
        with open(path, "w") as f:
            f.write(asyncio.run(export_json(url)))
        return 0
    with open(path) as f:
        counts = asyncio.run(restore(url, f.read()))
    print(f"restored {sum(counts.values())} rows into {len(counts)} tables")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
