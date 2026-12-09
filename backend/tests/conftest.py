"""Tests drive the API over HTTP against a real Postgres (spec #1, seam 1).

TEST_DATABASE_URL must point at a throwaway database. It is required, not
optional: a missing database fails the run instead of skipping it, so CI can
never pass without having talked to Postgres.
"""

import os

import pytest


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.fail("TEST_DATABASE_URL is not set; point it at a throwaway Postgres database")
    return url


# A port nothing listens on, for "the database is down".
UNREACHABLE_DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none"


@pytest.fixture
def fresh_database_url(database_url):
    """A brand-new, empty database for one test, dropped afterwards."""
    import asyncio
    import secrets
    from urllib.parse import urlsplit, urlunsplit

    import asyncpg

    name = f"forever_test_{secrets.token_hex(4)}"

    async def admin(sql: str) -> None:
        conn = await asyncpg.connect(database_url)
        try:
            await conn.execute(sql)
        finally:
            await conn.close()

    asyncio.run(admin(f'CREATE DATABASE "{name}"'))
    yield urlunsplit(urlsplit(database_url)._replace(path=f"/{name}"))
    asyncio.run(admin(f'DROP DATABASE "{name}" WITH (FORCE)'))
