"""OAuth 2.1 for the MCP server (#20): this API is the authorization server,
and Google sign-in (the app's own session) is how a member proves who they
are. docs/api/mcp.md.

Clients register themselves (RFC 7591) and are public: PKCE S256, no
secrets. A member's consent to a client is a grant (a "connected client" in
the app). Access tokens last an hour; refresh tokens last 30 days and rotate
on every use, and replaying a used one revokes the whole grant. Codes and
tokens are random and stored only as SHA-256 hashes.

A grant holds the user, never the member or role: the MCP endpoint looks the
member up on every call, so a role change or removal applies at once.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from urllib.parse import urlsplit

import asyncpg

from forever_api.ids import ist, new_id

# docs/api/mcp.md: what each scope lets a token do.
SCOPES = ("workspace:read", "workspace:write", "myspace", "files:write", "workspace:delete")
# Ticked on the consent screen unless the client asked for less; delete
# never is.
DEFAULT_SCOPES = SCOPES[:4]
SCOPE_LABELS = {
    "workspace:read": "Read Our space (within your role)",
    "workspace:write": "Create and update things in Our space",
    "myspace": "Read and change your own My space",
    "files:write": "Upload files",
    "workspace:delete": "Delete single items you're allowed to delete",
}

ACCESS_LIFETIME = timedelta(hours=1)
REFRESH_LIFETIME = timedelta(days=30)
CODE_LIFETIME = timedelta(minutes=10)
CONSENT_LIFETIME_SECONDS = 600
LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "[::1]", "::1"})


def hash_secret(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class OAuthError(Exception):
    """An RFC 6749 error: `{"error", "error_description"}` with this status."""

    def __init__(self, error: str, description: str, status: int = 400) -> None:
        super().__init__(description)
        self.error = error
        self.description = description
        self.status = status


# ── Clients ──────────────────────────────────────────────────────────────────

def valid_redirect_uri(uri: Any) -> bool:
    """https anywhere, or http to this machine (native and dev clients). No
    fragments, as RFC 6749 requires."""
    if not isinstance(uri, str) or len(uri) > 500:
        return False
    parts = urlsplit(uri)
    if parts.fragment or not parts.netloc:
        return False
    if parts.scheme == "https":
        return True
    return parts.scheme == "http" and (parts.hostname or "") in LOOPBACK_HOSTS


async def register_client(conn: asyncpg.Connection, body: Any) -> dict[str, Any]:
    if not isinstance(body, dict):
        raise OAuthError("invalid_client_metadata", "Send the client's metadata as a JSON object")
    uris = body.get("redirect_uris")
    if not isinstance(uris, list) or not uris or len(uris) > 10 or not all(valid_redirect_uri(u) for u in uris):
        raise OAuthError("invalid_redirect_uri", "redirect_uris must be one to ten https URLs, or http URLs to localhost, without fragments")
    method = body.get("token_endpoint_auth_method", "none")
    if method != "none":
        raise OAuthError("invalid_client_metadata", "Only public clients (token_endpoint_auth_method none, with PKCE) may register")
    name = body.get("client_name")
    name = name.strip()[:100] if isinstance(name, str) and name.strip() else "An MCP client"
    client_id = new_id()
    row = await conn.fetchrow(
        "INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3) RETURNING *", client_id, name, uris
    )
    assert row is not None
    return {
        "client_id": client_id,
        "client_id_issued_at": int(row["created_at"].timestamp()),
        "client_name": name,
        "redirect_uris": uris,
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    }


# ── Authorize ────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class AuthorizeRequest:
    client_id: str
    client_name: str
    redirect_uri: str
    code_challenge: str
    state: str | None
    resource: str | None
    requested: tuple[str, ...]


class ShowError(Exception):
    """An authorize request too broken to send back to the client: shown to
    the member instead (an unknown client, a redirect it didn't register)."""


class RedirectError(Exception):
    """An error to send back to the client's redirect URI."""

    def __init__(self, redirect_uri: str, state: str | None, error: str, description: str) -> None:
        super().__init__(description)
        self.redirect_uri = redirect_uri
        self.state = state
        self.error = error
        self.description = description


def parse_scopes(value: str | None) -> tuple[str, ...]:
    """Known scopes, in SCOPES order; unknown ones are dropped (RFC 6749 lets
    the server grant less than asked)."""
    asked = set((value or "").split())
    return tuple(s for s in SCOPES if s in asked)


async def check_authorize(conn: asyncpg.Connection, params: dict[str, str], resource_url: str) -> AuthorizeRequest:
    client_id = params.get("client_id", "")
    client = await conn.fetchrow("SELECT * FROM oauth_clients WHERE id = $1", client_id) if client_id else None
    if client is None:
        raise ShowError("This app isn't registered here. Try connecting again from the app.")
    redirect_uri = params.get("redirect_uri") or (client["redirect_uris"][0] if len(client["redirect_uris"]) == 1 else "")
    if redirect_uri not in client["redirect_uris"]:
        raise ShowError("This app asked to send you somewhere it didn't register, so the request was stopped.")
    state = params.get("state")

    def fail(error: str, description: str) -> RedirectError:
        return RedirectError(redirect_uri, state, error, description)

    if params.get("response_type") != "code":
        raise fail("unsupported_response_type", "Only response_type=code is supported")
    challenge = params.get("code_challenge", "")
    if params.get("code_challenge_method") != "S256" or not 43 <= len(challenge) <= 128:
        raise fail("invalid_request", "PKCE with code_challenge_method=S256 is required")
    resource = params.get("resource") or None
    if resource is not None and resource.rstrip("/") != resource_url:
        raise fail("invalid_target", f"The only resource here is {resource_url}")
    requested = parse_scopes(params["scope"]) if params.get("scope") else DEFAULT_SCOPES
    return AuthorizeRequest(client_id, client["name"], redirect_uri, challenge, state, resource, requested)


def _sign(secret: str, payload: bytes) -> str:
    return hmac.new(secret.encode(), b"consent:" + payload, hashlib.sha256).hexdigest()


def seal_consent(secret: str, request: AuthorizeRequest, session_token: str) -> str:
    """The checked request, carried through the consent form; bound to the
    browser's session so a form can't be replayed from elsewhere."""
    payload = base64.urlsafe_b64encode(json.dumps({
        "c": request.client_id, "n": request.client_name, "r": request.redirect_uri, "p": request.code_challenge,
        "s": request.state, "x": request.resource, "q": list(request.requested),
        "h": hash_secret(session_token), "e": int(time.time()) + CONSENT_LIFETIME_SECONDS,
    }).encode())
    return f"{payload.decode()}.{_sign(secret, payload)}"


def open_consent(secret: str, sealed: str, session_token: str) -> AuthorizeRequest | None:
    if "." not in sealed:
        return None
    payload, signature = sealed.rsplit(".", 1)
    if not hmac.compare_digest(signature, _sign(secret, payload.encode())):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload))
    except ValueError:
        return None
    if data["e"] < time.time() or not hmac.compare_digest(data["h"], hash_secret(session_token)):
        return None
    return AuthorizeRequest(data["c"], data["n"], data["r"], data["p"], data["s"], data["x"], tuple(data["q"]))


async def issue_code(conn: asyncpg.Connection, user_id: str, request: AuthorizeRequest, scopes: tuple[str, ...]) -> str:
    code = secrets.token_urlsafe(32)
    await conn.execute(
        "INSERT INTO oauth_codes (id, client_id, user_id, redirect_uri, code_challenge, scopes, resource, expires_at)"
        " VALUES ($1, $2, $3, $4, $5, $6, $7, now() + $8)",
        hash_secret(code), request.client_id, user_id, request.redirect_uri, request.code_challenge,
        list(scopes), request.resource, CODE_LIFETIME,
    )
    return code


# ── Tokens ───────────────────────────────────────────────────────────────────

def _s256(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()


async def _issue_tokens(conn: asyncpg.Connection, grant_id: str, scopes: list[str]) -> dict[str, Any]:
    access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    await conn.executemany(
        "INSERT INTO mcp_tokens (id, grant_id, kind, expires_at) VALUES ($1, $2, $3, now() + $4)",
        [(hash_secret(access), grant_id, "access", ACCESS_LIFETIME), (hash_secret(refresh), grant_id, "refresh", REFRESH_LIFETIME)],
    )
    # Forget expired tokens. Used refresh tokens stay until they expire, so
    # a replay is still caught.
    await conn.execute(
        "DELETE FROM mcp_tokens WHERE grant_id = $1 AND expires_at < now()", grant_id,
    )
    return {
        "access_token": access,
        "token_type": "Bearer",
        "expires_in": int(ACCESS_LIFETIME.total_seconds()),
        "refresh_token": refresh,
        "scope": " ".join(scopes),
    }


async def exchange_code(conn: asyncpg.Connection, form: dict[str, str]) -> dict[str, Any]:
    code = form.get("code", "")
    async with conn.transaction():
        row = await conn.fetchrow(
            "DELETE FROM oauth_codes WHERE id = $1 RETURNING *, expires_at > now() AS live", hash_secret(code)
        )
        if (
            row is None or not row["live"]
            or row["client_id"] != form.get("client_id")
            or row["redirect_uri"] != form.get("redirect_uri", row["redirect_uri"])
            or not hmac.compare_digest(row["code_challenge"], _s256(form.get("code_verifier", "")))
        ):
            raise OAuthError("invalid_grant", "The code is unknown, used, expired, or doesn't match this client, redirect or verifier")
        client_name = await conn.fetchval("SELECT name FROM oauth_clients WHERE id = $1", row["client_id"])
        grant_id = new_id()
        await conn.execute(
            "INSERT INTO mcp_grants (id, user_id, client_id, client_name, scopes) VALUES ($1, $2, $3, $4, $5)",
            grant_id, row["user_id"], row["client_id"], client_name, row["scopes"],
        )
        return await _issue_tokens(conn, grant_id, list(row["scopes"]))


async def refresh(conn: asyncpg.Connection, form: dict[str, str]) -> dict[str, Any]:
    token = form.get("refresh_token", "")
    issued: dict[str, Any] = {}
    async with conn.transaction():
        row = await conn.fetchrow(
            "SELECT t.*, t.expires_at > now() AS live, g.client_id, g.scopes FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id"
            " WHERE t.id = $1 AND t.kind = 'refresh' FOR UPDATE OF t",
            hash_secret(token),
        )
        if row is None or not row["live"] or row["client_id"] != form.get("client_id"):
            raise OAuthError("invalid_grant", "This refresh token is unknown, expired or for another client; connect again")
        replayed = row["used_at"] is not None
        if replayed:
            # A used token came back: someone else may hold it. End the grant,
            # and raise only after this commits.
            await conn.execute("DELETE FROM mcp_grants WHERE id = $1", row["grant_id"])
        else:
            # Scopes belong to the grant, not to each token, so a refresh
            # always carries the grant's own; asking for others is refused
            # rather than answered with a scope the token wouldn't have.
            scopes = list(row["scopes"])
            if form.get("scope") and set(parse_scopes(form["scope"])) != set(scopes):
                raise OAuthError("invalid_scope", "A refresh keeps the scopes the member granted; connect again to change them")
            await conn.execute("UPDATE mcp_tokens SET used_at = now() WHERE id = $1", row["id"])
            issued = await _issue_tokens(conn, row["grant_id"], scopes)
    if replayed:
        raise OAuthError("invalid_grant", "This refresh token was already used, so the connection was ended; connect again")
    return issued


async def revoke_token(conn: asyncpg.Connection, token: str) -> None:
    """RFC 7009: revoking either token ends the grant it belongs to."""
    await conn.execute(
        "DELETE FROM mcp_grants WHERE id = (SELECT grant_id FROM mcp_tokens WHERE id = $1)", hash_secret(token)
    )


@dataclass(frozen=True)
class Grant:
    id: str
    user_id: str
    client_name: str
    scopes: frozenset[str]


async def grant_for(conn: asyncpg.Connection, access_token: str) -> Grant | None:
    """The grant behind a live access token; marks it used (at most once a minute)."""
    row = await conn.fetchrow(
        "SELECT g.* FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id"
        " WHERE t.id = $1 AND t.kind = 'access' AND t.expires_at > now()",
        hash_secret(access_token),
    )
    if row is None:
        return None
    await conn.execute(
        "UPDATE mcp_grants SET last_used_at = now() WHERE id = $1"
        " AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')",
        row["id"],
    )
    return Grant(row["id"], row["user_id"], row["client_name"], frozenset(row["scopes"]))


# ── Connected clients (the app's view) ───────────────────────────────────────

async def connections(conn: asyncpg.Connection, user_id: str) -> list[dict[str, Any]]:
    rows = await conn.fetch("SELECT * FROM mcp_grants WHERE user_id = $1 ORDER BY created_at DESC, id DESC", user_id)
    return [
        {
            "id": r["id"], "clientName": r["client_name"], "scopes": [s for s in SCOPES if s in r["scopes"]],
            "connectedAt": ist(r["created_at"]), "lastUsedAt": ist(r["last_used_at"]),
        }
        for r in rows
    ]


async def revoke_connection(conn: asyncpg.Connection, user_id: str, grant_id: str) -> bool:
    deleted = await conn.fetchval("DELETE FROM mcp_grants WHERE id = $1 AND user_id = $2 RETURNING id", grant_id, user_id)
    return deleted is not None
