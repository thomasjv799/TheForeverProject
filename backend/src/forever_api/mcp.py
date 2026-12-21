"""The MCP endpoint (#20): `/mcp`, Streamable HTTP, stateless. docs/api/mcp.md.

Every POST carries one JSON-RPC message and gets one JSON answer; there are
no sessions (a Worker isolate couldn't keep them) and no server-sent
streams, so GET and DELETE answer 405, which the transport allows.

Every call first has its bearer token's shape checked and counts against
its client IP's 120-a-minute limit, so a flood of made-up tokens costs no
database queries (#19). Then the token is looked up, the member afresh (a
removed member or a changed role applies at once), and the call counts
against the connection's own 60-a-minute limit. Tools run as that member,
through the same domain functions and access policy as the HTTP routes, with
the client's name attached so changes show "via Claude Desktop".
"""

import dataclasses
import json
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from forever_api import db, ids, mcp_tools, membership, oauth, ratelimit
from forever_api.config import Settings
from forever_api.membership import Via
from forever_api.oauth_routes import origin_of

router = APIRouter()

# The handshake versions we speak, newest first. A client asking for another
# gets the newest, as the spec says, and decides whether to go on.
PROTOCOL_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26")
CALLS_PER_MINUTE = 60
# Per client IP, counted before the token is looked up: room for both
# partners' clients behind one address (e.g. Claude's servers). wrangler.jsonc.
CALLS_PER_MINUTE_PER_IP = 120

INSTRUCTIONS = (
    "The Forever Project is a wedding-planning workspace for one couple. You act as the signed-in member, "
    "with what their role allows: partners see everything in Our space and their own My space; coordinators "
    "and helpers see only what they're scoped to. The other partner's My space is never readable, only its "
    "status. Dates are ISO (2027-01-30) and in India time. Use list_tasks to find task ids before changing a task."
)

INVALID_TOKEN = "The access token is invalid or expired; refresh it or connect again"

PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INVALID_PARAMS = -32700, -32600, -32601, -32602


def _rpc_error(id_: Any, code: int, message: str, status: int = 200) -> JSONResponse:
    return JSONResponse({"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}, status_code=status)


def _unauthorized(request: Request, description: str | None = None) -> JSONResponse:
    challenge = f'Bearer resource_metadata="{origin_of(request)}/.well-known/oauth-protected-resource/mcp"'
    if description is not None:
        challenge += f', error="invalid_token", error_description="{description}"'
    return JSONResponse(
        {"jsonrpc": "2.0", "id": None, "error": {"code": -32001, "message": description or "Sign in to use this server"}},
        status_code=401, headers={"WWW-Authenticate": challenge},
    )


def _too_many(id_: Any, limit: int, per: str) -> JSONResponse:
    response = _rpc_error(id_, -32000, f"Too many calls: {limit} a minute are allowed {per}. Wait a minute and try again.", 429)
    response.headers["Retry-After"] = str(ratelimit.WINDOW_SECONDS)
    return response


def _bearer(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    return token.strip() if scheme.lower() == "bearer" and token.strip() else None


@router.get("/mcp")
@router.delete("/mcp")
async def no_streams():
    return Response(status_code=405, headers={"Allow": "POST"})


@router.post("/mcp")
async def endpoint(request: Request):
    settings: Settings = request.app.state.settings_for(request)
    token = _bearer(request)
    if token is None:
        return _unauthorized(request)
    if not ids.could_be_token(token):
        return _unauthorized(request, INVALID_TOKEN)
    if settings.rate_limit is not None and not await settings.rate_limit.allow(ratelimit.MCP_IP, ratelimit.client_ip(request)):
        return _too_many(None, CALLS_PER_MINUTE_PER_IP, "from this address")
    version = request.headers.get("mcp-protocol-version")
    if version is not None and version not in PROTOCOL_VERSIONS:
        return _rpc_error(None, INVALID_REQUEST, f"Unsupported MCP-Protocol-Version {version}; this server speaks {', '.join(PROTOCOL_VERSIONS)}", 400)
    try:
        message = json.loads(await request.body())
    except ValueError:
        return _rpc_error(None, PARSE_ERROR, "The body isn't JSON", 400)
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method", ""), str):
        return _rpc_error(None, INVALID_REQUEST, "Send one JSON-RPC 2.0 message per request (batches aren't supported)", 400)

    async with db.connect(settings.database_url) as conn:
        grant = await oauth.grant_for(conn, token)
        if grant is None:
            return _unauthorized(request, INVALID_TOKEN)
        caller = await membership.caller_for(conn, grant.user_id)
        if caller is None:
            return _unauthorized(request, "You are no longer a member of this workspace")
        if settings.rate_limit is not None and not await settings.rate_limit.allow(ratelimit.MCP, grant.id):
            return _too_many(message.get("id"), CALLS_PER_MINUTE, "on this connection")
        if "id" not in message or "method" not in message:
            return Response(status_code=202)  # a notification or a response: nothing to answer
        caller = dataclasses.replace(caller, via=Via(grant.client_name, grant.id))
        context = mcp_tools.Context(conn, caller, grant.scopes, settings, origin_of(request))
        id_, method, params = message["id"], message["method"], message.get("params") or {}
        if not isinstance(params, dict):
            return _rpc_error(id_, INVALID_PARAMS, "params must be an object")
        try:
            result = await _dispatch(context, method, params, request)
        except mcp_tools.RpcError as e:
            return _rpc_error(id_, e.code, e.message)
    return JSONResponse({"jsonrpc": "2.0", "id": id_, "result": result})


async def _dispatch(context: "mcp_tools.Context", method: str, params: dict[str, Any], request: Request) -> dict[str, Any]:
    if method == "initialize":
        asked = params.get("protocolVersion")
        return {
            "protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
            "capabilities": {"tools": {"listChanged": False}, "resources": {"listChanged": False}},
            "serverInfo": {"name": "forever", "title": "The Forever Project", "version": context.settings.version},
            "instructions": INSTRUCTIONS,
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": mcp_tools.list_tools(context)}
    if method == "tools/call":
        return await mcp_tools.call_tool(context, params)
    if method == "resources/list":
        return {"resources": mcp_tools.list_resources(context)}
    if method == "resources/templates/list":
        return {"resourceTemplates": []}
    if method == "resources/read":
        return await mcp_tools.read_resource(context, params)
    raise mcp_tools.RpcError(METHOD_NOT_FOUND, f"Unknown method {method}")

