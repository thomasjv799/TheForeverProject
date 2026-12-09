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
    hd = env.HYPERDRIVE
    return Settings(
        database_url=hyperdrive_url(hd.user, hd.password, hd.host, hd.port, hd.database),
        version=getattr(env, "APP_VERSION", None) or "dev",
    )


app = create_app(settings_for)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        import asgi

        return await asgi.fetch(app, request.js_object, self.env)
