"""The FastAPI app. Plain Python: no Workers-only imports, so tests and the
home server run it on CPython unchanged. The Workers entry point is worker.py.
"""

from collections.abc import Callable

from fastapi import FastAPI, Request
from fastapi.responses import Response
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from forever_api import alert_pages, logs, mcp, oauth_routes, ratelimit, routes, sessions, site_pages, upload_page
from forever_api.config import Settings
from forever_api.problems import Problem, problem

API_PREFIX = "/api/v1"

SettingsFor = Callable[[Request], Settings]

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})

# Bearer-token or anonymous endpoints for MCP clients (#20): they read no
# cookies, so any origin may call them, with CORS for browser-based clients.
OPEN_PATHS = frozenset({"/mcp", "/oauth/register", "/oauth/token", "/oauth/revoke"})
CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id",
    "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
    "Access-Control-Max-Age": "86400",
}


def _open_to_any_origin(path: str) -> bool:
    return path in OPEN_PATHS or path.startswith("/.well-known/")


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
        if _open_to_any_origin(request.url.path):
            if request.method == "OPTIONS":
                return Response(status_code=204, headers=CORS_HEADERS)
            limited = await _over_limit(request, settings)
            response = limited or await call_next(request)
            response.headers.update(CORS_HEADERS)
            return response
        origin = request.headers.get("origin")
        # A mail app's own Unsubscribe button may post from anywhere. These read no cookie: the link is the permission.
        if request.method in UNSAFE_METHODS and origin is not None and not request.url.path.startswith(ratelimit.ALERT_PAGES):
            own = f"{request.url.scheme}://{request.url.netloc}"
            if origin.rstrip("/") != own and origin.rstrip("/") not in settings.allowed_origins:
                return problem(403, "/problems/cross-origin", "Requests from this origin aren't allowed")
        limited = await _over_limit(request, settings)
        if limited is not None:
            return limited
        response = await call_next(request)
        renewed = getattr(request.state, "renewed_session", None)
        if renewed is not None and sessions.SESSION_COOKIE not in response.headers.get("set-cookie", ""):
            sessions.set_session_cookie(response, renewed)
        return response

    async def _over_limit(request: Request, settings: Settings):
        """A 429 if the request's IP bucket is spent. /mcp counts per
        connection instead, once its token is known (mcp.py)."""
        bucket_key = ratelimit.bucket_and_key(request, API_PREFIX, UNSAFE_METHODS)
        if settings.rate_limit and bucket_key and not await settings.rate_limit.allow(*bucket_key):
            return problem(
                429, "/problems/rate-limited", "Too many requests; try again in a minute",
                headers={"Retry-After": str(ratelimit.WINDOW_SECONDS)},
            )
        return None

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
        # No database query: health is public and unlimited, and every query
        # spends the account's daily Hyperdrive quota (#19). So it no longer
        # says whether the Worker can reach Postgres through Hyperdrive; CI's
        # deploy poll only checks the version.
        settings = settings_for(request)
        if settings.check_storage is not None:
            try:
                await settings.check_storage()
            except Exception:  # any failure from the storage binding means "down"
                return problem(503, "/problems/unavailable", "File storage is unreachable")
        return {"status": "ok", "version": settings.version}

    app.include_router(routes.public, prefix=API_PREFIX)
    app.include_router(routes.private, prefix=API_PREFIX)
    app.include_router(oauth_routes.router)
    app.include_router(mcp.router)
    app.include_router(upload_page.router)
    app.include_router(alert_pages.router)
    app.include_router(site_pages.router)
    return app
