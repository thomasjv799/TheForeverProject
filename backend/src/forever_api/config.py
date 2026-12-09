"""Settings come only from environment variables or Worker bindings.

The cloud and the home server differ only here: on Workers the database is the
HYPERDRIVE binding, at home it is DATABASE_URL. Routes never know which one
they are running on.
"""

from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from urllib.parse import quote


@dataclass(frozen=True)
class Settings:
    database_url: str
    version: str
    # Raises if file storage is unreachable. None where no storage is set up
    # yet (the home server gets MinIO later).
    check_storage: Callable[[], Awaitable[None]] | None = None


def from_environ(environ: Mapping[str, str]) -> Settings:
    """Settings for a plain process (home server, local runs)."""
    return Settings(
        database_url=environ["DATABASE_URL"],
        version=environ.get("APP_VERSION", "dev"),
    )


def hyperdrive_url(user: str, password: str, host: str, port: int | str, database: str) -> str:
    """A Postgres URL for a Hyperdrive binding's parts (used by worker.py).

    Hyperdrive terminates TLS itself; the Worker talks to it in plain text.
    """
    return (
        f"postgresql://{quote(user, safe='')}:{quote(password, safe='')}"
        f"@{host}:{port}/{quote(database, safe='')}?sslmode=disable"
    )
