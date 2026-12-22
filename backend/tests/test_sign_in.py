"""Google sign-in, sessions and /me (#6), driven over HTTP."""

from conftest import sign_in


def test_first_sign_in_creates_the_workspace_with_you_as_partner(api, google):
    thomas = api()

    response = sign_in(thomas, google, "thomas@example.com", "Thomas Varghese", return_to="/budget")

    assert response.status_code == 302
    assert response.headers["location"] == "/budget"
    me = thomas.get("/api/v1/me")
    assert me.status_code == 200
    body = me.json()
    assert body["member"]["email"] == "thomas@example.com"
    assert body["member"]["name"] == "Thomas Varghese"
    assert body["member"]["initials"] == "TV"
    assert body["member"]["role"] == "partner"
    assert body["member"]["joinedAt"].endswith("+05:30")
    assert body["workspace"]["partnerIds"] == [body["member"]["id"]]
    assert body["workspace"]["weddingDateTime"] is None
    assert body["can"]["budget"] == "full"
    assert body["can"]["partnerStatus"] == "status"


PUBLIC_PATHS = {
    "/api/v1/health", "/api/v1/auth/google/start", "/api/v1/auth/google/callback",
    # The calendar feed's token is its credential (#22; test_calendar_feed.py).
    "/api/v1/calendar/feed/{token}.ics",
    # Slack's signature is its credential (#64; test_slack_check_in.py).
    "/api/v1/slack/events",
}


def test_every_route_but_health_and_sign_in_refuses_requests_without_a_session(api):
    from fastapi.routing import APIRoute

    from forever_api import routes as route_module

    browser = api()
    # Every route the app has: its own plus both routers' (FastAPI wraps
    # included routers, so app.routes doesn't list them directly).
    every = [(r.path, r.methods) for r in browser.app.routes if isinstance(r, APIRoute)] + [
        ("/api/v1" + r.path, r.methods)
        for router in (route_module.public, route_module.private)
        for r in router.routes
        if isinstance(r, APIRoute)
    ]
    private = [(path, methods) for path, methods in every if path not in PUBLIC_PATHS]
    assert len(private) >= 2, "no private routes found"
    for template, methods in private:
        path = template.replace("{inviteId}", "nope").replace("{memberId}", "nope")
        for method in methods or ():
            response = browser.request(method, path, json={})
            assert response.status_code == 401, f"{method} {path} -> {response.status_code}"
            assert response.headers["content-type"] == "application/problem+json"
            assert response.json()["type"] == "/problems/unauthenticated"


def test_a_made_up_session_cookie_is_refused(api):
    browser = api()
    browser.cookies.set("forever_session", "made-up", domain="testserver")

    assert browser.get("/api/v1/me").status_code == 401


def test_signing_in_again_returns_to_the_same_workspace(api, google):
    first = api()
    sign_in(first, google, "thomas@example.com", "Thomas")
    workspace_id = first.get("/api/v1/me").json()["workspace"]["id"]

    second = api()  # another device
    sign_in(second, google, "thomas@example.com", "Thomas")

    assert second.get("/api/v1/me").json()["workspace"]["id"] == workspace_id
    assert len(second.get("/api/v1/members").json()) == 1


def test_sign_out_ends_only_this_devices_session(api, google):
    laptop, phone = api(), api()
    sign_in(laptop, google, "thomas@example.com")
    sign_in(phone, google, "thomas@example.com")
    stolen = laptop.cookies.get("forever_session")

    response = laptop.post("/api/v1/auth/signout")

    assert response.status_code == 204
    assert "forever_session=" in response.headers["set-cookie"]
    assert laptop.get("/api/v1/me").status_code == 401
    # The old token is dead server-side too, not just dropped by the browser.
    replay = api()
    replay.cookies.set("forever_session", stolen, domain="testserver")
    assert replay.get("/api/v1/me").status_code == 401
    assert phone.get("/api/v1/me").status_code == 200


def test_sign_in_sends_google_a_pkce_verifier(api, google):
    sign_in(api(), google, "thomas@example.com")

    assert google.token_requests[-1]["code_verifier"]
    assert google.token_requests[-1]["grant_type"] == "authorization_code"


def test_callback_refuses_a_state_this_browser_did_not_start(api, google):
    victim = api()
    sign_in(api(), google, "attacker@example.com")  # attacker's own flow
    google.will_sign_in("attacker-code", "attacker@example.com")

    response = victim.get(
        "/api/v1/auth/google/callback", params={"code": "attacker-code", "state": "forged"},
        follow_redirects=False,
    )

    assert response.status_code == 400
    assert response.json()["type"] == "/problems/sign-in-failed"
    assert victim.get("/api/v1/me").status_code == 401


def test_an_unverified_google_email_cannot_sign_in(api, google):
    from urllib.parse import parse_qs, urlsplit

    browser = api()
    start = browser.get("/api/v1/auth/google/start", follow_redirects=False)
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    google.will_sign_in("c", "helena@example.com", email_verified=False)

    response = browser.get("/api/v1/auth/google/callback", params={"code": "c", "state": state},
                           follow_redirects=False)

    assert response.status_code == 400
    assert browser.get("/api/v1/me").status_code == 401


def test_a_code_google_rejects_is_a_400(api, google):
    from urllib.parse import parse_qs, urlsplit

    browser = api()
    start = browser.get("/api/v1/auth/google/start", follow_redirects=False)
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]

    response = browser.get("/api/v1/auth/google/callback", params={"code": "unknown", "state": state},
                           follow_redirects=False)

    assert response.status_code == 400
    assert response.json()["type"] == "/problems/sign-in-failed"


def test_return_to_must_stay_inside_the_app(api):
    browser = api()
    for target in ["https://evil.example", "//evil.example", "/\\evil.example", "evil"]:
        response = browser.get("/api/v1/auth/google/start", params={"returnTo": target},
                               follow_redirects=False)
        assert response.status_code == 400, target


def test_writes_from_a_foreign_origin_are_refused(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com")

    foreign = browser.post("/api/v1/auth/signout", headers={"Origin": "https://evil.example"})
    allowed = browser.post("/api/v1/auth/signout", headers={"Origin": "https://app.example.test"})

    assert foreign.status_code == 403
    assert allowed.status_code == 204


def test_cancelling_at_google_is_a_clear_400(api):
    from urllib.parse import parse_qs, urlsplit

    browser = api()
    start = browser.get("/api/v1/auth/google/start", follow_redirects=False)
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]

    response = browser.get("/api/v1/auth/google/callback",
                           params={"error": "access_denied", "state": state}, follow_redirects=False)

    assert response.status_code == 400
    assert response.json()["type"] == "/problems/sign-in-failed"


def age_sessions(database_url: str, days: int) -> None:
    """Test setup: pretend every session was last used `days` ago."""
    import asyncio

    import asyncpg

    async def run():
        conn = await asyncpg.connect(database_url)
        try:
            await conn.execute(
                "UPDATE sessions SET last_seen_at = now() - make_interval(days => $1)", days
            )
        finally:
            await conn.close()

    asyncio.run(run())


def test_a_session_renews_on_use_whatever_the_response(api, google, migrated_database_url):
    browser = api()
    sign_in(browser, google, "thomas@example.com")
    assert "forever_session" not in browser.get("/api/v1/me").headers.get("set-cookie", "")

    for request in [lambda: browser.get("/api/v1/me"),
                    lambda: browser.delete("/api/v1/invites/no-such-id"),  # a 404 problem
                    lambda: browser.post("/api/v1/invites", json={"email": "x@example.com", "role": "partner"})]:
        age_sessions(migrated_database_url, days=2)
        response = request()
        cookie = response.headers.get("set-cookie", "")
        assert "forever_session=" in cookie and "Max-Age=2592000" in cookie, response.status_code
