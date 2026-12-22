"""The OAuth routes the MCP authorization spec asks for (#20), at the root of
the origin: discovery metadata, registration, authorize (a consent page
behind Google sign-in), token and revoke. Logic is in forever_api.oauth.

/oauth/register, /oauth/token and /oauth/revoke take no cookies, so any
origin may call them (app.py exempts them from the cross-origin check and
sends CORS headers). The consent page uses the app's session cookie, so it
keeps the check and refuses to be framed.
"""

import html
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from forever_api import db, membership, oauth, sessions
from forever_api.problems import invite_only
from forever_api.config import Settings

router = APIRouter()

MCP_PATH = "/mcp"


def origin_of(request: Request) -> str:
    return f"{request.url.scheme}://{request.url.netloc}"


def resource_url(request: Request) -> str:
    return origin_of(request) + MCP_PATH


def _settings(request: Request) -> Settings:
    return request.app.state.settings_for(request)


def oauth_error(error: oauth.OAuthError) -> JSONResponse:
    return JSONResponse({"error": error.error, "error_description": error.description}, status_code=error.status,
                        headers={"Cache-Control": "no-store"})


# ── Discovery ────────────────────────────────────────────────────────────────

def _resource_metadata(request: Request) -> dict:
    return {
        "resource": resource_url(request),
        "authorization_servers": [origin_of(request)],
        "scopes_supported": list(oauth.SCOPES),
        "bearer_methods_supported": ["header"],
        "resource_name": "The Forever Project",
    }


@router.get("/.well-known/oauth-protected-resource")
async def protected_resource(request: Request):
    return _resource_metadata(request)


@router.get("/.well-known/oauth-protected-resource/mcp")
async def protected_resource_mcp(request: Request):
    return _resource_metadata(request)


@router.get("/.well-known/oauth-authorization-server")
async def authorization_server(request: Request):
    origin = origin_of(request)
    return {
        "issuer": origin,
        "authorization_endpoint": f"{origin}/oauth/authorize",
        "token_endpoint": f"{origin}/oauth/token",
        "registration_endpoint": f"{origin}/oauth/register",
        "revocation_endpoint": f"{origin}/oauth/revoke",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "revocation_endpoint_auth_methods_supported": ["none"],
        "scopes_supported": list(oauth.SCOPES),
        "authorization_response_iss_parameter_supported": True,
    }


# ── Registration ─────────────────────────────────────────────────────────────

@router.post("/oauth/register")
async def register(request: Request):
    try:
        body = await request.json()
    except ValueError:
        body = None
    async with db.connect(_settings(request).database_url) as conn:
        try:
            return JSONResponse(await oauth.register_client(conn, body), status_code=201, headers={"Cache-Control": "no-store"})
        except oauth.OAuthError as e:
            return oauth_error(e)


# ── Authorize ────────────────────────────────────────────────────────────────

_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · The Forever Project</title>
<style>
body{{font:15px/1.5 Inter,system-ui,sans-serif;color:#2b2623;background:#faf7f2;margin:0;display:flex;justify-content:center}}
main{{max-width:440px;margin:56px 20px}}
h1{{font:600 28px/1.2 'Playfair Display',Georgia,serif;margin:0 0 12px}}
p{{margin:0 0 20px;color:#5c534c}}
label{{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #e8e1d8}}
label:last-of-type{{border-bottom:1px solid #e8e1d8}}
input{{margin-top:4px}} code{{font-size:12px;color:#8a7f76}}
.actions{{display:flex;gap:12px;margin-top:24px}}
button{{font:inherit;padding:10px 18px;border-radius:8px;border:1px solid #2b2623;background:#fff;cursor:pointer}}
button[value=allow]{{background:#2b2623;color:#fff}}
</style></head><body><main>{body}</main></body></html>"""


def page(title: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(
        _PAGE.format(title=html.escape(title), body=body), status_code=status,
        headers={"X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Cache-Control": "no-store"},
    )


def error_page(message: str, status: int = 400) -> HTMLResponse:
    return page("Can't connect", f"<h1>Can't connect</h1><p>{html.escape(message)}</p>", status)


def _redirect(uri: str, params: dict[str, str | None]) -> RedirectResponse:
    query = urlencode({k: v for k, v in params.items() if v is not None})
    return RedirectResponse(f"{uri}{'&' if '?' in uri else '?'}{query}", 302)


def _consent_page(request: oauth.AuthorizeRequest, sealed: str, member_name: str) -> HTMLResponse:
    rows = "".join(
        f'<label><input type="checkbox" name="scope" value="{s}"{" checked" if s in oauth.DEFAULT_SCOPES else ""}>'
        f"<span>{html.escape(oauth.SCOPE_LABELS[s])}<br><code>{s}</code></span></label>"
        for s in request.requested
    )
    name = html.escape(request.client_name)
    body = (
        f"<h1>Connect {name}?</h1>"
        f"<p>{name} will act as {html.escape(member_name)}, with what your role allows. Its changes show as yours, "
        f"tagged “via {name}”. You can disconnect it any time in the app.</p>"
        f"<p>After you allow it, you'll go back to <b>{html.escape(urlsplit(request.redirect_uri).netloc)}</b>. "
        "If that isn't the app you're connecting, cancel.</p>"
        f'<form method="post" action="/oauth/authorize"><input type="hidden" name="request" value="{html.escape(sealed)}">'
        f'{rows}<div class="actions"><button name="decision" value="allow">Allow</button>'
        f'<button name="decision" value="deny">Cancel</button></div></form>'
    )
    return page(f"Connect {request.client_name}", body)


async def _signed_in(conn, request: Request) -> tuple[str, membership.Caller] | None:
    token = request.cookies.get(sessions.SESSION_COOKIE)
    if not token:
        return None
    found = await sessions.session_user(conn, token)
    caller = await membership.caller_for(conn, found.user_id) if found else None
    return (token, caller) if caller else None


async def _without_a_workspace(conn, request: Request) -> bool:
    token = request.cookies.get(sessions.SESSION_COOKIE)
    return bool(token) and await sessions.session_user(conn, token) is not None


@router.get("/oauth/authorize")
async def authorize(request: Request):
    settings = _settings(request)
    if not settings.session_secret:
        return error_page("Sign-in isn't set up on this server yet.", 503)
    async with db.connect(settings.database_url) as conn:
        try:
            checked = await oauth.check_authorize(conn, dict(request.query_params), resource_url(request))
        except oauth.ShowError as e:
            return error_page(str(e))
        except oauth.RedirectError as e:
            return _redirect(e.redirect_uri, {"error": e.error, "error_description": e.description, "state": e.state})
        signed_in = await _signed_in(conn, request)
        if signed_in is None and await _without_a_workspace(conn, request):
            # Signed in but refused a workspace (#31); signing in again won't help.
            return error_page(invite_only().title, 403)
        if signed_in is None:
            here = f"{request.url.path}?{request.url.query}"
            return RedirectResponse(f"/api/v1/auth/google/start?{urlencode({'returnTo': here})}", 302)
        token, caller = signed_in
        member = await membership.member(conn, caller.workspace_id, caller.member_id)
    return _consent_page(checked, oauth.seal_consent(settings.session_secret, checked, token), member["name"])


@router.post("/oauth/authorize")
async def decide(request: Request):
    settings = _settings(request)
    form = await request.form()
    sealed, decision = str(form.get("request", "")), form.get("decision")
    ticked = oauth.parse_scopes(" ".join(str(s) for s in form.getlist("scope")))
    async with db.connect(settings.database_url) as conn:
        signed_in = await _signed_in(conn, request)
        checked = oauth.open_consent(settings.session_secret, sealed, signed_in[0]) if signed_in else None
        if signed_in is None or checked is None:
            return error_page("This page expired or was opened in another session. Start connecting again from the app.")
        respond = {"state": checked.state, "iss": origin_of(request)}
        if decision != "allow":
            return _redirect(checked.redirect_uri, {"error": "access_denied", "error_description": "The member cancelled", **respond})
        scopes = tuple(s for s in ticked if s in checked.requested)
        if not scopes:
            return _redirect(checked.redirect_uri, {"error": "invalid_scope", "error_description": "No scopes were granted", **respond})
        code = await oauth.issue_code(conn, signed_in[1].user_id, checked, scopes)
    return _redirect(checked.redirect_uri, {"code": code, **respond})


# ── Token and revoke ─────────────────────────────────────────────────────────

@router.post("/oauth/token")
async def token(request: Request):
    form = {k: str(v) for k, v in (await request.form()).items()}
    async with db.connect(_settings(request).database_url) as conn:
        try:
            if form.get("grant_type") == "authorization_code":
                issued = await oauth.exchange_code(conn, form)
            elif form.get("grant_type") == "refresh_token":
                issued = await oauth.refresh(conn, form)
            else:
                raise oauth.OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token")
        except oauth.OAuthError as e:
            return oauth_error(e)
    return JSONResponse(issued, headers={"Cache-Control": "no-store", "Pragma": "no-cache"})


@router.post("/oauth/revoke")
async def revoke(request: Request):
    form = await request.form()
    async with db.connect(_settings(request).database_url) as conn:
        await oauth.revoke_token(conn, str(form.get("token", "")))
    return Response(status_code=200)
