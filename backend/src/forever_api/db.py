"""The one place the app opens a Postgres connection."""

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
