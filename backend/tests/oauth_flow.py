"""Walks the MCP OAuth flow (#20) the way a client like Claude Desktop does:
register, send the member to /oauth/authorize, consent, swap the code for
tokens. Shared by the OAuth and MCP tests."""

import base64
import hashlib
import re
import secrets
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

REDIRECT_URI = "https://claude.ai/api/mcp/auth_callback"
RESOURCE = "https://testserver/mcp"
ALL_SCOPES = ["workspace:read", "workspace:write", "myspace", "files:write", "workspace:delete"]


@dataclass
class Tokens:
    access: str
    refresh: str
    scope: str
    client_id: str


def register(client, name: str = "Claude Desktop", redirect_uris: list[str] | None = None) -> str:
    response = client.post("/oauth/register", json={
        "client_name": name,
        "redirect_uris": redirect_uris or [REDIRECT_URI],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    })
    assert response.status_code == 201, response.text
    return response.json()["client_id"]


def pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def authorize_params(client_id: str, challenge: str, scope: str | None = None, state: str = "xyz") -> dict[str, str]:
    params = {
        "response_type": "code", "client_id": client_id, "redirect_uri": REDIRECT_URI,
        "code_challenge": challenge, "code_challenge_method": "S256", "state": state, "resource": RESOURCE,
    }
    if scope is not None:
        params["scope"] = scope
    return params


def consent_form(page: str) -> str:
    """The signed request the consent page carries in its form."""
    found = re.search(r'name="request" value="([^"]+)"', page)
    assert found, page
    return found.group(1)


def approve(browser, client_id: str, challenge: str, grant: list[str], state: str = "xyz") -> str:
    """Show the consent page, tick `grant`, allow; return the code."""
    page = browser.get("/oauth/authorize", params=authorize_params(client_id, challenge, " ".join(ALL_SCOPES), state))
    assert page.status_code == 200, page.text
    decided = browser.post("/oauth/authorize", data={"request": consent_form(page.text), "decision": "allow", "scope": grant},
                           follow_redirects=False)
    assert decided.status_code == 302, decided.text
    location = urlsplit(decided.headers["location"])
    assert f"{location.scheme}://{location.netloc}{location.path}" == REDIRECT_URI
    query = parse_qs(location.query)
    assert query["state"] == [state]
    return query["code"][0]


def exchange(client, client_id: str, code: str, verifier: str):
    return client.post("/oauth/token", data={
        "grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT_URI,
        "client_id": client_id, "code_verifier": verifier, "resource": RESOURCE,
    })


def connect(browser, grant: list[str] | None = None, name: str = "Claude Desktop") -> Tokens:
    """A signed-in browser connects a new client with these scopes."""
    client_id = register(browser, name)
    verifier, challenge = pkce()
    code = approve(browser, client_id, challenge, grant if grant is not None else ALL_SCOPES[:4])
    response = exchange(browser, client_id, code, verifier)
    assert response.status_code == 200, response.text
    body = response.json()
    return Tokens(body["access_token"], body["refresh_token"], body["scope"], client_id)
