"""Requests nobody signed in for cost no database queries (#19).

Every query goes through Hyperdrive, whose daily quota is per account, so
public or bogus requests mustn't be able to spend it. These tests point the
app at a database that isn't there: an answer other than a 500 proves no
connection was opened.
"""

import pytest
from fastapi.testclient import TestClient

from conftest import UNREACHABLE_DATABASE_URL
from forever_api import ids
from forever_api.app import create_app
from forever_api.config import Settings
from forever_api.ratelimit import MemoryRateLimiter

WELL_FORMED = "A" * 43
MALFORMED = [
    "made-up",
    "A" * 42,
    "A" * 44,
    "A" * 42 + "=",
    "A" * 42 + "+",
    "A" * 42 + "/",
    "A" * 42 + ".",
    "A" * 42 + "~",
    "A" * 41 + "'",
    " " + "A" * 42,
]


def without_a_database(**overrides) -> TestClient:
    settings = Settings(database_url=UNREACHABLE_DATABASE_URL, version="abc123", **overrides)
    return TestClient(create_app(lambda _request: settings), base_url="https://testserver", raise_server_exceptions=False)


def mcp_ping(client: TestClient, token: str, ip: str = "203.0.113.7"):
    return client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"},
                       headers={"Authorization": f"Bearer {token}", "cf-connecting-ip": ip})


# ── The token shape ─────────────────────────────────────────────────────────

def test_every_minted_token_has_the_shape_that_is_checked():
    for _ in range(2000):
        assert ids.could_be_token(ids.new_token())


@pytest.mark.parametrize("value", MALFORMED)
def test_anything_else_is_not_a_token(value):
    assert not ids.could_be_token(value)


# ── Session cookies ─────────────────────────────────────────────────────────

@pytest.mark.parametrize("cookie", MALFORMED)
def test_a_cookie_that_cannot_be_a_session_is_refused_without_a_query(cookie):
    client = without_a_database()
    client.cookies.set("forever_session", cookie)

    response = client.get("/api/v1/me")

    assert response.status_code == 401
    assert response.json()["type"] == "/problems/unauthenticated"


def test_a_well_formed_cookie_is_still_looked_up():
    # The shape check isn't the whole check: this one goes on to the
    # database, which isn't there.
    client = without_a_database()
    client.cookies.set("forever_session", WELL_FORMED)

    assert client.get("/api/v1/me").status_code == 500


# ── /mcp bearer tokens ──────────────────────────────────────────────────────

@pytest.mark.parametrize("token", MALFORMED)
def test_an_mcp_token_that_cannot_be_one_is_refused_without_a_query(token):
    response = mcp_ping(without_a_database(), token)

    assert response.status_code == 401
    # The same answer as an unknown or expired token, so a client refreshes.
    assert 'error="invalid_token"' in response.headers["www-authenticate"]


def test_mcp_counts_the_client_ip_before_looking_the_token_up():
    # A limit of zero: no call may go ahead, so none may reach the database.
    client = without_a_database(rate_limit=MemoryRateLimiter({"mcp-ip": 0}, clock=lambda: 0.0))

    response = mcp_ping(client, WELL_FORMED)

    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"
    assert response.json()["error"]["message"].startswith("Too many calls")


def test_made_up_mcp_tokens_from_one_ip_are_limited_and_other_ips_are_not(migrated_database_url):
    settings = Settings(database_url=migrated_database_url, version="test",
                        rate_limit=MemoryRateLimiter({"mcp": 60, "mcp-ip": 3}, clock=lambda: 0.0))
    client = TestClient(create_app(lambda _request: settings), base_url="https://testserver")

    statuses = [mcp_ping(client, ids.new_token()).status_code for _ in range(4)]

    assert statuses == [401, 401, 401, 429]  # a new token each time doesn't reset the count
    assert mcp_ping(client, ids.new_token(), ip="198.51.100.2").status_code == 401


# ── Health ──────────────────────────────────────────────────────────────────

def test_health_answers_the_version_without_the_database():
    response = without_a_database().get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


# ── Other readers of a cookie or a secret in the URL ────────────────────────

def test_the_mcp_consent_page_does_not_look_up_a_made_up_session():
    import asyncio

    from forever_api import sessions

    class NoQueries:
        def __getattr__(self, name):
            raise AssertionError(f"queried the database ({name})")

    assert asyncio.run(sessions.session_user(NoQueries(), "made-up")) is None  # type: ignore[arg-type]


@pytest.mark.parametrize("method", ["get", "post"])
def test_a_made_up_upload_link_is_gone_without_a_query(method):
    client = without_a_database()

    response = getattr(client, method)("/upload/made-up", **({"files": {"file": ("a.png", b"x", "image/png")}} if method == "post" else {}))

    assert response.status_code == 410


# ── The calendar feed (#22) ─────────────────────────────────────────────────

@pytest.mark.parametrize("token", MALFORMED)
def test_a_feed_token_that_cannot_be_one_is_a_404_without_a_query(token):
    response = without_a_database().get(f"/api/v1/calendar/feed/{token}.ics")

    assert response.status_code == 404


def test_feed_fetches_are_counted_per_client_ip_before_the_token_is_looked_up():
    client = without_a_database(rate_limit=MemoryRateLimiter({"feed": 0}, clock=lambda: 0.0))

    response = client.get(f"/api/v1/calendar/feed/{WELL_FORMED}.ics", headers={"cf-connecting-ip": "203.0.113.7"})

    assert response.status_code == 429
    assert response.json()["type"] == "/problems/rate-limited"
