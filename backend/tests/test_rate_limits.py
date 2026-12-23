"""Rate limiting (#19): sign-in and writes per client IP (Cloudflare's
cf-connecting-ip, which a client can't choose; a cookie it could).
Reads are never limited. Limits come from Settings.rate_limit (the Workers
rate-limit bindings in the cloud, MemoryRateLimiter here)."""

import asyncio

import pytest

from conftest import sign_in
from forever_api.ratelimit import MemoryRateLimiter

START = "/api/v1/auth/google/start"
TASKS = "/api/v1/tasks"


@pytest.fixture
def settings_overrides():
    # A fixed clock, so a minute boundary mid-test can't reset the counts.
    # Sign-in is two requests (start, callback), so 4 allows two sign-ins.
    return {"rate_limit": MemoryRateLimiter({"sign-in": 4, "write": 3}, clock=lambda: 0.0)}


def from_ip(ip: str) -> dict[str, str]:
    return {"cf-connecting-ip": ip}


def test_sign_in_is_limited_per_client_ip(api):
    browser = api()
    for _ in range(4):
        assert browser.get(START, headers=from_ip("203.0.113.7"), follow_redirects=False).status_code == 302

    limited = browser.get(START, headers=from_ip("203.0.113.7"), follow_redirects=False)

    assert limited.status_code == 429
    assert limited.headers["content-type"] == "application/problem+json"
    assert limited.json()["type"] == "/problems/rate-limited"
    assert limited.headers["retry-after"] == "60"
    # Someone else, elsewhere, can still sign in.
    assert browser.get(START, headers=from_ip("198.51.100.2"), follow_redirects=False).status_code == 302


def test_writes_are_limited_per_client_ip_but_reads_are_not(api, google):
    joel, tara = api(), api()
    joel.headers.update(from_ip("203.0.113.7"))
    tara.headers.update(from_ip("198.51.100.2"))
    sign_in(joel, google, "joel@example.com", "Joel")
    invited = joel.post("/api/v1/invites", json={"email": "tara@example.com", "role": "partner"})
    assert invited.status_code == 201
    sign_in(tara, google, "tara@example.com", "Tara")

    for n in range(2):  # the invite was the first write from Joel's IP
        assert joel.post(TASKS, json={"title": f"Task {n}"}).status_code == 201
    limited = joel.post(TASKS, json={"title": "One too many"})

    assert limited.status_code == 429
    assert limited.json()["type"] == "/problems/rate-limited"
    assert joel.get(TASKS).status_code == 200
    assert tara.post(TASKS, json={"title": "Tara's task"}).status_code == 201


def test_a_new_cookie_on_each_write_does_not_reset_the_limit(api):
    browser = api()
    statuses = []
    for n in range(4):
        browser.cookies.set("forever_session", f"made-up-{n}")
        statuses.append(browser.post(TASKS, json={"title": "x"}, headers=from_ip("203.0.113.9")).status_code)

    assert statuses[:3] == [401, 401, 401]  # counted, though not signed in
    assert statuses[3] == 429


def test_limits_reset_in_the_next_window():
    now = [1000.0]
    limiter = MemoryRateLimiter({"write": 1}, clock=lambda: now[0])

    allow = lambda: asyncio.run(limiter.allow("write", "k"))  # noqa: E731

    assert allow() is True
    assert allow() is False
    now[0] += 60
    assert allow() is True
