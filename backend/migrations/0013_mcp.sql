-- The MCP server (#20): OAuth clients, the grants members give them, their
-- codes and tokens, upload links, and the activity feed that tags changes
-- with the client they came through. docs/api/mcp.md.
--
-- Codes and tokens are stored as SHA-256 hashes, like sessions, so a leaked
-- table can't be replayed.

-- A client registered itself (RFC 7591 dynamic registration). Public
-- clients only: no secrets, PKCE instead.
CREATE TABLE oauth_clients (
    id            text PRIMARY KEY,
    name          text NOT NULL,
    redirect_uris text[] NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- A member's consent to one client: a "connected client" in the app.
-- Holds the user, not the member, so the member and role are looked up on
-- every call and a role change or removal applies at once.
CREATE TABLE mcp_grants (
    id           text PRIMARY KEY,
    user_id      text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id    text NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
    client_name  text NOT NULL,
    scopes       text[] NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
);
CREATE INDEX mcp_grants_user ON mcp_grants (user_id, created_at);

-- Authorization codes: single use, ten minutes.
CREATE TABLE oauth_codes (
    id             text PRIMARY KEY,  -- SHA-256 of the code
    client_id      text NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
    user_id        text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    redirect_uri   text NOT NULL,
    code_challenge text NOT NULL,
    scopes         text[] NOT NULL,
    resource       text,
    expires_at     timestamptz NOT NULL
);

-- Access tokens (an hour) and refresh tokens (30 days, rotated on use). A
-- used refresh token stays, marked, so a replay revokes the whole grant.
CREATE TABLE mcp_tokens (
    id         text PRIMARY KEY,  -- SHA-256 of the token
    grant_id   text NOT NULL REFERENCES mcp_grants (id) ON DELETE CASCADE,
    kind       text NOT NULL CHECK (kind IN ('access', 'refresh')),
    expires_at timestamptz NOT NULL,
    used_at    timestamptz
);
CREATE INDEX mcp_tokens_grant ON mcp_tokens (grant_id);

-- Which grant uploaded a file, for the 20-an-hour MCP upload limit.
ALTER TABLE files ADD COLUMN via_grant text REFERENCES mcp_grants (id) ON DELETE SET NULL;
CREATE INDEX files_via_grant ON files (via_grant, created_at) WHERE via_grant IS NOT NULL;

-- Single-use upload pages for files too big for a tool argument: fifteen
-- minutes, then the file id they produced.
CREATE TABLE upload_links (
    id         text PRIMARY KEY,  -- SHA-256 of the link's secret
    public_id  text NOT NULL UNIQUE,  -- what the MCP client asks about
    grant_id   text NOT NULL REFERENCES mcp_grants (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    file_id    text REFERENCES files (id) ON DELETE SET NULL,
    used_at    timestamptz
);

-- What changed, by whom, and through which client (docs/openapi.yaml
-- ActivityEntry). Tasks only for now.
CREATE TABLE activity (
    id           text PRIMARY KEY,
    workspace_id text NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    -- No foreign key: like comments, entries outlive a removed member.
    actor_id     text NOT NULL,
    verb         text NOT NULL,
    object_type  text NOT NULL,
    object_id    text NOT NULL,
    label        text NOT NULL,
    field        text,
    from_value   jsonb,
    to_value     jsonb,
    via          text,
    at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_workspace ON activity (workspace_id, at DESC);
