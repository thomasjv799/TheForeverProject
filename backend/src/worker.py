"""Cloudflare Workers entry point: the only file that knows about Workers.

It turns the Worker's bindings into Settings and hands each request to the
plain FastAPI app in forever_api. Keep business logic out of here (ADR 0001:
if Python Workers ever fail us, only this file is Workers-specific).
"""

from collections.abc import Mapping
from typing import Any

from fastapi import Request
from workers import WorkerEntrypoint

from forever_api.app import create_app
from forever_api.config import Settings, google_from, hyperdrive_url, origins_from
from forever_api.storage import StoredFile


async def js_fetch_json(method: str, url: str, headers: Mapping[str, str], body: str | None) -> tuple[int, Any]:
    """Outbound HTTP through the runtime's fetch: Python can't open sockets here."""
    from js import Object, fetch
    from pyodide.ffi import to_js

    init: dict[str, Any] = {"method": method, "headers": dict(headers)}
    if body is not None:
        init["body"] = body
    response = await fetch(url, to_js(init, dict_converter=Object.fromEntries))
    try:
        data = (await response.json()).to_py()
    except Exception:  # not JSON (an HTML error page, say)
        data = None
    return response.status, data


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
        data = (await found.arrayBuffer()).to_bytes()
        metadata = getattr(found, "httpMetadata", None)
        content_type = getattr(metadata, "contentType", None) or "application/octet-stream"
        return StoredFile(data, content_type)

    async def delete(self, key: str) -> None:
        await self.bucket.delete(key)


def _var(env: Any, name: str) -> str | None:
    """A var or secret binding, or None where it isn't set."""
    return getattr(env, name, None) or None


def settings_for(request: Request) -> Settings:
    env = request.scope["env"]
    hyperdrive = env.HYPERDRIVE

    async def check_storage() -> None:
        # A missing key is fine (None); an unreachable bucket raises.
        await env.FILES.head("health-check")

    return Settings(
        database_url=hyperdrive_url(
            hyperdrive.user, hyperdrive.password, hyperdrive.host, hyperdrive.port, hyperdrive.database
        ),
        version=_var(env, "APP_VERSION") or "dev",
        check_storage=check_storage,
        google=google_from(
            _var(env, "GOOGLE_CLIENT_ID"), _var(env, "GOOGLE_CLIENT_SECRET"), _var(env, "GOOGLE_REDIRECT_URI")
        ),
        session_secret=_var(env, "SESSION_SECRET") or "",
        fetch_json=js_fetch_json,
        allowed_origins=origins_from(_var(env, "ALLOWED_ORIGINS")),
        files=R2FileStore(env.FILES),
    )


app = create_app(settings_for)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        import asgi

        return await asgi.fetch(app, request.js_object, self.env)
