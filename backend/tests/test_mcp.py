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
    # A fixed clock, so a minute boundary mid-test can't reset the counts.
    return {"rate_limit": MemoryRateLimiter({"mcp": 60, "mcp-ip": 120}, clock=lambda: 0.0)}


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


@pytest.fixture
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara Illickal", "partner")


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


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

def test_a_client_connects_and_sees_tools_with_annotations_and_schemas(joel):
    async def steps(s):
        return (await s.list_tools()).tools

    tools = {t.name: t for t in mcp(joel, ALL_SCOPES, steps)}

    assert {"list_tasks", "get_task", "add_task", "update_task", "set_task_done", "add_subtask", "set_subtask_done",
            "comment_on_task", "delete_task", "list_my_goals", "get_partner_status", "upload_file", "create_upload_link",
            "get_upload", "list_documents", "add_document", "list_shopping", "add_shopping_item", "update_shopping_item",
            "attach_shopping_file", "list_memories", "add_memory", "set_memory_photo", "list_decisions", "add_decision", "list_functions", "get_calendar",
            "add_appointment", "get_budget", "record_budget_payment", "find_guests", "get_guest_summary", "add_guest",
            "set_rsvp", "list_vendors", "add_vendor", "update_vendor", "add_vendor_payment",
            "mark_vendor_payment_paid", "get_my_challenge", "log_challenge_day"} == set(tools)
    for tool in tools.values():
        assert tool.annotations is not None and tool.output_schema is not None
    assert tools["list_tasks"].annotations.read_only_hint is True
    assert tools["add_task"].annotations.read_only_hint is False
    assert tools["delete_task"].annotations.destructive_hint is True
    assert tools["set_task_done"].annotations.idempotent_hint is True
    assert tools["attach_shopping_file"].annotations.destructive_hint is True
    assert tools["find_guests"].annotations.read_only_hint is True
    assert tools["get_my_challenge"].annotations.read_only_hint is True
    assert tools["log_challenge_day"].annotations.idempotent_hint is False  # it can add water


def test_there_are_no_tools_for_members_roles_invites_or_settings(joel):
    async def steps(s):
        return [t.name for t in (await s.list_tools()).tools]

    names = " ".join(mcp(joel, ALL_SCOPES, steps))

    for word in ("member", "invite", "role", "workspace", "setting"):
        assert word not in names


def test_a_token_lists_only_the_tools_its_scopes_allow(joel):
    async def steps(s):
        return {t.name for t in (await s.list_tools()).tools}

    names = mcp(joel, [READ], steps)

    assert names == {"list_tasks", "get_task", "list_documents", "list_shopping", "list_memories", "list_decisions", "list_functions",
                     "get_calendar", "get_budget", "find_guests", "get_guest_summary", "list_vendors"}


def test_the_output_schemas_match_the_contract():
    assert TARGET.read_text() == generate(), "docs/openapi.yaml changed: run uv run python tests/gen_mcp_schemas.py"


# ── Scopes ───────────────────────────────────────────────────────────────────

def test_a_read_only_token_cannot_write(joel):
    async def steps(s):
        return await s.call_tool("add_task", {"title": "Book the choir"})

    result = mcp(joel, [READ], steps)

    assert result.is_error
    assert "workspace:write" in text(result) and "connect again" in text(result)
    assert joel.get("/api/v1/tasks").json() == []


def test_a_token_without_myspace_cannot_reach_my_space(joel):
    joel.post("/api/v1/me/goals", json={"title": "Run 5 km", "period": "week"})

    async def steps(s):
        names = {t.name for t in (await s.list_tools()).tools}
        return names, await s.call_tool("list_my_goals", {})

    names, result = mcp(joel, [READ, WRITE], steps)

    assert "list_my_goals" not in names and "get_partner_status" not in names
    assert result.is_error and "myspace" in text(result)


def test_deleting_needs_the_delete_scope(joel):
    task = joel.post("/api/v1/tasks", json={"title": "Old idea"}).json()

    async def steps(s):
        return await s.call_tool("delete_task", {"task_id": task["id"]})

    refused = mcp(joel, [READ, WRITE], steps)
    assert refused.is_error and "workspace:delete" in text(refused)
    assert joel.get(f"/api/v1/tasks/{task['id']}").status_code == 200

    done = mcp(joel, [READ, WRITE, DELETE], steps)
    assert not done.is_error
    assert done.structured_content == {"deleted": True, "taskId": task["id"]}
    assert joel.get(f"/api/v1/tasks/{task['id']}").status_code == 404


# ── Roles, through MCP exactly as over HTTP ──────────────────────────────────

def test_a_partner_cannot_read_the_other_partners_goals_in_full(joel, tara):
    tara.post("/api/v1/me/goals", json={"title": "Secret dress fittings", "period": "month", "current": 1, "target": 3, "visibility": "private"})
    joel.post("/api/v1/me/goals", json={"title": "Run 5 km", "period": "week"})

    async def steps(s):
        return await s.call_tool("list_my_goals", {}), await s.call_tool("get_partner_status", {})

    goals, status = mcp(joel, [READ, MYSPACE], steps)

    assert [g["title"] for g in goals.structured_content["goals"]] == ["Run 5 km"]
    assert not status.is_error
    assert status.structured_content["goals"] == {"done": 0, "total": 1, "progress": 0.33}
    assert "Secret" not in json.dumps(status.structured_content)


def test_the_challenge_tools_never_start_a_challenge(joel):
    async def steps(s):
        return [await s.call_tool("get_my_challenge", {}), await s.call_tool("log_challenge_day", {"add_water_ml": 250})]

    assert all(r.is_error and "haven't started" in text(r) for r in mcp(joel, [MYSPACE], steps))


def test_a_partner_reads_and_logs_only_their_own_challenge(joel, tara):
    joel.get("/api/v1/me/challenge")
    theirs = tara.get("/api/v1/me/challenge").json()["rules"][0]["id"]

    async def steps(s):
        mine = (await s.call_tool("get_my_challenge", {})).structured_content
        walk = next(r["id"] for r in mine["rules"] if r["kind"] == "check")
        logged = await s.call_tool("log_challenge_day", {"done": {walk: True}, "water_ml": 1000, "note": "Felt good"})
        more = await s.call_tool("log_challenge_day", {"add_water_ml": 500, "note": "Slept late"})
        foreign = await s.call_tool("log_challenge_day", {"done": {theirs: True}})
        both = await s.call_tool("log_challenge_day", {"water_ml": 1, "add_water_ml": 1})
        nothing = await s.call_tool("log_challenge_day", {})
        return walk, logged.structured_content, more.structured_content, foreign, both, nothing

    walk, logged, more, foreign, both, nothing = mcp(joel, [MYSPACE], steps)

    assert logged["done"][walk] is True and logged["waterMl"] == 1000
    assert more["done"][walk] is True and more["waterMl"] == 1500 and more["note"] == "Felt good\nSlept late"
    assert foreign.is_error and "only your challenge's rule ids" in text(foreign)
    assert both.is_error and "not both" in text(both)
    assert nothing.is_error
    today = next(d for d in tara.get("/api/v1/me/challenge").json()["log"] if d["status"] == "today")
    assert today["waterMl"] == 0  # nothing of hers changed


def test_a_helper_has_no_challenge_to_log(joel, nevin):
    async def steps(s):
        return [await s.call_tool("get_my_challenge", {}), await s.call_tool("log_challenge_day", {"add_water_ml": 250})]

    assert all(r.is_error and "Only partners" in text(r) for r in mcp(nevin, [MYSPACE], steps))


def test_a_helper_sees_only_their_tasks(joel, nevin):
    nevin_id = member_id(nevin)
    joel.post("/api/v1/tasks", json={"title": "Pick up the cake", "owners": [nevin_id]})
    joel.post("/api/v1/tasks", json={"title": "Choose the menu"})

    async def steps(s):
        return await s.call_tool("list_tasks", {}), await s.call_tool("add_task", {"title": "Mine now"})

    listed, added = mcp(nevin, [READ, WRITE], steps)

    assert [t["title"] for t in listed.structured_content["tasks"]] == ["Pick up the cake"]
    assert added.is_error and "helper" in text(added)


def test_a_helper_ticks_their_own_task_done(joel, nevin):
    task = joel.post("/api/v1/tasks", json={"title": "Pick up the cake", "owners": [member_id(nevin)]}).json()

    async def steps(s):
        return await s.call_tool("set_task_done", {"task_id": task["id"]})

    result = mcp(nevin, [READ, WRITE], steps)

    assert result.structured_content["status"] == "done"


def test_a_task_the_caller_cannot_see_is_an_actionable_not_found(joel, tara):
    private = tara.post("/api/v1/tasks", json={"title": "Surprise", "visibility": "private"}).json()

    async def steps(s):
        return await s.call_tool("get_task", {"task_id": private["id"]})

    result = mcp(joel, [READ], steps)

    assert result.is_error and "list_tasks" in text(result)


# ── Tasks tools ──────────────────────────────────────────────────────────────

def test_adding_and_updating_a_task_with_owners_by_name(joel, tara):
    async def steps(s):
        added = await s.call_tool("add_task", {"title": "Book the choir", "due": "2027-01-10", "owners": ["me", "Tara"], "priority": "high"})
        updated = await s.call_tool("update_task", {"task_id": added.structured_content["id"], "due": None, "title": "Book the church choir"})
        bad = await s.call_tool("add_task", {"title": "X", "owners": ["Nobody"]})
        return added, updated, bad

    added, updated, bad = mcp(joel, [READ, WRITE], steps)

    assert sorted(added.structured_content["owners"]) == sorted([member_id(joel), member_id(tara)])
    assert updated.structured_content["due"] is None
    assert updated.structured_content["title"] == "Book the church choir"
    assert bad.is_error and "Nobody" in text(bad) and "me" in text(bad)


def test_invalid_arguments_say_what_is_wrong(joel):
    async def steps(s):
        return await s.call_tool("add_task", {"title": "", "colour": "red"})

    result = mcp(joel, [READ, WRITE], steps)

    assert result.is_error
    assert "title" in text(result) and "colour" in text(result)


def test_whats_due_this_week_and_pagination(joel):
    from forever_api.tasks import today

    soon = today().isoformat()
    for i in range(3):
        joel.post("/api/v1/tasks", json={"title": f"Soon {i}", "due": soon})
    joel.post("/api/v1/tasks", json={"title": "Done soon", "due": soon, "status": "done"})
    joel.post("/api/v1/tasks", json={"title": "Later", "due": "2099-01-01"})

    async def steps(s):
        first = await s.call_tool("list_tasks", {"view": "due_next_7_days", "limit": 2})
        rest = await s.call_tool("list_tasks", {"view": "due_next_7_days", "limit": 2, "cursor": first.structured_content["nextCursor"]})
        return first, rest

    first, rest = mcp(joel, [READ], steps)

    titles = [t["title"] for t in first.structured_content["tasks"] + rest.structured_content["tasks"]]
    assert sorted(titles) == ["Soon 0", "Soon 1", "Soon 2"]
    assert "nextCursor" not in rest.structured_content
    assert first.structured_content["people"][member_id(joel)] == "Joel Maruthodi"


def test_subtasks_and_comments(joel):
    task = joel.post("/api/v1/tasks", json={"title": "Flowers"}).json()

    async def steps(s):
        with_sub = await s.call_tool("add_subtask", {"task_id": task["id"], "title": "Call the florist"})
        sub = with_sub.structured_content["subtasks"][0]
        ticked = await s.call_tool("set_subtask_done", {"task_id": task["id"], "subtask_id": sub["id"]})
        commented = await s.call_tool("comment_on_task", {"task_id": task["id"], "text": "Lilies, not roses"})
        return ticked, commented

    ticked, commented = mcp(joel, [READ, WRITE], steps)

    assert ticked.structured_content["subtasks"][0]["done"] is True
    assert commented.structured_content["comments"][0]["text"] == "Lilies, not roses"


def test_read_only_resources(joel):
    joel.post("/api/v1/tasks", json={"title": "Late", "due": "2020-01-01"})

    async def steps(s):
        listed = (await s.list_resources()).resources
        read = await s.read_resource("workspace://tasks/overdue")
        return listed, read

    listed, read = mcp(joel, [READ], steps)

    assert "workspace://tasks/overdue" in {str(r.uri) for r in listed}
    body = json.loads(read.contents[0].text)
    assert [t["title"] for t in body["tasks"]] == ["Late"]


# ── Attribution ──────────────────────────────────────────────────────────────

def test_changes_are_tagged_with_the_member_and_the_client(joel, tara):
    async def steps(s):
        added = await s.call_tool("add_task", {"title": "Book the choir"})
        await s.call_tool("set_task_done", {"task_id": added.structured_content["id"]})
        return added

    mcp(joel, [READ, WRITE], steps)
    joel.post("/api/v1/tasks", json={"title": "Made in the app"})

    feed = tara.get("/api/v1/activity").json()
    assert [(e["verb"], e["object"]["label"], e["via"]) for e in feed] == [
        ("created", "Made in the app", None),
        ("completed", "Book the choir", "Claude Desktop"),
        ("created", "Book the choir", "Claude Desktop"),
    ]
    assert all(e["actorId"] == member_id(joel) for e in feed)
    assert feed[1]["change"] == {"field": "status", "from": "todo", "to": "done"}


def test_activity_about_a_task_shows_only_to_who_may_see_it(joel, tara, nevin):
    joel.post("/api/v1/tasks", json={"title": "Surprise for Tara", "visibility": "private"})
    joel.post("/api/v1/tasks", json={"title": "Shared"})

    assert [e["object"]["label"] for e in tara.get("/api/v1/activity").json()] == ["Shared"]
    assert nevin.get("/api/v1/activity").json() == []
    assert len(joel.get("/api/v1/activity").json()) == 2


# ── Files ────────────────────────────────────────────────────────────────────

def test_a_small_file_uploads_as_base64(joel):
    async def steps(s):
        ok = await s.call_tool("upload_file", {"name": "venue.png", "content_type": "image/png",
                                               "data_base64": base64.b64encode(PNG).decode()})
        fake = await s.call_tool("upload_file", {"name": "x.png", "content_type": "image/png",
                                                 "data_base64": base64.b64encode(b"<html>").decode()})
        big = await s.call_tool("upload_file", {"name": "big.pdf", "content_type": "application/pdf",
                                                "data_base64": base64.b64encode(b"%PDF-" + b"0" * (1024 * 1024)).decode()})
        wrong = await s.call_tool("upload_file", {"name": "a.txt", "content_type": "text/plain", "data_base64": "aGk="})
        return ok, fake, big, wrong

    ok, fake, big, wrong = mcp(joel, [READ, FILES], steps)

    assert not ok.is_error
    got = joel.get(ok.structured_content["url"])
    assert got.status_code == 200 and got.content == PNG
    assert fake.is_error and "isn't really" in text(fake)
    assert big.is_error and "create_upload_link" in text(big)
    assert wrong.is_error and "content_type" in text(wrong)


def test_a_large_file_goes_through_a_single_use_upload_link(joel):
    async def make(s):
        return (await s.call_tool("create_upload_link", {})).structured_content

    tokens = connect(joel, [READ, FILES])

    async def session(steps):
        transport = httpx2.ASGITransport(app=joel.app)
        async with httpx2.AsyncClient(transport=transport, base_url="https://testserver",
                                      headers={"Authorization": f"Bearer {tokens.access}"}) as http:
            async with streamable_http_client("https://testserver/mcp", http_client=http) as (read, write):
                async with ClientSession(read, write) as s:
                    await s.initialize()
                    return await steps(s)

    link = asyncio.run(session(make))
    path = link["url"].removeprefix("https://testserver")
    assert asyncio.run(session(lambda s: s.call_tool("get_upload", {"link_id": link["linkId"]}))).structured_content == {"status": "waiting"}

    page = joel.get(path)
    assert page.status_code == 200 and "Claude Desktop" in page.text
    pdf = b"%PDF-1.7 " + b"x" * (2 * 1024 * 1024)
    assert joel.post(path, files={"file": ("contract.pdf", pdf, "application/pdf")}).status_code == 200

    done = asyncio.run(session(lambda s: s.call_tool("get_upload", {"link_id": link["linkId"]}))).structured_content
    assert done["status"] == "uploaded" and done["file"]["name"] == "contract.pdf" and done["file"]["size"] == len(pdf)
    assert joel.get(done["file"]["url"]).content == pdf
    assert joel.post(path, files={"file": ("again.pdf", pdf, "application/pdf")}).status_code == 410
    assert joel.get(path).status_code == 410


def test_uploads_through_mcp_are_limited_to_20_an_hour(joel):
    async def steps(s):
        args = {"name": "p.png", "content_type": "image/png", "data_base64": base64.b64encode(PNG).decode()}
        return [await s.call_tool("upload_file", args) for _ in range(21)]

    results = mcp(joel, [FILES], steps)

    assert not any(r.is_error for r in results[:20])
    assert results[20].is_error and "20" in text(results[20])
    # The app's own uploads aren't counted.
    assert joel.post("/api/v1/files", files={"file": ("p.png", PNG, "image/png")}).status_code == 201


# ── Limits and transport ─────────────────────────────────────────────────────

def test_calls_are_limited_to_60_a_minute_per_connection(joel):
    tokens = connect(joel, [READ])
    headers = {"Authorization": f"Bearer {tokens.access}"}
    ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}

    codes = [joel.post("/mcp", json=ping, headers=headers).status_code for _ in range(61)]

    assert codes[:60] == [200] * 60
    assert codes[60] == 429
    other = connect(joel, [READ])
    assert joel.post("/mcp", json=ping, headers={"Authorization": f"Bearer {other.access}"}).status_code == 200


def test_mcp_writes_dont_count_against_the_apps_write_limit(api, google):
    # Covered by ratelimit.bucket_and_key returning None for /mcp; checked
    # here so a refactor can't quietly fold MCP into the IP bucket.
    from starlette.requests import Request

    from forever_api.ratelimit import bucket_and_key

    request = Request({"type": "http", "method": "POST", "path": "/mcp", "headers": [], "query_string": b"",
                       "scheme": "https", "server": ("testserver", 443)})
    assert bucket_and_key(request, "/api/v1", frozenset({"POST"})) is None


def test_get_is_not_allowed_and_unknown_versions_are_refused(joel):
    tokens = connect(joel, [READ])
    headers = {"Authorization": f"Bearer {tokens.access}"}

    assert joel.get("/mcp", headers=headers).status_code == 405
    refused = joel.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={**headers, "MCP-Protocol-Version": "1999-01-01"})
    assert refused.status_code == 400


def test_mcp_answers_browsers_from_any_origin(joel):
    preflight = joel.options("/mcp", headers={"Origin": "https://inspector.example", "Access-Control-Request-Method": "POST"})

    assert preflight.status_code == 204
    assert preflight.headers["access-control-allow-origin"] == "*"
    assert "Authorization" in preflight.headers["access-control-allow-headers"]


def test_docs_list_every_tool():
    from forever_api.mcp_tools import TOOLS

    doc = (Path(__file__).resolve().parents[2] / "docs" / "api" / "mcp.md").read_text()
    for name in TOOLS:
        assert f"`{name}`" in doc, name


# ── Module tools (documents, shopping, journey, calendar, budget, guests, vendors) ──

def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


def upload(s, name="photo.png"):
    """Inside a session: a small PNG uploaded as base64; its id."""
    return s.call_tool("upload_file", {"name": name, "content_type": "image/png", "data_base64": b64(PNG)})


def sessions(browser, scopes):
    """One connection, many sessions: run(steps) opens a session on it."""
    tokens = connect(browser, scopes)

    def run(steps):
        async def go():
            transport = httpx2.ASGITransport(app=browser.app)
            async with httpx2.AsyncClient(transport=transport, base_url="https://testserver",
                                          headers={"Authorization": f"Bearer {tokens.access}"}) as http:
                async with streamable_http_client("https://testserver/mcp", http_client=http) as (read, write):
                    async with ClientSession(read, write) as s:
                        await s.initialize()
                        return await steps(s)
        return asyncio.run(go())

    return run


def test_an_upload_becomes_a_document(joel, tara):
    async def steps(s):
        file_id = (await upload(s, "contract.png")).structured_content["id"]
        added = await s.call_tool("add_document", {"file_id": file_id, "name": "Venue contract", "folder": "Contracts"})
        again = await s.call_tool("add_document", {"file_id": file_id, "name": "Twice", "folder": "Other"})
        unknown = await s.call_tool("add_document", {"file_id": "nope", "name": "X", "folder": "Other"})
        listed = await s.call_tool("list_documents", {"folder": "Contracts"})
        return added, again, unknown, listed

    added, again, unknown, listed = mcp(joel, [READ, WRITE, FILES], steps)

    assert not added.is_error and added.structured_content["visibility"] == "shared"
    assert again.is_error and "already belongs" in text(again)
    assert unknown.is_error and "upload_file" in text(unknown)
    assert [d["name"] for d in listed.structured_content["documents"]] == ["Venue contract"]
    # The file now belongs to the document, so the other partner can open it too.
    assert tara.get(added.structured_content["file"]["url"]).content == PNG


def test_a_shopping_item_gets_its_photo_and_receipt_and_moves_on(joel, tara):
    async def steps(s):
        item = (await s.call_tool("add_shopping_item", {"title": "Wedding saree", "shopping_list": "Outfits", "price": 85000})).structured_content
        photo = await s.call_tool("attach_shopping_file", {"item_id": item["id"], "kind": "photo",
                                                            "file_id": (await upload(s)).structured_content["id"]})
        receipt = await s.call_tool("attach_shopping_file", {"item_id": item["id"], "kind": "receipt", "receipt_amount": 85000,
                                                              "file_id": (await upload(s, "bill.png")).structured_content["id"]})
        moved = await s.call_tool("update_shopping_item", {"item_id": item["id"], "stage": "ordered"})
        missing = await s.call_tool("attach_shopping_file", {"item_id": "nope", "kind": "photo",
                                                              "file_id": (await upload(s)).structured_content["id"]})
        listed = await s.call_tool("list_shopping", {"stage": "ordered"})
        return photo, receipt, moved, missing, listed

    photo, receipt, moved, missing, listed = mcp(joel, [READ, WRITE, FILES], steps)

    assert photo.structured_content["photo"]["name"] == "photo.png"
    assert receipt.structured_content["receipt"]["amount"] == 85000
    assert moved.structured_content["stage"] == "ordered"
    assert missing.is_error and "list_shopping" in text(missing)
    assert [i["title"] for i in listed.structured_content["items"]] == ["Wedding saree"]
    feed = tara.get("/api/v1/activity").json()
    assert (feed[0]["verb"], feed[0]["object"]["type"], feed[0]["via"]) == ("moved", "shopping_item", "Claude Desktop")
    assert feed[0]["change"] == {"field": "stage", "from": "idea", "to": "ordered"}


def test_a_surprise_stays_out_of_the_other_partners_feed(joel, tara):
    made(joel.post("/api/v1/shopping", json={"title": "Diamond earrings", "list": "Gifts", "hiddenFrom": member_id(tara)}))

    async def steps(s):
        return await s.call_tool("list_shopping", {})

    listed = mcp(tara, [READ], steps)

    assert listed.structured_content["items"] == []
    assert "Diamond" not in json.dumps(tara.get("/api/v1/activity").json())
    assert [e["object"]["label"] for e in joel.get("/api/v1/activity").json()] == ["Diamond earrings"]


def test_an_upload_link_for_an_item_puts_the_file_there(joel):
    item = made(joel.post("/api/v1/shopping", json={"title": "Wedding saree", "list": "Outfits"}))
    run = sessions(joel, [READ, WRITE, FILES])

    photo_link = run(lambda s: s.call_tool("create_upload_link", {"for_item": {"kind": "shopping_photo", "item_id": item["id"]}})).structured_content
    doc_link = run(lambda s: s.call_tool("create_upload_link", {"for_item": {"kind": "document", "name": "Venue contract",
                                                                            "folder": "Contracts"}})).structured_content
    assert photo_link["for"] == "The photo for Wedding saree"

    path = photo_link["url"].removeprefix("https://testserver")
    assert "The photo for Wedding saree" in joel.get(path).text
    posted = joel.post(path, files={"file": ("saree.png", PNG, "image/png")})
    assert posted.status_code == 200 and "the photo for Wedding saree" in posted.text
    pdf = b"%PDF-1.7 " + b"x" * (2 * 1024 * 1024)
    assert joel.post(doc_link["url"].removeprefix("https://testserver"), files={"file": ("c.pdf", pdf, "application/pdf")}).status_code == 200

    status = run(lambda s: s.call_tool("get_upload", {"link_id": photo_link["linkId"]})).structured_content
    assert status["status"] == "uploaded" and status["attachedTo"] == {"type": "shopping_photo", "id": item["id"]}
    assert joel.get("/api/v1/shopping").json()[0]["photo"]["name"] == "saree.png"
    docs = joel.get("/api/v1/documents").json()
    assert [(d["name"], d["folder"], d["file"]["size"]) for d in docs] == [("Venue contract", "Contracts", len(pdf))]


def test_an_upload_link_needs_write_and_a_real_item(joel):
    def make(scopes, for_item):
        return mcp(joel, scopes, lambda s: s.call_tool("create_upload_link", {"for_item": for_item}))

    no_write = make([FILES], {"kind": "memory_photo", "item_id": "x"})
    missing = make([WRITE, FILES], {"kind": "memory_photo", "item_id": "nope"})
    half_doc = make([WRITE, FILES], {"kind": "document", "name": "X"})

    assert no_write.is_error and "workspace:write" in text(no_write)
    assert missing.is_error and "list_memories" in text(missing)
    assert half_doc.is_error and "folder" in text(half_doc)


def test_a_file_whose_item_went_is_kept_and_get_upload_says_why(joel):
    item = made(joel.post("/api/v1/shopping", json={"title": "Veil", "list": "Outfits"}))
    run = sessions(joel, [READ, WRITE, FILES])
    link = run(lambda s: s.call_tool("create_upload_link", {"for_item": {"kind": "shopping_receipt", "item_id": item["id"]}})).structured_content
    assert joel.delete(f"/api/v1/shopping/{item['id']}").status_code == 204

    posted = joel.post(link["url"].removeprefix("https://testserver"), files={"file": ("bill.png", PNG, "image/png")})

    assert posted.status_code == 200 and "not added" in posted.text
    status = run(lambda s: s.call_tool("get_upload", {"link_id": link["linkId"]})).structured_content
    assert status["status"] == "uploaded" and "attachedTo" not in status and "gone" in status["attachError"]


def test_memories_with_photos(joel):
    async def steps(s):
        first = await s.call_tool("add_memory", {"title": "First coffee", "date": "2021-06", "place": "Kochi",
                                                  "photo_file_id": (await upload(s)).structured_content["id"]})
        second = await s.call_tool("add_memory", {"title": "Proposal", "date": "2026-02-14"})
        photo = await s.call_tool("set_memory_photo", {"memory_id": second.structured_content["id"],
                                                        "file_id": (await upload(s, "ring.png")).structured_content["id"]})
        bad = await s.call_tool("add_memory", {"title": "When?", "date": "last summer"})
        listed = await s.call_tool("list_memories", {})
        return first, photo, bad, listed

    first, photo, bad, listed = mcp(joel, [READ, WRITE, FILES], steps)

    assert first.structured_content["photo"]["name"] == "photo.png"
    assert photo.structured_content["photo"]["name"] == "ring.png"
    assert bad.is_error and "2023-05" in text(bad)
    assert [m["title"] for m in listed.structured_content["memories"]] == ["First coffee", "Proposal"]


def test_functions_the_calendar_and_appointments(joel, tara):
    wedding = made(joel.post("/api/v1/functions", json={"name": "Wedding", "date": "2027-02-13", "guestEvent": True}))

    async def steps(s):
        functions = await s.call_tool("list_functions", {})
        added = await s.call_tool("add_appointment", {"title": "Dress fitting", "date": "2027-01-24", "time": "16:30",
                                                       "who": ["me", "Tara"], "function_id": wedding["id"]})
        bad = await s.call_tool("add_appointment", {"title": "X", "date": "2027-01-24", "function_id": "nope"})
        cal = await s.call_tool("get_calendar", {"start": "2027-01-15", "end": "2027-02-14"})
        default = await s.call_tool("get_calendar", {"start": "2027-01-15"})
        return functions, added, bad, cal, default

    functions, added, bad, cal, default = mcp(joel, [READ, WRITE], steps)

    assert [f["name"] for f in functions.structured_content["functions"]] == ["Wedding"]
    assert sorted(added.structured_content["who"]) == sorted([member_id(joel), member_id(tara)])
    assert bad.is_error and "list_functions" in text(bad)
    assert [(e["kind"], e["title"]) for e in cal.structured_content["entries"]] == [("event", "Dress fitting"), ("function", "Wedding")]
    assert [e["title"] for e in default.structured_content["entries"]] == ["Dress fitting", "Wedding"]


def test_the_budget_and_recording_a_payment(joel, tara):
    line = made(joel.post("/api/v1/budget/categories", json={"name": "Venue", "budget": 500000}))
    item = made(joel.post(f"/api/v1/budget/categories/{line['id']}/items", json={"name": "Hall advance", "amount": 100000}))

    async def steps(s):
        sheet = await s.call_tool("get_budget", {})
        bride = next(x["id"] for x in sheet.structured_content["sources"] if x["name"] == "Bride's family")
        paid = await s.call_tool("record_budget_payment", {"item_id": item["id"], "spent": 50000, "date": "2026-12-01",
                                                            "source_id": bride})
        missing = await s.call_tool("record_budget_payment", {"item_id": "nope", "spent": 1})
        no_source = await s.call_tool("record_budget_payment", {"item_id": item["id"], "spent": 1, "source_id": "nope"})
        sheet = await s.call_tool("get_budget", {})
        return paid, missing, no_source, sheet, bride

    paid, missing, no_source, sheet, bride = mcp(joel, [READ, WRITE], steps)

    assert paid.structured_content["spent"] == 50000 and paid.structured_content["sourceId"] == bride
    assert missing.is_error and "get_budget" in text(missing)
    assert no_source.is_error and "get_budget" in text(no_source)
    assert [x["totals"]["paid"] for x in sheet.structured_content["sources"] if x["id"] == bride] == [50000]
    assert sheet.structured_content["totals"]["spent"] == 50000
    entry = tara.get("/api/v1/activity").json()[0]
    assert (entry["verb"], entry["object"]["label"], entry["via"], entry["change"]["to"]) == ("paid", "Hall advance", "Claude Desktop", 50000)


def test_guests_and_rsvps(joel):
    wedding = made(joel.post("/api/v1/functions", json={"name": "Wedding", "date": "2027-02-13", "guestEvent": True}))
    rehearsal = made(joel.post("/api/v1/functions", json={"name": "Rehearsal", "date": "2027-02-12", "guestEvent": False}))

    async def steps(s):
        first = await s.call_tool("add_guest", {"name": "Babu & Mini Kunnel", "headcount": 2, "household_name": "The Kunnels",
                                                 "side": "bride", "rsvp": {wedding["id"]: "pending"}})
        home = first.structured_content["householdId"]
        second = await s.call_tool("add_guest", {"name": "Anu Kunnel", "household_id": home, "rsvp": {wedding["id"]: "pending"}})
        neither = await s.call_tool("add_guest", {"name": "Nobody"})
        answered = await s.call_tool("set_rsvp", {"guest_id": second.structured_content["id"], "function_id": wedding["id"],
                                                   "rsvp": "yes", "whole_household": True})
        no_rsvps = await s.call_tool("set_rsvp", {"guest_id": second.structured_content["id"], "function_id": rehearsal["id"], "rsvp": "yes"})
        found = await s.call_tool("find_guests", {"q": "anu", "limit": 1})
        summary = await s.call_tool("get_guest_summary", {})
        return answered, neither, no_rsvps, found, summary

    answered, neither, no_rsvps, found, summary = mcp(joel, [READ, WRITE], steps)

    assert [g["rsvp"][wedding["id"]] for g in answered.structured_content["guests"]] == ["yes", "yes"]
    assert neither.is_error and "household_name" in text(neither)
    assert no_rsvps.is_error and "no RSVPs" in text(no_rsvps)
    assert [g["name"] for g in found.structured_content["guests"]] == ["Anu Kunnel"]
    assert summary.structured_content["confirmed"] == 3


def test_vendors_and_their_payments(joel, tara):
    async def steps(s):
        vendor = (await s.call_tool("add_vendor", {"name": "Lens & Light", "category": "Photography", "quote": 150000})).structured_content
        booked = await s.call_tool("update_vendor", {"vendor_id": vendor["id"], "status": "booked", "next_step": "Send the shot list"})
        payment = (await s.call_tool("add_vendor_payment", {"vendor_id": vendor["id"], "amount": 50000, "due": "2026-12-20",
                                                             "instalment": "Advance"})).structured_content
        paid = await s.call_tool("mark_vendor_payment_paid", {"payment_id": payment["id"], "paid_on": "2026-12-15"})
        bad = await s.call_tool("update_vendor", {"vendor_id": vendor["id"], "function_ids": ["nope"]})
        listed = await s.call_tool("list_vendors", {"status": "booked"})
        return booked, paid, bad, listed

    booked, paid, bad, listed = mcp(joel, [READ, WRITE], steps)

    assert booked.structured_content["status"] == "booked"
    assert paid.structured_content["paidOn"] == "2026-12-15"
    assert bad.is_error and "list_functions" in text(bad)
    assert [(v["name"], v["paid"], v["balance"]) for v in listed.structured_content["vendors"]] == [("Lens & Light", 50000, 100000)]
    feed = [(e["verb"], e["object"]["type"]) for e in tara.get("/api/v1/activity").json()]
    assert feed == [("paid", "vendor_payment"), ("created", "vendor_payment"), ("moved", "vendor"), ("created", "vendor")]


def test_decisions_are_logged_and_listed(joel, tara):
    vendor = made(joel.post("/api/v1/vendors", json={"name": "Kayal Caterers", "category": "Catering"}))

    async def steps(s):
        return [await s.call_tool(name, args) for name, args in [
            ("add_decision", {"question": "Which caterer?", "options": ["Malabar Feast", " Kayal Caterers "], "chosen": "Kayal Caterers",
                              "deciders": ["me", "Tara"], "date": "2026-05-02", "reason": "The appam.",
                              "link": {"type": "vendor", "id": vendor["id"]}}),
            ("add_decision", {"question": "Live music or a DJ?"}),
            ("add_decision", {"question": "Q", "options": ["A"], "chosen": "B"}),
            ("add_decision", {"question": "Q", "options": ["A", "A"]}),
            ("add_decision", {"question": "Q", "options": ["A"], "date": "2026-05-02"}),
            ("add_decision", {"question": "Q", "link": {"type": "vendor", "id": "nope"}}),
            ("list_decisions", {}),
        ]]

    caterer, music, *bad, listed = mcp(joel, [READ, WRITE], steps)

    made_ = caterer.structured_content
    assert made_["options"][1] == {"id": made_["chosenOptionId"], "label": "Kayal Caterers"}
    assert len(made_["deciders"]) == 2 and made_["date"] == "2026-05-02" and made_["link"]["label"] == "Kayal Caterers"
    assert music.structured_content["chosenOptionId"] is None and music.structured_content["reason"] == ""
    for result, word in zip(bad, ("chosen", "same", "date", "link"), strict=True):
        assert result.is_error and word in text(result), text(result)
    assert [d["question"] for d in listed.structured_content["decisions"]] == ["Live music or a DJ?", "Which caterer?"]
    assert {e["object"]["type"] for e in tara.get("/api/v1/activity").json()} == {"decision", "vendor"}


def test_a_helper_reaches_no_partners_only_module(joel, nevin):
    made(joel.post("/api/v1/vendors", json={"name": "Lens & Light", "category": "Photography"}))

    async def steps(s):
        return [await s.call_tool(name, args) for name, args in [
            ("get_budget", {}), ("list_vendors", {}), ("list_documents", {}), ("list_shopping", {}), ("list_memories", {}),
            ("list_decisions", {}), ("add_decision", {"question": "X?"}),
            ("find_guests", {}), ("add_vendor", {"name": "X", "category": "Y"}), ("add_appointment", {"title": "X", "date": "2027-01-01"}),
        ]]

    results = mcp(nevin, [READ, WRITE], steps)

    for result in results:
        assert result.is_error and "helper" in text(result), text(result)
    assert nevin.get("/api/v1/activity").json() == []


def test_a_coordinator_finds_only_their_sides_guests(api, google, joel):
    wedding = made(joel.post("/api/v1/functions", json={"name": "Wedding", "date": "2027-02-13", "guestEvent": True}))
    for name, side in (("The Kunnels", "bride"), ("The Menons", "groom")):
        home = made(joel.post("/api/v1/households", json={"name": name, "side": side}))
        made(joel.post("/api/v1/guests", json={"name": f"Someone of {name}", "householdId": home["id"], "rsvp": {wedding["id"]: "yes"}}))
    susan = join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator",
                scope={"sides": ["bride"], "functionIds": [wedding["id"]]})

    async def steps(s):
        return await s.call_tool("find_guests", {}), await s.call_tool("add_guest", {"name": "X", "household_name": "The Nairs", "side": "groom"})

    found, other_side = mcp(susan, [READ, WRITE], steps)

    assert [g["name"] for g in found.structured_content["guests"]] == ["Someone of The Kunnels"]
    assert other_side.is_error and "only on your sides: bride" in text(other_side)
    assert [h["name"] for h in joel.get("/api/v1/households").json()] == ["The Kunnels", "The Menons"]
    assert [e["object"]["label"] for e in susan.get("/api/v1/activity").json()] == ["Someone of The Kunnels"]
