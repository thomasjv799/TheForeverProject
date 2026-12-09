"""Cloudflare Workers entry point: the only file that knows about Workers.

It turns the Worker's bindings into Settings and hands each request to the
plain FastAPI app in forever_api. Keep business logic out of here (ADR 0001:
if Python Workers ever fail us, only this file is Workers-specific).
"""

from fastapi import Request
from workers import WorkerEntrypoint

from forever_api.app import create_app
from forever_api.config import Settings, hyperdrive_url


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
        version=getattr(env, "APP_VERSION", None) or "dev",
        check_storage=check_storage,
    )


app = create_app(settings_for)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        import asgi

        return await asgi.fetch(app, request.js_object, self.env)
