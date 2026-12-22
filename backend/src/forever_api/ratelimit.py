"""Rate limiting (#19). Two buckets by client IP: "sign-in" (the Google
flow and the MCP OAuth routes) and "write" (POST, PUT, PATCH, DELETE). Reads
aren't limited, except calendar-feed fetches ("feed", #22, per client IP:
the feed needs no session). Calls to /mcp count twice (#20, mcp.py): "mcp-ip" per client
IP before the token is looked up, so made-up tokens can't spend database
queries, then "mcp" per connection.

Keys are the IP Cloudflare saw (cf-connecting-ip), never a cookie: a client
could send a new made-up cookie with every request and so never be counted.

The limits live with the limiter: the Workers rate-limit bindings in the
cloud (wrangler.jsonc, worker.py), MemoryRateLimiter in tests. A plain
process (main.py) has none. A limiter only answers "may this key go ahead?".
"""

import time
from collections.abc import Callable
from typing import Protocol

from fastapi import Request

SIGN_IN = "sign-in"
WRITE = "write"
MCP = "mcp"
MCP_IP = "mcp-ip"
# Calendar-feed fetches (#22), per client IP: the feed needs no session, so
# this is what stops made-up tokens spending database queries.
FEED = "feed"
# The pages behind links in alert emails (#64): no session either, so opening one counts as a feed fetch does.
ALERT_PAGES = "/api/v1/alerts/"
# Every bucket counts per minute (the Workers bindings allow 10 s or 60 s).
WINDOW_SECONDS = 60


class RateLimiter(Protocol):
    async def allow(self, bucket: str, key: str) -> bool: ...


class MemoryRateLimiter:
    """Fixed one-minute windows in memory: for one process, not a fleet."""

    def __init__(self, limits: dict[str, int], clock: Callable[[], float] = time.monotonic) -> None:
        self.limits = limits
        self.clock = clock
        self.counts: dict[tuple[str, str, int], int] = {}

    async def allow(self, bucket: str, key: str) -> bool:
        limit = self.limits.get(bucket)
        if limit is None:
            return True
        window = int(self.clock() // WINDOW_SECONDS)
        # Forget earlier windows, so memory stays bounded.
        self.counts = {k: v for k, v in self.counts.items() if k[2] == window}
        n = self.counts.get((bucket, key, window), 0) + 1
        self.counts[(bucket, key, window)] = n
        return n <= limit


def client_ip(request: Request) -> str:
    """Cloudflare's view of the client, else the socket's."""
    return request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "unknown")


def bucket_and_key(request: Request, api_prefix: str, unsafe_methods: frozenset[str]) -> tuple[str, str] | None:
    """Which bucket a request counts against, and as whom; None if it isn't
    limited. /mcp isn't counted here: it has its own bucket (mcp.py, #20),
    apart from the apps' limits."""
    path = request.url.path
    if path.startswith(f"{api_prefix}/auth/") or path.startswith("/oauth/"):
        return SIGN_IN, client_ip(request)
    if path == "/mcp":
        return None
    if path.startswith(f"{api_prefix}/calendar/feed/"):
        return FEED, client_ip(request)
    if path.startswith(ALERT_PAGES) and request.method not in unsafe_methods:
        return FEED, client_ip(request)
    if request.method in unsafe_methods:
        return WRITE, client_ip(request)
    return None
