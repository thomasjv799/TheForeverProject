"""Settings come only from environment variables or Worker bindings.

The cloud and the home server differ only here: on Workers the database is the
HYPERDRIVE binding, at home it is DATABASE_URL. Routes never know which one
they are running on.
"""

from collections.abc import Awaitable, Callable, Coroutine, Mapping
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
class AlertsConfig:
    """Email alerts through Resend (#64)."""
    resend_api_key: str
    sender: str  # "Name <address>", on a domain verified in Resend


# Cheap, and many providers serve it with structured outputs, temperature and no
# data collection, which every request asks for (docs/slack-check-in.md, "The model").
DEFAULT_CHECKIN_MODEL = "openai/gpt-oss-120b"


@dataclass(frozen=True)
class CheckinsConfig:
    """The Slack check-in (#64): the bot, and the model that reads the answers."""
    slack_bot_token: str
    slack_signing_secret: str
    openrouter_api_key: str
    model: str = DEFAULT_CHECKIN_MODEL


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
    # Optional features (#64). None: not set up, so they send nothing and say so.
    alerts: AlertsConfig | None = None
    checkins: CheckinsConfig | None = None
    # Finishes work after the response has gone (worker.py: waitUntil). None: the
    # server's own background tasks, which on Workers would hold the response back.
    defer: Callable[[Coroutine[Any, Any, None]], None] | None = None


def google_from(client_id: str | None, client_secret: str | None, redirect_uri: str | None) -> GoogleConfig | None:
    if client_id and client_secret and redirect_uri:
        return GoogleConfig(client_id, client_secret, redirect_uri)
    return None


def alerts_from(resend_api_key: str | None, sender: str | None) -> AlertsConfig | None:
    key, sent_from = (resend_api_key or "").strip(), (sender or "").strip()
    return AlertsConfig(key, sent_from) if key and sent_from else None


def checkins_from(bot_token: str | None, signing_secret: str | None, openrouter_api_key: str | None,
                  model: str | None) -> CheckinsConfig | None:
    token, secret, key = ((v or "").strip() for v in (bot_token, signing_secret, openrouter_api_key))
    if not (token and secret and key):
        return None
    return CheckinsConfig(token, secret, key, (model or "").strip() or DEFAULT_CHECKIN_MODEL)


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
        alerts=alerts_from(environ.get("RESEND_API_KEY"), environ.get("ALERTS_FROM")),
        checkins=checkins_from(environ.get("SLACK_BOT_TOKEN"), environ.get("SLACK_SIGNING_SECRET"),
                               environ.get("OPENROUTER_API_KEY"), environ.get("OPENROUTER_MODEL")),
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
