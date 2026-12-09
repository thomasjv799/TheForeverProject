"""Settings come only from environment variables or Worker bindings.

The cloud and the home server differ only here: on Workers the database is the
HYPERDRIVE binding, at home it is DATABASE_URL. Nothing else in the app knows
which it is running on.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import quote


@dataclass(frozen=True)
class Settings:
    database_url: str
    version: str


def from_environ(environ: Mapping[str, str]) -> Settings:
    """Settings for a plain process (home server, local runs)."""
    return Settings(
        database_url=environ["DATABASE_URL"],
        version=environ.get("APP_VERSION", "dev"),
    )


def hyperdrive_url(user: str, password: str, host: str, port: int | str, database: str) -> str:
    """A Postgres URL for a Hyperdrive binding's parts.

    Hyperdrive terminates TLS itself; the Worker talks to it in plain text.
    """
    return (
        f"postgresql://{quote(user, safe='')}:{quote(password, safe='')}"
        f"@{host}:{port}/{quote(database, safe='')}?sslmode=disable"
    )
