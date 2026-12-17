"""The MCP server (#20), driven by the real MCP Python SDK client over HTTP
against the test database: the same access rules as the app, scopes on
top, annotations, pagination, output schemas from the contract, uploads and
limits. docs/api/mcp.md."""

import asyncio
import base64
import json
from pathlib import Path

import httpx2
import pytest
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

from conftest import sign_in
from forever_api.ratelimit import MemoryRateLimiter
from gen_mcp_schemas import TARGET, generate
from oauth_flow import ALL_SCOPES, connect

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
READ, WRITE, MYSPACE, FILES, DELETE = ALL_SCOPES


@pytest.fixture
def settings_overrides():
    return {"rate_limit": MemoryRateLimiter({"mcp": 60})}


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena Mathew", "partner")


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


def mcp(browser, scopes, steps):
    """Connect `browser`'s member with these scopes, then run `steps(session)`
    in a real MCP client session; returns what it returns."""
    tokens = connect(browser, scopes)

    async def run():
        transport = httpx2.ASGITransport(app=browser.app)
        async with httpx2.AsyncClient(transport=transport, base_url="https://testserver",
                                      headers={"Authorization": f"Bearer {tokens.access}"}) as http:
            async with streamable_http_client("https://testserver/mcp", http_client=http) as (read, write):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    return await steps(session)

    return asyncio.run(run())


def text(result) -> str:
    return " ".join(c.text for c in result.content if c.type == "text")


# ── The handshake and the tool list ──────────────────────────────────────────

def test_a_client_connects_and_sees_tools_with_annotations_and_schemas(thomas):
    async def steps(s):
        return (await s.list_tools()).tools

    tools = {t.name: t for t in mcp(thomas, ALL_SCOPES, steps)}

    assert {"list_tasks", "get_task", "add_task", "update_task", "set_task_done", "add_subtask", "set_subtask_done",
            "comment_on_task", "delete_task", "list_my_goals", "get_partner_status", "upload_file", "create_upload_link",
            "get_upload"} == set(tools)
    for tool in tools.values():
        assert tool.annotations is not None and tool.output_schema is not None
    assert tools["list_tasks"].annotations.read_only_hint is True
    assert tools["add_task"].annotations.read_only_hint is False
    assert tools["delete_task"].annotations.destructive_hint is True
    assert tools["set_task_done"].annotations.idempotent_hint is True


def test_there_are_no_tools_for_members_roles_invites_or_settings(thomas):
    async def steps(s):
        return [t.name for t in (await s.list_tools()).tools]

    names = " ".join(mcp(thomas, ALL_SCOPES, steps))

    for word in ("member", "invite", "role", "workspace", "setting"):
        assert word not in names


def test_a_token_lists_only_the_tools_its_scopes_allow(thomas):
    async def steps(s):
        return {t.name for t in (await s.list_tools()).tools}

    names = mcp(thomas, [READ], steps)

    assert names == {"list_tasks", "get_task"}


def test_the_output_schemas_match_the_contract():
    assert TARGET.read_text() == generate(), "docs/openapi.yaml changed: run uv run python tests/gen_mcp_schemas.py"


# ── Scopes ───────────────────────────────────────────────────────────────────

def test_a_read_only_token_cannot_write(thomas):
    async def steps(s):
        return await s.call_tool("add_task", {"title": "Book the choir"})

    result = mcp(thomas, [READ], steps)

    assert result.is_error
    assert "workspace:write" in text(result) and "connect again" in text(result)
    assert thomas.get("/api/v1/tasks").json() == []


def test_a_token_without_myspace_cannot_reach_my_space(thomas):
    thomas.post("/api/v1/me/goals", json={"title": "Run 5 km", "period": "week"})

    async def steps(s):
        names = {t.name for t in (await s.list_tools()).tools}
        return names, await s.call_tool("list_my_goals", {})

    names, result = mcp(thomas, [READ, WRITE], steps)

    assert "list_my_goals" not in names and "get_partner_status" not in names
    assert result.is_error and "myspace" in text(result)


def test_deleting_needs_the_delete_scope(thomas):
    task = thomas.post("/api/v1/tasks", json={"title": "Old idea"}).json()

    async def steps(s):
        return await s.call_tool("delete_task", {"task_id": task["id"]})

    refused = mcp(thomas, [READ, WRITE], steps)
    assert refused.is_error and "workspace:delete" in text(refused)
    assert thomas.get(f"/api/v1/tasks/{task['id']}").status_code == 200

    done = mcp(thomas, [READ, WRITE, DELETE], steps)
    assert not done.is_error
    assert done.structured_content == {"deleted": True, "taskId": task["id"]}
    assert thomas.get(f"/api/v1/tasks/{task['id']}").status_code == 404


# ── Roles, through MCP exactly as over HTTP ──────────────────────────────────

def test_a_partner_cannot_read_the_other_partners_goals_in_full(thomas, helena):
    helena.post("/api/v1/me/goals", json={"title": "Secret dress fittings", "period": "month", "current": 1, "target": 3})
    thomas.post("/api/v1/me/goals", json={"title": "Run 5 km", "period": "week"})

    async def steps(s):
        return await s.call_tool("list_my_goals", {}), await s.call_tool("get_partner_status", {})

    goals, status = mcp(thomas, [READ, MYSPACE], steps)

    assert [g["title"] for g in goals.structured_content["goals"]] == ["Run 5 km"]
    assert not status.is_error
    assert status.structured_content["goals"] == {"done": 0, "total": 1, "progress": 0.33}
    assert "Secret" not in json.dumps(status.structured_content)


def test_a_helper_sees_only_their_tasks(thomas, jerin):
    jerin_id = member_id(jerin)
    thomas.post("/api/v1/tasks", json={"title": "Pick up the cake", "owners": [jerin_id]})
    thomas.post("/api/v1/tasks", json={"title": "Choose the menu"})

    async def steps(s):
        return await s.call_tool("list_tasks", {}), await s.call_tool("add_task", {"title": "Mine now"})

    listed, added = mcp(jerin, [READ, WRITE], steps)

    assert [t["title"] for t in listed.structured_content["tasks"]] == ["Pick up the cake"]
    assert added.is_error and "helper" in text(added)


def test_a_helper_ticks_their_own_task_done(thomas, jerin):
    task = thomas.post("/api/v1/tasks", json={"title": "Pick up the cake", "owners": [member_id(jerin)]}).json()

    async def steps(s):
        return await s.call_tool("set_task_done", {"task_id": task["id"]})

    result = mcp(jerin, [READ, WRITE], steps)

    assert result.structured_content["status"] == "done"


def test_a_task_the_caller_cannot_see_is_an_actionable_not_found(thomas, helena):
    private = helena.post("/api/v1/tasks", json={"title": "Surprise", "visibility": "private"}).json()

    async def steps(s):
        return await s.call_tool("get_task", {"task_id": private["id"]})

    result = mcp(thomas, [READ], steps)

    assert result.is_error and "list_tasks" in text(result)


# ── Tasks tools ──────────────────────────────────────────────────────────────

def test_adding_and_updating_a_task_with_owners_by_name(thomas, helena):
    async def steps(s):
        added = await s.call_tool("add_task", {"title": "Book the choir", "due": "2027-01-10", "owners": ["me", "Helena"], "priority": "high"})
        updated = await s.call_tool("update_task", {"task_id": added.structured_content["id"], "due": None, "title": "Book the church choir"})
        bad = await s.call_tool("add_task", {"title": "X", "owners": ["Nobody"]})
        return added, updated, bad

    added, updated, bad = mcp(thomas, [READ, WRITE], steps)

    assert sorted(added.structured_content["owners"]) == sorted([member_id(thomas), member_id(helena)])
    assert updated.structured_content["due"] is None
    assert updated.structured_content["title"] == "Book the church choir"
    assert bad.is_error and "Nobody" in text(bad) and "me" in text(bad)


def test_invalid_arguments_say_what_is_wrong(thomas):
    async def steps(s):
        return await s.call_tool("add_task", {"title": "", "colour": "red"})

    result = mcp(thomas, [READ, WRITE], steps)

    assert result.is_error
    assert "title" in text(result) and "colour" in text(result)


def test_whats_due_this_week_and_pagination(thomas):
    from forever_api.tasks import today

    soon = today().isoformat()
    for i in range(3):
        thomas.post("/api/v1/tasks", json={"title": f"Soon {i}", "due": soon})
    thomas.post("/api/v1/tasks", json={"title": "Done soon", "due": soon, "status": "done"})
    thomas.post("/api/v1/tasks", json={"title": "Later", "due": "2099-01-01"})

    async def steps(s):
        first = await s.call_tool("list_tasks", {"view": "due_next_7_days", "limit": 2})
        rest = await s.call_tool("list_tasks", {"view": "due_next_7_days", "limit": 2, "cursor": first.structured_content["nextCursor"]})
        return first, rest

    first, rest = mcp(thomas, [READ], steps)

    titles = [t["title"] for t in first.structured_content["tasks"] + rest.structured_content["tasks"]]
    assert sorted(titles) == ["Soon 0", "Soon 1", "Soon 2"]
    assert "nextCursor" not in rest.structured_content
    assert first.structured_content["people"][member_id(thomas)] == "Thomas Varghese"


def test_subtasks_and_comments(thomas):
    task = thomas.post("/api/v1/tasks", json={"title": "Flowers"}).json()

    async def steps(s):
        with_sub = await s.call_tool("add_subtask", {"task_id": task["id"], "title": "Call the florist"})
        sub = with_sub.structured_content["subtasks"][0]
        ticked = await s.call_tool("set_subtask_done", {"task_id": task["id"], "subtask_id": sub["id"]})
        commented = await s.call_tool("comment_on_task", {"task_id": task["id"], "text": "Lilies, not roses"})
        return ticked, commented

    ticked, commented = mcp(thomas, [READ, WRITE], steps)

    assert ticked.structured_content["subtasks"][0]["done"] is True
    assert commented.structured_content["comments"][0]["text"] == "Lilies, not roses"


def test_read_only_resources(thomas):
    thomas.post("/api/v1/tasks", json={"title": "Late", "due": "2020-01-01"})

    async def steps(s):
        listed = (await s.list_resources()).resources
        read = await s.read_resource("workspace://tasks/overdue")
        return listed, read

    listed, read = mcp(thomas, [READ], steps)

    assert "workspace://tasks/overdue" in {str(r.uri) for r in listed}
    body = json.loads(read.contents[0].text)
    assert [t["title"] for t in body["tasks"]] == ["Late"]


# ── Attribution ──────────────────────────────────────────────────────────────

def test_changes_are_tagged_with_the_member_and_the_client(thomas, helena):
    async def steps(s):
        added = await s.call_tool("add_task", {"title": "Book the choir"})
        await s.call_tool("set_task_done", {"task_id": added.structured_content["id"]})
        return added

    mcp(thomas, [READ, WRITE], steps)
    thomas.post("/api/v1/tasks", json={"title": "Made in the app"})

    feed = helena.get("/api/v1/activity").json()
    assert [(e["verb"], e["object"]["label"], e["via"]) for e in feed] == [
        ("created", "Made in the app", None),
        ("completed", "Book the choir", "Claude Desktop"),
        ("created", "Book the choir", "Claude Desktop"),
    ]
    assert all(e["actorId"] == member_id(thomas) for e in feed)
    assert feed[1]["change"] == {"field": "status", "from": "todo", "to": "done"}


def test_activity_about_a_task_shows_only_to_who_may_see_it(thomas, helena, jerin):
    thomas.post("/api/v1/tasks", json={"title": "Surprise for Helena", "visibility": "private"})
    thomas.post("/api/v1/tasks", json={"title": "Shared"})

    assert [e["object"]["label"] for e in helena.get("/api/v1/activity").json()] == ["Shared"]
    assert jerin.get("/api/v1/activity").json() == []
    assert len(thomas.get("/api/v1/activity").json()) == 2


# ── Files ────────────────────────────────────────────────────────────────────

def test_a_small_file_uploads_as_base64(thomas):
    async def steps(s):
        ok = await s.call_tool("upload_file", {"name": "venue.png", "content_type": "image/png",
                                               "data_base64": base64.b64encode(PNG).decode()})
        fake = await s.call_tool("upload_file", {"name": "x.png", "content_type": "image/png",
                                                 "data_base64": base64.b64encode(b"<html>").decode()})
        big = await s.call_tool("upload_file", {"name": "big.pdf", "content_type": "application/pdf",
                                                "data_base64": base64.b64encode(b"%PDF-" + b"0" * (1024 * 1024)).decode()})
        wrong = await s.call_tool("upload_file", {"name": "a.txt", "content_type": "text/plain", "data_base64": "aGk="})
        return ok, fake, big, wrong

    ok, fake, big, wrong = mcp(thomas, [READ, FILES], steps)

    assert not ok.is_error
    got = thomas.get(ok.structured_content["url"])
    assert got.status_code == 200 and got.content == PNG
    assert fake.is_error and "isn't really" in text(fake)
    assert big.is_error and "create_upload_link" in text(big)
    assert wrong.is_error and "content_type" in text(wrong)


def test_a_large_file_goes_through_a_single_use_upload_link(thomas):
    async def make(s):
        return (await s.call_tool("create_upload_link", {})).structured_content

    tokens = connect(thomas, [READ, FILES])

    async def session(steps):
        transport = httpx2.ASGITransport(app=thomas.app)
        async with httpx2.AsyncClient(transport=transport, base_url="https://testserver",
                                      headers={"Authorization": f"Bearer {tokens.access}"}) as http:
            async with streamable_http_client("https://testserver/mcp", http_client=http) as (read, write):
                async with ClientSession(read, write) as s:
                    await s.initialize()
                    return await steps(s)

    link = asyncio.run(session(make))
    path = link["url"].removeprefix("https://testserver")
    assert asyncio.run(session(lambda s: s.call_tool("get_upload", {"link_id": link["linkId"]}))).structured_content == {"status": "waiting"}

    page = thomas.get(path)
    assert page.status_code == 200 and "Claude Desktop" in page.text
    pdf = b"%PDF-1.7 " + b"x" * (2 * 1024 * 1024)
    assert thomas.post(path, files={"file": ("contract.pdf", pdf, "application/pdf")}).status_code == 200

    done = asyncio.run(session(lambda s: s.call_tool("get_upload", {"link_id": link["linkId"]}))).structured_content
    assert done["status"] == "uploaded" and done["file"]["name"] == "contract.pdf" and done["file"]["size"] == len(pdf)
    assert thomas.get(done["file"]["url"]).content == pdf
    assert thomas.post(path, files={"file": ("again.pdf", pdf, "application/pdf")}).status_code == 410
    assert thomas.get(path).status_code == 410


def test_uploads_through_mcp_are_limited_to_20_an_hour(thomas):
    async def steps(s):
        args = {"name": "p.png", "content_type": "image/png", "data_base64": base64.b64encode(PNG).decode()}
        return [await s.call_tool("upload_file", args) for _ in range(21)]

    results = mcp(thomas, [FILES], steps)

    assert not any(r.is_error for r in results[:20])
    assert results[20].is_error and "20" in text(results[20])
    # The app's own uploads aren't counted.
    assert thomas.post("/api/v1/files", files={"file": ("p.png", PNG, "image/png")}).status_code == 201


# ── Limits and transport ─────────────────────────────────────────────────────

def test_calls_are_limited_to_60_a_minute_per_connection(thomas):
    tokens = connect(thomas, [READ])
    headers = {"Authorization": f"Bearer {tokens.access}"}
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}

    codes = [thomas.post("/mcp", json=ping, headers=headers).status_code for _ in range(61)]

    assert codes[:60] == [200] * 60
    assert codes[60] == 429
    other = connect(thomas, [READ])
    assert thomas.post("/mcp", json=ping, headers={"Authorization": f"Bearer {other.access}"}).status_code == 200


def test_mcp_writes_dont_count_against_the_apps_write_limit(api, google):
    # Covered by ratelimit.bucket_and_key returning None for /mcp; checked
    # here so a refactor can't quietly fold MCP into the IP bucket.
    from starlette.requests import Request

    from forever_api.ratelimit import bucket_and_key

    request = Request({"type": "http", "method": "POST", "path": "/mcp", "headers": [], "query_string": b"",
                       "scheme": "https", "server": ("testserver", 443)})
    assert bucket_and_key(request, "/api/v1", frozenset({"POST"})) is None


def test_get_is_not_allowed_and_unknown_versions_are_refused(thomas):
    tokens = connect(thomas, [READ])
    headers = {"Authorization": f"Bearer {tokens.access}"}

    assert thomas.get("/mcp", headers=headers).status_code == 405
    refused = thomas.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={**headers, "MCP-Protocol-Version": "1999-01-01"})
    assert refused.status_code == 400


def test_mcp_answers_browsers_from_any_origin(thomas):
    preflight = thomas.options("/mcp", headers={"Origin": "https://inspector.example", "Access-Control-Request-Method": "POST"})

    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == "*"
    assert "Authorization" in preflight.headers["access-control-allow-headers"]


def test_docs_list_every_tool():
    from forever_api.mcp_tools import TOOLS

    doc = (Path(__file__).resolve().parents[2] / "docs" / "api" / "mcp.md").read_text()
    for name in TOOLS:
        assert f"`{name}`" in doc, name
