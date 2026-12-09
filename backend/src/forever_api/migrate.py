"""Forward-only SQL migrations.

Each file in migrations/ (NNNN_name.sql) runs once, in name order, inside its
own transaction together with the row that records it, so a failure leaves no
half-applied file behind. CI runs this against the database before deploying
the code (python -m forever_api.migrate, reading DATABASE_URL); the home
server will run the same command.
"""

import asyncio
import os
import sys
from pathlib import Path

import asyncpg

DEFAULT_DIR = Path(__file__).resolve().parents[2] / "migrations"

# Any fixed number; held for the run so two deploys can't migrate at once.
LOCK_KEY = 5_000_001


class MigrationFailed(Exception):
    pass


async def migrate(database_url: str, directory: Path = DEFAULT_DIR) -> list[str]:
    """Apply every migration in directory not yet applied; return their names."""
    files = sorted(directory.glob("*.sql"), key=lambda p: p.name)
    conn = await asyncpg.connect(database_url)
    try:
        await conn.execute("SELECT pg_advisory_lock($1)", LOCK_KEY)
        await conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations ("
            " name text PRIMARY KEY,"
            " applied_at timestamptz NOT NULL DEFAULT now())"
        )
        done = {r["name"] for r in await conn.fetch("SELECT name FROM schema_migrations")}
        applied: list[str] = []
        for path in files:
            if path.name in done:
                continue
            try:
                async with conn.transaction():
                    await conn.execute(path.read_text())
                    await conn.execute("INSERT INTO schema_migrations (name) VALUES ($1)", path.name)
            except asyncpg.PostgresError as e:
                raise MigrationFailed(f"{path.name}: {e}") from e
            applied.append(path.name)
        return applied
    finally:
        await conn.close()  # also releases the advisory lock


def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is not set", file=sys.stderr)
        return 2
    try:
        applied = asyncio.run(migrate(url))
    except MigrationFailed as e:
        print(f"Migration failed: {e}", file=sys.stderr)
        return 1
    print("\n".join(f"applied {name}" for name in applied) or "nothing to apply")
    return 0


if __name__ == "__main__":
    sys.exit(main())
