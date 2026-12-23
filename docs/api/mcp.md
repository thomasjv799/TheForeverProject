# MCP server

The backend is also an [MCP](https://modelcontextprotocol.io) server (#20), so a member can plan the wedding from Claude Desktop or any MCP client. It uses the same data and the same access rules as the apps. The OpenAPI contract ([`openapi.yaml`](../openapi.yaml)) stays HTTP-only; this page is the MCP contract.

- **Endpoint:** `{origin}/mcp` on the same Worker as the API (dev: `https://forever-api-dev.<account>.workers.dev/mcp`). Streamable HTTP, stateless: one JSON-RPC message per POST, answered as JSON. There are no sessions and no server-sent streams, so `GET` and `DELETE` answer 405. Protocol versions `2025-11-25`, `2025-06-18` and `2025-03-26`, through the `initialize` handshake.
- **Code:** `backend/src/forever_api/mcp.py` (transport), `mcp_tools.py` (tools and resources), `oauth.py` and `oauth_routes.py` (sign-in), `uploads.py` and `upload_page.py` (upload links). Tests: `backend/tests/test_mcp.py` and `test_oauth.py`, which use the real MCP Python SDK client.

## Connecting from Claude Desktop

1. In Claude Desktop, open **Settings → Connectors → Add custom connector**.
2. Name it "The Forever Project" and paste the `/mcp` URL. Leave the OAuth fields empty: Claude registers itself.
3. Click **Connect**. A browser opens on the consent page. If you aren't signed in to the app there, you sign in with Google first.
4. Tick what Claude may do. Delete is off unless you tick it. Then click **Allow**.
5. Back in Claude, the tools appear under the connector. Try "what's due this week?".

To disconnect, revoke the connection in the app (**Connected apps**), or remove the connector in Claude. Other clients (Claude Code, the MCP Inspector) connect the same way, with just the URL.

## Sign-in and tokens

The Worker is its own OAuth 2.1 authorization server. Google sign-in, the app's own session, is how a member proves who they are.

| Endpoint | What it does |
|---|---|
| `/.well-known/oauth-protected-resource` (and `…/mcp`) | RFC 9728 metadata: the resource is `{origin}/mcp` and its authorization server is `{origin}` |
| `/.well-known/oauth-authorization-server` | RFC 8414 metadata |
| `POST /oauth/register` | RFC 7591 dynamic client registration. Public clients only (`token_endpoint_auth_method: none`). Redirects must be https, or http to localhost. |
| `GET /oauth/authorize` | Without an app session it goes to Google sign-in, then comes back. With one, it shows the consent page. PKCE `S256` is required, and `resource`, if sent, must be `{origin}/mcp`. |
| `POST /oauth/token` | `authorization_code` and `refresh_token` grants |
| `POST /oauth/revoke` | RFC 7009. Revoking either token ends the connection. |

A call to `/mcp` without a valid token gets a 401 with `WWW-Authenticate: Bearer resource_metadata="…"`, which is how a client finds all of the above from the URL alone.

- Access tokens last **1 hour**. Refresh tokens last **30 days** and rotate on every use. A refresh always issues the scopes the member granted and reports them in `scope`. A `scope` sent with the refresh is ignored. A used refresh token that comes back ends the whole connection, since someone else may hold it.
- Codes and tokens are random and stored only as SHA-256 hashes.
- A connection holds the user, not the member or role. Every call looks the member up again, so removing a member or changing their role takes effect on the next call.
- Members see and revoke their own connections in the app: `GET /api/v1/me/connections` and `DELETE /api/v1/me/connections/{id}`.

## Permissions

Three layers, all of which must allow a call:

1. **Role.** Every tool runs as the member, through the same domain functions and access policy as the HTTP routes ([`access.md`](../access.md)). A helper sees only their own tasks, and a partner sees the other partner's My space only as status (the MCP tools don't read their Visible items).
2. **Scopes**, chosen on the consent screen:

   | Scope | Allows | Default |
   |---|---|---|
   | `workspace:read` | Read Our space within the member's role | on |
   | `workspace:write` | Create and update in Our space | on |
   | `myspace` | Read and change the member's own My space. Without it, My space can't be reached at all. | on |
   | `files:write` | Upload files | on |
   | `workspace:delete` | Delete single items the member may delete | **off** |

   `tools/list` shows only the tools a token's scopes allow. Calling another tool returns an error that names the missing scope and how to grant it.
3. **Never on MCP:** members, roles, invites and workspace settings. Those stay in the app only.

## Tools

Every tool has `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint: false` annotations, an input schema, and an output schema. The output schemas (Task, Goal, PartnerStatus, FileRef, Document, ShoppingItem, Memory, Decision, WeddingFunction, CalendarEntry, CalendarEvent, Budget, Payment, Guest, GuestSummary, Vendor, VendorPayment, Challenge, DayLog) come from `openapi.yaml`, through `backend/tests/gen_mcp_schemas.py`; a test fails if they drift. Lists come wrapped in an object (`{documents: [...]}`), since an output schema must be one. Ids come from the list tools. Owners and appointment attendees can be given as `me`, a member id, or a member's name. Amounts are whole rupees.

The tools are task-shaped, not one per route: what a member would ask a planner to do. Each module's tools make the same area check as its HTTP routes (partners only for documents, shopping, Our Journey, decisions, the budget and vendors; guests scoped by side for coordinators), then call the same domain functions.

### Tasks and My space

| Tool | Scope | Read-only | Destructive | Idempotent | Behind it |
|---|---|---|---|---|---|
| `list_tasks` | `workspace:read` | yes | no | yes | `tasks.list_tasks` (`GET /tasks`); views `all`, `due_today`, `overdue`, `due_next_7_days`, `mine`, `partner`, `wedding_week`; paginated with `cursor`/`nextCursor` |
| `get_task` | `workspace:read` | yes | no | yes | `tasks.get_task` (`GET /tasks/{id}`) |
| `add_task` | `workspace:write` | no | no | no | `tasks.create_task` (`POST /tasks`) |
| `update_task` | `workspace:write` | no | no | yes | `tasks.update_task` (`PATCH /tasks/{id}`) |
| `set_task_done` | `workspace:write` | no | no | yes | `tasks.update_task` with `status` (`PATCH /tasks/{id}`) |
| `add_subtask` | `workspace:write` | no | no | no | `tasks.add_subtask` (`POST /tasks/{id}/subtasks`) |
| `set_subtask_done` | `workspace:write` | no | no | yes | `tasks.update_subtask` (`PATCH /tasks/{id}/subtasks/{id}`) |
| `comment_on_task` | `workspace:write` | no | no | no | `tasks.add_comment` (`POST /tasks/{id}/comments`) |
| `delete_task` | `workspace:delete` | no | **yes** | yes | `tasks.delete_task` (`DELETE /tasks/{id}`) |
| `list_my_goals` | `myspace` | yes | no | yes | `myspace.list_goals` (`GET /me/goals`) |
| `get_partner_status` | `myspace` | yes | no | yes | `myspace.partner_status` (`GET /partner/status`), numbers only |
| `get_my_challenge` | `myspace` | yes | no | yes | `challenge.get_challenge` (`GET /me/challenge`): the caller's own Forever Challenge, never the partner's. Neither tool starts one; opening it in the app does |
| `log_challenge_day` | `myspace` | no | no | no | `challenge.log_day` (`PUT /me/challenge/days/{date}`), today unless `date` says otherwise. `add_water_ml` adds to the day's water and `note` goes below any note already there |

With these two, Claude can do the daily check-in without Slack: "log my day: walked, 500 ml more water".

### Documents, shopping, Our Journey and decisions

| Tool | Scope | Read-only | Destructive | Idempotent | Behind it |
|---|---|---|---|---|---|
| `list_documents` | `workspace:read` | yes | no | yes | `documents.list_documents` (`GET /documents`), optional `folder` |
| `add_document` | `workspace:write` | no | no | no | `documents.create_document` (`POST /documents`): an upload's `file_id` becomes a document |
| `list_shopping` | `workspace:read` | yes | no | yes | `shopping.list_items` (`GET /shopping`); surprises hidden from the caller aren't listed |
| `add_shopping_item` | `workspace:write` | no | no | no | `shopping.create_item` (`POST /shopping`), optional `photo_file_id` |
| `update_shopping_item` | `workspace:write` | no | no | yes | `shopping.update_item` (`PATCH /shopping/{id}`): stage, price, store, dates |
| `attach_shopping_file` | `workspace:write` | no | **yes** | yes | `shopping.update_item` with `photoFileId` or `receiptFileId`; replaces (and deletes) the old file |
| `list_memories` | `workspace:read` | yes | no | yes | `journey.list_memories` (`GET /memories`) |
| `add_memory` | `workspace:write` | no | no | no | `journey.create_memory` (`POST /memories`), optional `photo_file_id` |
| `set_memory_photo` | `workspace:write` | no | **yes** | yes | `journey.update_memory` with `photoFileId`; replaces (and deletes) the old photo |
| `list_decisions` | `workspace:read` | yes | no | yes | `decisions.list_decisions` (`GET /decisions`) |
| `add_decision` | `workspace:write` | no | no | no | `decisions.create_decision` (`POST /decisions`); `chosen` is the option's text, left out while the decision is open |

### Functions and the calendar

| Tool | Scope | Read-only | Destructive | Idempotent | Behind it |
|---|---|---|---|---|---|
| `list_functions` | `workspace:read` | yes | no | yes | `calendar.list_functions` (`GET /functions`) |
| `get_calendar` | `workspace:read` | yes | no | yes | `calendar.get_calendar` (`GET /calendar`); `end` defaults to 30 days after `start` |
| `add_appointment` | `workspace:write` | no | no | no | `calendar.create_event` (`POST /events`), partners only |

### Budget, guests and vendors

| Tool | Scope | Read-only | Destructive | Idempotent | Behind it |
|---|---|---|---|---|---|
| `get_budget` | `workspace:read` | yes | no | yes | `budget.get_budget` (`GET /budget`) |
| `record_budget_payment` | `workspace:write` | no | no | no | `budget.create_payment` (`POST /budget/items/{id}/payments`) |
| `find_guests` | `workspace:read` | yes | no | yes | `guests.list_guests` (`GET /guests`), with `q`, `side`, `function_id`, `rsvp`, `tag`; paginated |
| `get_guest_summary` | `workspace:read` | yes | no | yes | `guests.summary` (`GET /guests/summary`) |
| `add_guest` | `workspace:write` | no | no | no | `guests.create_guest` (`POST /guests`), into a household or a new one (`guests.create_household`) |
| `set_rsvp` | `workspace:write` | no | no | yes | `guests.set_rsvp` (`PUT /guests/{id}/rsvp/{fn}`), or with `whole_household` `guests.set_household_rsvp` |
| `list_vendors` | `workspace:read` | yes | no | yes | `vendors.list_vendors` (`GET /vendors`) |
| `add_vendor` | `workspace:write` | no | no | no | `vendors.create_vendor` (`POST /vendors`) |
| `update_vendor` | `workspace:write` | no | no | yes | `vendors.update_vendor` (`PATCH /vendors/{id}`) |
| `add_vendor_payment` | `workspace:write` | no | no | no | `vendors.create_payment` (`POST /vendors/{id}/payments`) |
| `mark_vendor_payment_paid` | `workspace:write` | no | no | yes | `vendors.update_payment` with `paidOn` (`PATCH /vendor-payments/{id}`) |

### Files

| Tool | Scope | Read-only | Destructive | Idempotent | Behind it |
|---|---|---|---|---|---|
| `upload_file` | `files:write` | no | no | no | `files.upload` (`POST /files`), base64, up to 1 MB |
| `create_upload_link` | `files:write` (and `workspace:write` with `for_item`) | no | no | no | `uploads.create_link` |
| `get_upload` | `files:write` | yes | no | yes | `uploads.link_status` |

Not on MCP yet: deleting anything but a task, run-sheets, logistics (rooms, pickups, seating, check-in), contributions, budget lines and columns, the guest CSV import, the honeymoon, and the rest of My space (challenge rules and photos, grooming, habits, journal).

## Resources

Read-only views, with the `workspace:read` scope, as JSON (`{tasks, people}`, up to 100 tasks):

- `workspace://tasks/overdue`
- `workspace://tasks/today`
- `workspace://tasks/this-week` (due in the next 7 days, not done)
- `workspace://tasks/mine`

## Files

MCP and the app share one upload service (`files.upload`). It stores files in R2 (MinIO at home), and downloads are authorised against the item that owns the file.

- Allowed types are JPEG, PNG, HEIC, WebP and PDF, up to **15 MB**. The first bytes must match the declared type (415 otherwise).
- Small files, up to 1 MB, go as base64 in `upload_file`.
- For bigger files, `create_upload_link` returns a single-use link to an upload page that works for **15 minutes**. The member opens it and picks the file, then the client calls `get_upload` with the `linkId`.
- Every file must belong to an item. An upload stays the uploader's alone until an item takes it, and it is deleted after 24 hours if nothing does. Pass the upload's id to `add_document`, `attach_shopping_file`, `add_shopping_item`, `add_memory` or `set_memory_photo`. An item takes only an upload of the caller's that nothing has taken yet.
- An upload link can be for one item: give `create_upload_link` a `for_item` (`shopping_photo`, `shopping_receipt` or `memory_photo` with an `item_id`, or `document` with a `name` and `folder`). This needs `workspace:write` as well. The item is checked when the link is made, and the page says what the file is for. The file goes to the item as soon as it arrives. If the item can't take it by then (it was deleted, or the member's role changed), the file is kept unattached. `get_upload` then returns `attachError`, and the member has 24 hours to attach it in the app. Otherwise `get_upload` returns `attachedTo: {type, id}`.

## Limits

- **60 calls a minute per connection** (the `MCP_LIMIT` rate-limit binding) and **120 a minute per client IP** (`MCP_IP_LIMIT`). The IP count comes first, before the token is looked up, so made-up tokens can't spend database queries; a token that isn't 43 base64url characters is refused without one. Over either limit, the answer is HTTP 429 with `Retry-After: 60` and a JSON-RPC error that says to wait a minute.
- **20 uploads an hour per connection**, counted in Postgres (`files.via_grant`).
- These limits are separate from the apps' per-IP limits. `/mcp` isn't counted in the write bucket. `/oauth/*` counts toward the sign-in bucket.

## Attribution

Changes are recorded as the member and tagged with the client. The feed (`GET /api/v1/activity`) has `via: "Claude Desktop"` on entries made through MCP, and the app shows "Thomas, via Claude Desktop". The domain functions record their own entries, so the app's changes show up as well, with `via: null`. Recorded so far:

- tasks;
- documents and memories added, decisions logged;
- shopping items added, changed or moved between stages;
- appointments added;
- budget payments;
- guests added and RSVPs;
- vendors added, changed or moved;
- vendor payments added or paid.

An entry shows to whoever may see its item now, under the same rule as the item. A shopping surprise's entries stay hidden from the partner it's hidden from, a coordinator sees only entries about their own sides' guests, and vendor and budget entries are for partners only. The member who made a change always sees its entry.

## Errors

- **Bad tool arguments, a missing scope, something the role can't do, or an unknown id:** the result has `isError: true` and a message that says what was wrong and what to do (for example "Call list_tasks to find the right id").
- **Unknown tool or method:** a JSON-RPC error.
- **Bad or expired token:** HTTP 401 with `error="invalid_token"`. The client should refresh or reconnect.
