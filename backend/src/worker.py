"""Cloudflare Workers entry point: the only file that knows about Workers.

It turns the Worker's bindings into Settings and hands each request to the
plain FastAPI app in forever_api. Keep business logic out of here (ADR 0001:
if Python Workers ever fail us, only this file is Workers-specific).
"""

import logging
import sys
from collections.abc import Coroutine, Mapping
from typing import Any

from fastapi import Request
from workers import WorkerEntrypoint

from forever_api import backup, jobs, logs, ratelimit
from forever_api.app import create_app
from forever_api.config import Settings, alerts_from, checkins_from, creators_from, google_from, hyperdrive_url, origins_from
from forever_api.storage import StoredFile


def _log_to_console() -> None:
    """One JSON line per event. The runtime files stdout as console.log and
    stderr as console.error, so only errors go to stderr: in Workers Logs a
    backup_written line is info, an unhandled_error line is an error."""
    below_error, errors = logging.StreamHandler(sys.stdout), logging.StreamHandler(sys.stderr)
    below_error.addFilter(lambda record: record.levelno < logging.ERROR)
    errors.setLevel(logging.ERROR)
    for handler in (below_error, errors):
        handler.setFormatter(logging.Formatter("%(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[below_error, errors], force=True)


_log_to_console()


async def js_fetch_json(method: str, url: str, headers: Mapping[str, str], body: str | None) -> tuple[int, Any]:
    """Outbound HTTP through the runtime's fetch: Python can't open sockets here.
    A caller that stops waiting (asyncio.wait_for) ends the request too."""
    from js import AbortController, Object, fetch
    from pyodide.ffi import to_js

    control = AbortController.new()
    init: dict[str, Any] = {"method": method, "headers": dict(headers), "signal": control.signal}
    if body is not None:
        init["body"] = body
    try:
        response = await fetch(url, to_js(init, dict_converter=Object.fromEntries))
        try:
            data = (await response.json()).to_py()
        except Exception:  # not JSON (an HTML error page, say)
            data = None
        return response.status, data
    finally:
        control.abort()  # nothing is left to stop unless the wait was given up


def finish_later(work: Coroutine[Any, Any, None]) -> None:
    """Settings.defer: run `work` after the response, for up to 30 seconds.
    FastAPI's background tasks aren't enough: the ASGI adapter waits for them
    before it hands over a plain response, and Slack wants its answer in three
    seconds (measured in docs/slack-check-in.md)."""
    from workers import wait_until
    from workers.asgi import run_in_background

    wait_until(run_in_background(work))


class R2FileStore:
    """forever_api.storage.FileStore over the FILES R2 binding."""

    def __init__(self, bucket: Any) -> None:
        self.bucket = bucket

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        from js import Object, Uint8Array
        from pyodide.ffi import to_js

        body = Uint8Array.new(len(data))
        body.assign(data)
        options = to_js({"httpMetadata": {"contentType": content_type}}, dict_converter=Object.fromEntries)
        await self.bucket.put(key, body, options)

    async def get(self, key: str) -> StoredFile | None:
        found = await self.bucket.get(key)
        if found is None or not hasattr(found, "arrayBuffer"):  # a miss may arrive as JS null
            return None
        raw = await found.arrayBuffer()
        # The workers SDK's binding wrapper hands back a memoryview; a bare
        # binding gives a JS ArrayBuffer.
        data = raw.to_bytes() if hasattr(raw, "to_bytes") else bytes(raw)
        metadata = getattr(found, "httpMetadata", None)
        content_type = getattr(metadata, "contentType", None) or "application/octet-stream"
        return StoredFile(data, content_type)

    async def delete(self, key: str) -> None:
        await self.bucket.delete(key)


class WorkersRateLimiter:
    """forever_api.ratelimit.RateLimiter over the rate-limit bindings; the
    limits are in wrangler.jsonc. A bucket without a binding isn't limited."""

    BINDINGS = {ratelimit.SIGN_IN: "SIGN_IN_LIMIT", ratelimit.WRITE: "WRITE_LIMIT", ratelimit.MCP: "MCP_LIMIT",
                ratelimit.MCP_IP: "MCP_IP_LIMIT", ratelimit.FEED: "FEED_LIMIT"}

    def __init__(self, env: Any) -> None:
        self.env = env

    async def allow(self, bucket: str, key: str) -> bool:
        from js import Object
        from pyodide.ffi import to_js

        binding = getattr(self.env, self.BINDINGS.get(bucket, ""), None)
        if binding is None:
            return True
        outcome = await binding.limit(to_js({"key": key}, dict_converter=Object.fromEntries))
        return bool(outcome.success)


def _var(env: Any, name: str) -> str | None:
    """A var or secret binding, or None where it isn't set."""
    return getattr(env, name, None) or None


def database_url(env: Any) -> str:
    """The database's URL, through the HYPERDRIVE binding."""
    hyperdrive = env.HYPERDRIVE
    return hyperdrive_url(hyperdrive.user, hyperdrive.password, hyperdrive.host, hyperdrive.port, hyperdrive.database)


def settings_for(request: Request) -> Settings:
    return settings_from(request.scope["env"])


def settings_from(env: Any) -> Settings:
    async def check_storage() -> None:
        # A missing key is fine (None); an unreachable bucket raises.
        await env.FILES.head("health-check")

    return Settings(
        database_url=database_url(env),
        version=_var(env, "APP_VERSION") or "dev",
        check_storage=check_storage,
        google=google_from(
            _var(env, "GOOGLE_CLIENT_ID"), _var(env, "GOOGLE_CLIENT_SECRET"), _var(env, "GOOGLE_REDIRECT_URI")
        ),
        session_secret=_var(env, "SESSION_SECRET") or "",
        fetch_json=js_fetch_json,
        allowed_origins=origins_from(_var(env, "ALLOWED_ORIGINS")),
        files=R2FileStore(env.FILES),
        rate_limit=WorkersRateLimiter(env),
        workspace_creators=creators_from(_var(env, "WORKSPACE_CREATORS")),
        alerts=alerts_from(_var(env, "RESEND_API_KEY"), _var(env, "ALERTS_FROM")),
        checkins=checkins_from(_var(env, "SLACK_BOT_TOKEN"), _var(env, "SLACK_SIGNING_SECRET"),
                               _var(env, "OPENROUTER_API_KEY"), _var(env, "OPENROUTER_MODEL")),
        defer=finish_later,
    )


app = create_app(settings_for)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        import asgi

        return await asgi.fetch(app, request.js_object, self.env)

    async def scheduled(self, *event):
        """The crons (wrangler.jsonc triggers). Takes the event's arguments loosely:
        the first is the controller, whose `cron` says which one fired."""
        cron = getattr(event[0], "cron", None) if event else None
        if cron == jobs.HOURLY_CRON:
            failed = await jobs.hourly(settings_from(self.env), jobs.scheduled_at(getattr(event[0], "scheduledTime", None)))
            if failed:
                raise RuntimeError(f"hourly jobs failed: {', '.join(failed)}")  # the cron run shows as failed too
            return
        if cron != jobs.BACKUP_CRON:
            logs.event("unknown_cron", cron=str(cron))  # still back up: missing one is worse than an extra
        await self._back_up()

    async def _back_up(self) -> None:
        """Every table to the BACKUPS bucket."""
        env = self.env

        async def put(key: str, text: str) -> None:
            from js import Object
            from pyodide.ffi import to_js

            options = to_js({"httpMetadata": {"contentType": "application/json"}}, dict_converter=Object.fromEntries)
            await env.BACKUPS.put(key, text, options)

        try:
            key = await backup.nightly(database_url(env), put)
        except Exception as exc:
            logs.failure("backup_failed", exc)
            raise  # the cron run shows as failed too
        logs.event("backup_written", key=key)
