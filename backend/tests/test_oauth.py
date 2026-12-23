"""The MCP server's own OAuth 2.1 (#20): discovery, dynamic registration,
Google sign-in behind consent, PKCE, rotating refresh tokens, and the
connected clients a member sees and revokes in the app."""

from urllib.parse import parse_qs, urlsplit

import pytest

from conftest import sign_in
from oauth_flow import ALL_SCOPES, REDIRECT_URI, approve, authorize_params, connect, consent_form, exchange, pkce, register

CONNECTIONS = "/api/v1/me/connections"


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


def mcp_ping(client, token: str):
    return client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
                       headers={"Authorization": f"Bearer {token}", "Accept": "application/json, text/event-stream"})


# ── Discovery ────────────────────────────────────────────────────────────────

def test_mcp_without_a_token_points_the_client_at_the_resource_metadata(api):
    response = api().post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})

    assert response.status_code == 401
    assert response.headers["www-authenticate"].startswith("Bearer ")
    assert 'resource_metadata="https://testserver/.well-known/oauth-protected-resource/mcp"' in response.headers["www-authenticate"]


@pytest.mark.parametrize("path", ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"])
def test_the_resource_metadata_names_this_server_as_its_authorization_server(api, path):
    body = api().get(path).json()

    assert body["resource"] == "https://testserver/mcp"
    assert body["authorization_servers"] == ["https://testserver"]
    assert body["scopes_supported"] == ALL_SCOPES


def test_the_authorization_server_metadata_offers_registration_pkce_and_refresh(api):
    body = api().get("/.well-known/oauth-authorization-server").json()

    assert body["issuer"] == "https://testserver"
    assert body["authorization_endpoint"] == "https://testserver/oauth/authorize"
    assert body["token_endpoint"] == "https://testserver/oauth/token"
    assert body["registration_endpoint"] == "https://testserver/oauth/register"
    assert body["code_challenge_methods_supported"] == ["S256"]
    assert body["grant_types_supported"] == ["authorization_code", "refresh_token"]
    assert body["token_endpoint_auth_methods_supported"] == ["none"]


# ── Registration ─────────────────────────────────────────────────────────────

def test_a_client_registers_with_just_a_name_and_redirect(api):
    response = api().post("/oauth/register", json={"client_name": "Claude Desktop", "redirect_uris": [REDIRECT_URI]})

    assert response.status_code == 201
    body = response.json()
    assert body["client_id"]
    assert body["client_name"] == "Claude Desktop"
    assert body["redirect_uris"] == [REDIRECT_URI]
    assert body["token_endpoint_auth_method"] == "none"


@pytest.mark.parametrize("uris", [[], ["http://evil.example/cb"], ["not a url"], ["https://x.example/cb#frag"]])
def test_registration_refuses_bad_redirects(api, uris):
    response = api().post("/oauth/register", json={"client_name": "X", "redirect_uris": uris})

    assert response.status_code == 400
    assert response.json()["error"] == "invalid_redirect_uri"


def test_registration_allows_loopback_http_redirects(api):
    response = api().post("/oauth/register", json={"client_name": "Inspector", "redirect_uris": ["http://localhost:6274/oauth/callback", "http://127.0.0.1:33418/cb"]})

    assert response.status_code == 201


# ── Authorize and consent ────────────────────────────────────────────────────

def test_authorize_without_a_session_signs_in_with_google_first(api, google):
    browser = api()
    client_id = register(browser)
    _, challenge = pkce()
    params = authorize_params(client_id, challenge)

    response = browser.get("/oauth/authorize", params=params, follow_redirects=False)

    assert response.status_code == 302
    location = urlsplit(response.headers["location"])
    assert location.path == "/api/v1/auth/google/start"
    return_to = parse_qs(location.query)["returnTo"][0]
    assert return_to.startswith("/oauth/authorize?")
    # After Google, the browser lands back on the consent page.
    signed_in = sign_in(browser, google, "joel@example.com", return_to=return_to)
    assert signed_in.headers["location"] == return_to
    assert browser.get(return_to).status_code == 200


def test_consent_lists_the_scopes_with_delete_off_by_default(joel):
    client_id = register(joel)
    _, challenge = pkce()

    page = joel.get("/oauth/authorize", params=authorize_params(client_id, challenge, " ".join(ALL_SCOPES))).text

    assert "Claude Desktop" in page
    for scope in ALL_SCOPES[:4]:
        assert f'value="{scope}" checked' in page
    assert 'value="workspace:delete" checked' not in page
    assert 'value="workspace:delete"' in page


def test_a_bad_client_or_redirect_is_shown_not_redirected(joel):
    client_id = register(joel)
    _, challenge = pkce()

    unknown = joel.get("/oauth/authorize", params=authorize_params("nope", challenge), follow_redirects=False)
    wrong_redirect = joel.get("/oauth/authorize", params={**authorize_params(client_id, challenge), "redirect_uri": "https://evil.example/cb"},
                                follow_redirects=False)

    assert unknown.status_code == 400
    assert wrong_redirect.status_code == 400
    assert "location" not in wrong_redirect.headers


def test_authorize_needs_pkce_s256(joel):
    client_id = register(joel)
    params = {**authorize_params(client_id, "x" * 43), "code_challenge_method": "plain"}

    response = joel.get("/oauth/authorize", params=params, follow_redirects=False)

    assert response.status_code == 302
    assert parse_qs(urlsplit(response.headers["location"]).query)["error"] == ["invalid_request"]


def test_denying_sends_access_denied_back_to_the_client(joel):
    client_id = register(joel)
    _, challenge = pkce()
    page = joel.get("/oauth/authorize", params=authorize_params(client_id, challenge))

    response = joel.post("/oauth/authorize", data={"request": consent_form(page.text), "decision": "deny"}, follow_redirects=False)

    query = parse_qs(urlsplit(response.headers["location"]).query)
    assert query["error"] == ["access_denied"]
    assert query["state"] == ["xyz"]


def test_a_consent_form_from_another_session_is_refused(api, google, joel):
    client_id = register(joel)
    _, challenge = pkce()
    page = joel.get("/oauth/authorize", params=authorize_params(client_id, challenge))
    other = api()
    sign_in(other, google, "joel@example.com", "Joel Maruthodi")

    response = other.post("/oauth/authorize", data={"request": consent_form(page.text), "decision": "allow", "scope": ["workspace:read"]},
                          follow_redirects=False)

    assert response.status_code == 400


# ── Tokens ───────────────────────────────────────────────────────────────────

def test_the_code_swaps_for_an_hour_long_access_token_and_a_refresh_token(joel):
    client_id = register(joel)
    verifier, challenge = pkce()
    code = approve(joel, client_id, challenge, ["workspace:read", "workspace:write"])

    response = exchange(joel, client_id, code, verifier)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "Bearer"
    assert body["expires_in"] == 3600
    assert body["scope"] == "workspace:read workspace:write"
    assert body["access_token"] and body["refresh_token"]
    assert response.headers["cache-control"] == "no-store"
    assert mcp_ping(joel, body["access_token"]).status_code == 200


def test_a_code_works_once_and_only_with_its_verifier(joel):
    client_id = register(joel)
    verifier, challenge = pkce()
    code = approve(joel, client_id, challenge, ["workspace:read"])

    wrong = exchange(joel, client_id, code, "not-the-verifier" * 3)
    assert wrong.status_code == 400
    assert wrong.json()["error"] == "invalid_grant"

    code = approve(joel, client_id, challenge, ["workspace:read"])
    assert exchange(joel, client_id, code, verifier).status_code == 200
    assert exchange(joel, client_id, code, verifier).json()["error"] == "invalid_grant"


def test_a_refresh_token_rotates_and_a_replay_revokes_the_connection(joel):
    tokens = connect(joel)

    refreshed = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh, "client_id": tokens.client_id})
    assert refreshed.status_code == 200, refreshed.text
    new = refreshed.json()
    assert new["refresh_token"] != tokens.refresh
    assert new["scope"] == tokens.scope
    assert mcp_ping(joel, new["access_token"]).status_code == 200

    replay = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh, "client_id": tokens.client_id})
    assert replay.json()["error"] == "invalid_grant"
    # Someone replayed a used token: the whole connection is gone.
    assert mcp_ping(joel, new["access_token"]).status_code == 401
    assert joel.get(CONNECTIONS).json() == []


def test_a_refresh_token_belongs_to_its_client(joel):
    tokens = connect(joel)
    other = register(joel, "Something else")

    response = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh, "client_id": other})

    assert response.json()["error"] == "invalid_grant"


def test_the_token_endpoint_takes_requests_from_other_origins(joel):
    tokens = connect(joel)

    response = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh, "client_id": tokens.client_id},
                           headers={"Origin": "https://claude.ai"})

    assert response.status_code == 200


def test_an_expired_access_token_is_refused(joel, migrated_database_url):
    import asyncio

    import asyncpg

    tokens = connect(joel)

    async def expire():
        conn = await asyncpg.connect(migrated_database_url)
        await conn.execute("UPDATE mcp_tokens SET expires_at = now() - interval '1 second' WHERE kind = 'access'")
        await conn.close()

    asyncio.run(expire())
    response = mcp_ping(joel, tokens.access)
    assert response.status_code == 401
    assert 'error="invalid_token"' in response.headers["www-authenticate"]


# ── Connected clients in the app ─────────────────────────────────────────────

def test_a_member_sees_and_revokes_their_connected_clients(joel):
    tokens = connect(joel, ["workspace:read"], name="Claude Desktop")

    listed = joel.get(CONNECTIONS).json()
    assert len(listed) == 1
    assert listed[0]["clientName"] == "Claude Desktop"
    assert listed[0]["scopes"] == ["workspace:read"]
    assert listed[0]["connectedAt"]
    mcp_ping(joel, tokens.access)
    assert joel.get(CONNECTIONS).json()[0]["lastUsedAt"] is not None

    assert joel.delete(f"{CONNECTIONS}/{listed[0]['id']}").status_code == 204
    assert joel.get(CONNECTIONS).json() == []
    assert mcp_ping(joel, tokens.access).status_code == 401
    refresh = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh, "client_id": tokens.client_id})
    assert refresh.json()["error"] == "invalid_grant"


def test_nobody_sees_or_revokes_another_members_connections(api, google, joel):
    connect(joel)
    created = joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"})
    assert created.status_code == 201
    tara = api()
    sign_in(tara, google, "tara@example.com", "Tara Illickal")
    connection_id = joel.get(CONNECTIONS).json()[0]["id"]

    assert tara.get(CONNECTIONS).json() == []
    assert tara.delete(f"{CONNECTIONS}/{connection_id}").status_code == 404
    assert len(joel.get(CONNECTIONS).json()) == 1


def test_removing_a_member_stops_their_token_on_the_next_call(api, google, joel):
    created = joel.post("/api/v1/invites", json={"email": "nevin@example.com", "role": "helper"})
    assert created.status_code == 201
    nevin = api()
    sign_in(nevin, google, "nevin@example.com", "Nevin")
    tokens = connect(nevin, ["workspace:read"])
    assert mcp_ping(nevin, tokens.access).status_code == 200
    nevin_id = nevin.get("/api/v1/me").json()["member"]["id"]

    assert joel.delete(f"/api/v1/members/{nevin_id}").status_code == 204

    assert mcp_ping(nevin, tokens.access).status_code == 401


def test_a_role_change_applies_on_the_next_call(api, google, joel):
    created = joel.post("/api/v1/invites", json={"email": "susan@example.com", "role": "coordinator"})
    assert created.status_code == 201
    susan = api()
    sign_in(susan, google, "susan@example.com", "Mary Karott")
    tokens = connect(susan, ["workspace:read", "workspace:write"])
    add = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "add_task", "arguments": {"title": "Flowers", "owners": ["me"]}}}
    headers = {"Authorization": f"Bearer {tokens.access}"}
    assert susan.post("/mcp", json=add, headers=headers).json()["result"].get("isError") is not True
    susan_id = susan.get("/api/v1/me").json()["member"]["id"]

    assert joel.patch(f"/api/v1/members/{susan_id}", json={"role": "helper"}).status_code == 200

    refused = susan.post("/mcp", json=add, headers=headers).json()["result"]
    assert refused["isError"] is True and "helper" in refused["content"][0]["text"]


@pytest.mark.parametrize("asked", ["workspace:read", " ".join(ALL_SCOPES)])
def test_a_refresh_issues_and_reports_the_granted_scopes_whatever_is_asked(joel, asked):
    tokens = connect(joel, ["workspace:read", "workspace:write"])

    response = joel.post("/oauth/token", data={"grant_type": "refresh_token", "refresh_token": tokens.refresh,
                                                  "client_id": tokens.client_id, "scope": asked})

    assert response.status_code == 200
    assert response.json()["scope"] == "workspace:read workspace:write"


def test_consent_shows_where_the_code_will_go(joel):
    client_id = register(joel)
    _, challenge = pkce()

    page = joel.get("/oauth/authorize", params=authorize_params(client_id, challenge)).text

    assert "claude.ai" in page
