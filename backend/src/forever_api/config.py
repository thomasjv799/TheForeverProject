"""Settings come only from environment variables or Worker bindings.

The cloud and the home server differ only here: on Workers the database is the
HYPERDRIVE binding, at home it is DATABASE_URL. Routes never know which one
they are running on.
"""

from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

from forever_api.ratelimit import MemoryRateLimiter, RateLimiter
from forever_api.storage import DirFileStore, FileStore

# Outbound HTTP returning (status, parsed JSON). Plain Python uses urllib
# (forever_api.http); Workers pass JS fetch (worker.py); tests pass a fake
# Google. Arguments: method, url, headers, body.
FetchJson = Callable[[str, str, Mapping[str, str], str | None], Awaitable[tuple[int, Any]]]


@dataclass(frozen=True)
class GoogleConfig:
    client_id: str
    client_secret: str
    # Must match the URI registered with Google exactly:
    # {origin}/api/v1/auth/google/callback.
    redirect_uri: str


@dataclass(frozen=True)
class Settings:
    database_url: str
    version: str
    # Raises if file storage is unreachable. None where no storage is set up
    # yet (the home server gets MinIO later).
    check_storage: Callable[[], Awaitable[None]] | None = None
    # Sign-in is off (503) until both Google and the session secret are set.
    google: GoogleConfig | None = None
    # Signs the short-lived OAuth state cookie. Rotating it only cancels
    # sign-ins in progress; sessions are rows in Postgres.
    session_secret: str = ""
    fetch_json: FetchJson | None = None
    # Origins, besides the API's own, allowed to make unsafe requests
    # (POST, PATCH, DELETE) with the session cookie.
    allowed_origins: frozenset[str] = frozenset()
    # Uploaded files' bytes. None: uploads and downloads answer 503.
    files: FileStore | None = None
    # Answers whether a sign-in or write may go ahead (#19). None: no limits.
    rate_limit: RateLimiter | None = None
    # Emails (lower-cased) that may create a Workspace at first sign-in (#31).
    # Empty: nobody can; everyone else joins by invite.
    workspace_creators: frozenset[str] = frozenset()


def google_from(client_id: str | None, client_secret: str | None, redirect_uri: str | None) -> GoogleConfig | None:
    if client_id and client_secret and redirect_uri:
        return GoogleConfig(client_id, client_secret, redirect_uri)
    return None


def origins_from(value: str | None) -> frozenset[str]:
    """ALLOWED_ORIGINS is a comma-separated list of origins."""
    return frozenset(o.strip().rstrip("/") for o in (value or "").split(",") if o.strip())


def creators_from(value: str | None) -> frozenset[str]:
    """WORKSPACE_CREATORS is a comma-separated list of emails, matched without case."""
    return frozenset(e.strip().lower() for e in (value or "").split(",") if e.strip())


def from_environ(environ: Mapping[str, str]) -> Settings:
    """Settings for a plain process (home server, local runs)."""
    from forever_api.http import urllib_fetch_json

    return Settings(
        database_url=environ["DATABASE_URL"],
        version=environ.get("APP_VERSION", "dev"),
        google=google_from(
            environ.get("GOOGLE_CLIENT_ID"),
            environ.get("GOOGLE_CLIENT_SECRET"),
            environ.get("GOOGLE_REDIRECT_URI"),
        ),
        session_secret=environ.get("SESSION_SECRET", ""),
        fetch_json=urllib_fetch_json,
        allowed_origins=origins_from(environ.get("ALLOWED_ORIGINS")),
        files=_dir_store(environ.get("FILES_DIR")),
        workspace_creators=creators_from(environ.get("WORKSPACE_CREATORS")),
    )


def _dir_store(path: str | None) -> FileStore | None:
    """Files under a local directory (FILES_DIR); the Worker uses R2 instead."""
    return DirFileStore(path) if path else None


def hyperdrive_url(user: str, password: str, host: str, port: int | str, database: str) -> str:
    """A Postgres URL for a Hyperdrive binding's parts (used by worker.py).

    Hyperdrive terminates TLS itself; the Worker talks to it in plain text.
    """
    return (
        f"postgresql://{quote(user, safe='')}:{quote(password, safe='')}"
        f"@{host}:{port}/{quote(database, safe='')}?sslmode=disable"
    )
