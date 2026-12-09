"""The FastAPI app. Plain Python: no Workers-only imports, so tests and the
home server run it on CPython unchanged. The Workers entry point is worker.py.
"""

from collections.abc import Callable

import asyncpg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from forever_api.config import Settings

API_PREFIX = "/api/v1"

SettingsFor = Callable[[Request], Settings]


def problem(status: int, type_: str, title: str, detail: str | None = None) -> JSONResponse:
    """An RFC 9457 problem response, as docs/openapi.yaml requires for errors."""
    body: dict[str, object] = {"type": type_, "title": title, "status": status}
    if detail:
        body["detail"] = detail
    return JSONResponse(body, status_code=status, media_type="application/problem+json")


def create_app(settings_for: SettingsFor) -> FastAPI:
    """Build the app. settings_for reads settings per request, because on
    Workers the bindings arrive with each request."""
    app = FastAPI(title="The Forever Project API", openapi_url=None, docs_url=None, redoc_url=None)

    @app.get(f"{API_PREFIX}/health")
    async def health(request: Request):
        settings = settings_for(request)
        try:
            conn = await asyncpg.connect(settings.database_url, timeout=5)
            try:
                await conn.fetchval("SELECT 1")
            finally:
                await conn.close()
        except (OSError, asyncpg.PostgresError, TimeoutError):
            return problem(503, "/problems/unavailable", "The database is unreachable")
        return {"status": "ok", "version": settings.version}

    return app
