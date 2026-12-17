# 4. The MCP server is plain FastAPI, stateless, with its own OAuth

- Status: **Accepted** (Thomas, 2026-12-17)
- Date: 2026-12-17
- Issue: #20

## Context

#20 asks for an MCP server at `/mcp` on the same Worker and code as the API, with OAuth 2.1, dynamic client registration and Google as the upstream sign-in. ADR 0001 keeps the backend plain FastAPI so it also runs on the home server.

The MCP Python SDK isn't in the Worker's Pyodide bundle. It needs httpx, jsonschema and a server runtime. A Worker isolate also can't keep MCP sessions between requests.

## Decision

- **The transport is written by hand** (`forever_api/mcp.py`). It is Streamable HTTP and stateless: one JSON-RPC message per POST, answered as `application/json`, with no session ids and no SSE, so `GET` answers 405. The handshake versions are `2025-11-25`, `2025-06-18` and `2025-03-26`.
- **The SDK is a dev dependency only.** The tests drive the server with its real client, so the wire format is checked against the reference implementation.
- **The Worker is its own authorization server** (`oauth.py`). It reuses the app's Google session, so no new Google redirect URI has to be registered. Tokens are opaque random strings, stored hashed, like sessions. A grant holds the user, and the member and role are looked up on every call.
- **Output schemas are generated** from `openapi.yaml` into `mcp_schemas.py`, because the Worker has no YAML parser. A test fails if they drift.
- **The limit of 20 uploads an hour is counted in Postgres.** Workers rate-limit bindings only allow periods of 10 or 60 seconds. The limit of 60 calls a minute is a binding (`MCP_LIMIT`).

## Consequences

- Server-to-client features that need a stream (sampling, elicitation, progress notifications) aren't available. None of the tools needs them.
- When the newer stateless protocol (`2026-07-28`, `server/discover`) matters to clients, it is added in `mcp.py`. Until then, clients fall back to `initialize`.
- If Python Workers ever fail us (ADR 0001), only `worker.py` changes. `/mcp` runs unchanged on the home server.
