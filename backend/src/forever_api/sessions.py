"""Sessions and the OAuth state cookie.

A session is a random token in the forever_session cookie; Postgres keeps only
its SHA-256, so a leaked table can't be replayed. Sessions last 30 days and
renew on use (at most one write a day). The OAuth state cookie carries the
state, the PKCE verifier and returnTo through Google's round trip, signed with
the session secret and good for ten minutes.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from datetime import timedelta

import asyncpg
from starlette.responses import Response

from forever_api import ids

SESSION_COOKIE = "forever_session"
SESSION_LIFETIME = timedelta(days=30)
RENEW_AFTER = timedelta(days=1)

STATE_COOKIE = "forever_oauth"
STATE_COOKIE_PATH = "/api/v1/auth"
STATE_LIFETIME_SECONDS = 600


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def start_session(conn: asyncpg.Connection, user_id: str, user_agent: str | None) -> str:
    token = ids.new_token()
    await conn.execute(
        "INSERT INTO sessions (id, user_id, expires_at, user_agent) VALUES ($1, $2, now() + $3, $4)",
        _hash(token), user_id, SESSION_LIFETIME, (user_agent or "")[:300] or None,
    )
    return token


@dataclass(frozen=True)
class SessionUser:
    user_id: str
    renewed: bool


async def session_user(conn: asyncpg.Connection, token: str) -> SessionUser | None:
    """The user behind a live session, renewing it if it's a day old. A
    token that can't be one is None without a query."""
    if not ids.could_be_token(token):
        return None
    row = await conn.fetchrow(
        "SELECT user_id, last_seen_at < now() - $2::interval AS stale"
        " FROM sessions WHERE id = $1 AND expires_at > now()",
        _hash(token), RENEW_AFTER,
    )
    if row is None:
        return None
    if row["stale"]:
        await conn.execute(
            "UPDATE sessions SET last_seen_at = now(), expires_at = now() + $2, updated_at = now() WHERE id = $1",
            _hash(token), SESSION_LIFETIME,
        )
    return SessionUser(row["user_id"], renewed=row["stale"])


async def end_session(conn: asyncpg.Connection, token: str) -> None:
    await conn.execute("DELETE FROM sessions WHERE id = $1", _hash(token))


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE, token, max_age=int(SESSION_LIFETIME.total_seconds()),
        path="/", httponly=True, secure=True, samesite="lax",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, secure=True, samesite="lax")


# ── OAuth state ──────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class PendingSignIn:
    state: str
    verifier: str
    return_to: str


def _sign(secret: str, payload: bytes) -> str:
    return hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()


def seal_pending(secret: str, pending: PendingSignIn) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({
        "s": pending.state, "v": pending.verifier, "r": pending.return_to,
        "e": int(time.time()) + STATE_LIFETIME_SECONDS,
    }).encode())
    return f"{payload.decode()}.{_sign(secret, payload)}"


def open_pending(secret: str, sealed: str | None) -> PendingSignIn | None:
    """The sign-in this browser started, or None if missing, forged or stale."""
    if not sealed or "." not in sealed:
        return None
    payload, signature = sealed.rsplit(".", 1)
    if not hmac.compare_digest(signature, _sign(secret, payload.encode())):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload))
    except ValueError:
        return None
    if data.get("e", 0) < time.time():
        return None
    return PendingSignIn(data["s"], data["v"], data["r"])


def set_state_cookie(response: Response, sealed: str) -> None:
    response.set_cookie(
        STATE_COOKIE, sealed, max_age=STATE_LIFETIME_SECONDS,
        path=STATE_COOKIE_PATH, httponly=True, secure=True, samesite="lax",
    )


def clear_state_cookie(response: Response) -> None:
    response.delete_cookie(STATE_COOKIE, path=STATE_COOKIE_PATH, httponly=True, secure=True, samesite="lax")


def new_state() -> str:
    return secrets.token_urlsafe(24)

