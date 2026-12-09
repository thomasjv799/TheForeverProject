"""The FastAPI app. Plain Python: no Workers-only imports, so tests and the
home server run it on CPython unchanged. The Workers entry point is worker.py.
"""

from collections.abc import Callable, Mapping

import asyncpg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from forever_api import db
from forever_api.config import Settings

API_PREFIX = "/api/v1"

SettingsFor = Callable[[Request], Settings]


def problem(
    status: int, type_: str, title: str, headers: Mapping[str, str] | None = None, **extra: object
) -> JSONResponse:
    """An RFC 9457 problem response, as docs/openapi.yaml requires for errors."""
    body = {"type": type_, "title": title, "status": status, **extra}
    return JSONResponse(
        body, status_code=status, headers=headers, media_type="application/problem+json"
    )


def create_app(settings_for: SettingsFor) -> FastAPI:
    """Build the app. settings_for reads settings per request, because on
    Workers the bindings arrive with each request."""
    app = FastAPI(title="The Forever Project API", openapi_url=None, docs_url=None, redoc_url=None)

    # FastAPI's own errors (404, 405, 422) as problem+json too.
    @app.exception_handler(HTTPException)
    async def http_problem(_request: Request, exc: HTTPException):
        return problem(
            exc.status_code, f"/problems/http-{exc.status_code}", str(exc.detail), headers=exc.headers
        )

    @app.exception_handler(RequestValidationError)
    async def validation_problem(_request: Request, exc: RequestValidationError):
        errors = [
            {"field": ".".join(str(p) for p in e["loc"]), "message": e["msg"]} for e in exc.errors()
        ]
        return problem(400, "/problems/validation", "The request is invalid", errors=errors)

    @app.get(f"{API_PREFIX}/health")
    async def health(request: Request):
        settings = settings_for(request)
        try:
            async with db.connect(settings.database_url, timeout=5) as conn:
                await conn.fetchval("SELECT 1")
        except (OSError, asyncpg.PostgresError, TimeoutError):
            return problem(503, "/problems/unavailable", "The database is unreachable")
        if settings.check_storage is not None:
            try:
                await settings.check_storage()
            except Exception:  # any failure from the storage binding means "down"
                return problem(503, "/problems/unavailable", "File storage is unreachable")
        return {"status": "ok", "version": settings.version}

    return app
