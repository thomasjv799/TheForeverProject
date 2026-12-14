"""The one place the app opens a Postgres connection."""

import datetime
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg


@asynccontextmanager
async def connect(database_url: str, timeout: int = 10) -> AsyncIterator[asyncpg.Connection]:
    conn = await asyncpg.connect(database_url, timeout=timeout)
    try:
        yield conn
    finally:
        await conn.close()


IST_TODAY = "(now() AT TIME ZONE 'Asia/Kolkata')::date"


async def ist_today(conn: asyncpg.Connection) -> datetime.date:
    """Today's date in India, where the couple are: what days are counted by."""
    today = await conn.fetchval(f"SELECT {IST_TODAY}")
    assert isinstance(today, datetime.date)
    return today
