"""Insert and update one row from wire fields (wire name -> column), for the domain modules."""
from typing import Any

import asyncpg


async def insert_row(conn: asyncpg.Connection, table: str, columns: dict[str, str], row: dict[str, Any], fields: dict[str, Any]) -> asyncpg.Record:
    """INSERT `row` (column -> value) plus the wire `fields` mapped through `columns`; returns the row."""
    values = {**row, **{columns[f]: v for f, v in fields.items()}}
    placeholders = ", ".join(f"${i}" for i in range(1, len(values) + 1))
    made = await conn.fetchrow(
        f"INSERT INTO {table} ({', '.join(values)}) VALUES ({placeholders}) RETURNING *", *values.values()
    )
    assert made is not None
    return made


async def update_row(conn: asyncpg.Connection, table: str, columns: dict[str, str], row_id: str, fields: dict[str, Any]) -> asyncpg.Record:
    """UPDATE the wire `fields` (mapped through `columns`) on one row; returns it."""
    sets = [f"{columns[f]} = ${i}" for i, f in enumerate(fields, start=2)]
    changed = await conn.fetchrow(
        f"UPDATE {table} SET {', '.join(sets + ['updated_at = now()'])} WHERE id = $1 RETURNING *", row_id, *fields.values()
    )
    assert changed is not None
    return changed
