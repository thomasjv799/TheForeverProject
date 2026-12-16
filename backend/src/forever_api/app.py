"""The FastAPI app. Plain Python: no Workers-only imports, so tests and the
home server run it on CPython unchanged. The Workers entry point is worker.py.
"""

from collections.abc import Callable

import asyncpg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from forever_api import db, logs, ratelimit, routes, sessions
from forever_api.config import Settings
from forever_api.problems import Problem, problem

API_PREFIX = "/api/v1"

SettingsFor = Callable[[Request], Settings]

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def create_app(settings_for: SettingsFor) -> FastAPI:
    """Build the app. settings_for reads settings per request, because on
    Workers the bindings arrive with each request."""
    app = FastAPI(title="The Forever Project API", openapi_url=None, docs_url=None, redoc_url=None)
    app.state.settings_for = settings_for

    @app.middleware("http")
    async def guard_and_renew(request: Request, call_next):
        """Refuse unsafe requests from origins we don't serve (on top of
        SameSite=Lax) and over the rate limit, send a renewed session's
        cookie with any response, and turn any unexpected error into a
        logged 500."""
        try:
            return await guarded(request, call_next)
        except Exception as exc:  # anything a route didn't turn into a problem
            logs.unhandled_error(request, exc)
            return problem(500, "/problems/internal", "Something went wrong on our side")

    async def guarded(request: Request, call_next):
        settings = settings_for(request)
        origin = request.headers.get("origin")
        if request.method in UNSAFE_METHODS and origin is not None:
            own = f"{request.url.scheme}://{request.url.netloc}"
            if origin.rstrip("/") != own and origin.rstrip("/") not in settings.allowed_origins:
                return problem(403, "/problems/cross-origin", "Requests from this origin aren't allowed")
        bucket_key = ratelimit.bucket_and_key(request, API_PREFIX, UNSAFE_METHODS)
        if settings.rate_limit and bucket_key and not await settings.rate_limit.allow(*bucket_key):
            return problem(
                429, "/problems/rate-limited", "Too many requests; try again in a minute",
                headers={"Retry-After": str(ratelimit.WINDOW_SECONDS)},
            )
        response = await call_next(request)
        renewed = getattr(request.state, "renewed_session", None)
        if renewed is not None and sessions.SESSION_COOKIE not in response.headers.get("set-cookie", ""):
            sessions.set_session_cookie(response, renewed)
        return response

    @app.exception_handler(Problem)
    async def raised_problem(_request: Request, exc: Problem):
        return exc.response()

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

    app.include_router(routes.public, prefix=API_PREFIX)
    app.include_router(routes.private, prefix=API_PREFIX)
    return app
