"""Rate limiting (#19). Two buckets: "sign-in" (the Google flow, by client
IP) and "write" (POST, PUT, PATCH, DELETE, by session, else by IP). Reads
aren't limited.

The limits themselves live with the limiter: the Workers rate-limit bindings
in the cloud (wrangler.jsonc, worker.py), MemoryRateLimiter for a plain
process and tests. A limiter only answers "may this key go ahead?".
"""

import hashlib
import time
from collections.abc import Callable
from typing import Protocol

from fastapi import Request

from forever_api import sessions

SIGN_IN = "sign-in"
WRITE = "write"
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
    """Which bucket a request counts against, and as whom; None if it isn't limited."""
    if request.url.path.startswith(f"{api_prefix}/auth/"):
        return SIGN_IN, f"ip:{client_ip(request)}"
    if request.method in unsafe_methods:
        token = request.cookies.get(sessions.SESSION_COOKIE)
        if token:
            # Hashed: the limiter (and its storage) never sees a usable token.
            return WRITE, "session:" + hashlib.sha256(token.encode()).hexdigest()
        return WRITE, f"ip:{client_ip(request)}"
    return None
