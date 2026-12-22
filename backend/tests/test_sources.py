"""Sources and Contributions (#34): the editable list of where money comes
from, what each Source pledged, the budget sheet's payments naming a Source,
per-Source pledged and paid totals, and the coordinator's side scope
(docs/access.md: Budget sources and contributions)."""

import pytest

from conftest import sign_in

BUDGET = "/api/v1/budget"
SOURCES = f"{BUDGET}/sources"
CONTRIBUTIONS = f"{BUDGET}/contributions"
SEEDED = ["Couple", "Bride's family", "Groom's family"]


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


def sources(browser):
    response = browser.get(SOURCES)
    assert response.status_code == 200, response.text
    return response.json()


def source(browser, name):
    return next(s for s in sources(browser) if s["name"] == name)


def payment_on_new_item(browser, **fields):
    line = made(browser.post(f"{BUDGET}/categories", json={"name": "Venue", "budget": 500000}))
    item = made(browser.post(f"{BUDGET}/categories/{line['id']}/items", json={"name": "Hall", "amount": 100000}))
    return made(browser.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 0, **fields}))


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


# ── The list ─────────────────────────────────────────────────────────────────

def test_a_new_workspace_starts_with_the_couple_and_both_families(thomas):
    listed = sources(thomas)
    assert [(s["name"], s["side"], s["totals"]) for s in listed] == [
        ("Couple", None, {"pledged": 0, "paid": 0}),
        ("Bride's family", "bride", {"pledged": 0, "paid": 0}),
        ("Groom's family", "groom", {"pledged": 0, "paid": 0}),
    ]
    assert [s["name"] for s in thomas.get(BUDGET).json()["sources"]] == SEEDED


def test_partners_add_rename_reorder_and_remove_sources(thomas):
    savings = made(thomas.post(SOURCES, json={"name": "Savings"}))
    assert (savings["name"], savings["side"], savings["position"]) == ("Savings", None, 3)
    uncle = made(thomas.post(SOURCES, json={"name": "Uncle Joy"}))

    renamed = thomas.patch(f"{SOURCES}/{uncle['id']}", json={"name": "Joy Uncle"})
    assert renamed.status_code == 200 and renamed.json()["name"] == "Joy Uncle"
    assert thomas.patch(f"{SOURCES}/{uncle['id']}", json={"position": 0}).status_code == 200
    assert [s["name"] for s in sources(thomas)] == ["Joy Uncle", *SEEDED, "Savings"]

    assert thomas.delete(f"{SOURCES}/{savings['id']}").status_code == 204
    assert thomas.delete(f"{SOURCES}/{savings['id']}").status_code == 404
    assert [s["name"] for s in sources(thomas)] == ["Joy Uncle", *SEEDED]


def test_source_names_are_unique_ignoring_case_and_validated(thomas):
    clash = thomas.post(SOURCES, json={"name": "couple"})
    assert clash.status_code == 409 and clash.json()["type"] == "/problems/source-exists"
    savings = made(thomas.post(SOURCES, json={"name": "Savings"}))
    assert thomas.patch(f"{SOURCES}/{savings['id']}", json={"name": "COUPLE"}).status_code == 409
    assert thomas.post(SOURCES, json={}).status_code == 400
    assert thomas.post(SOURCES, json={"name": ""}).status_code == 400
    assert thomas.patch(f"{SOURCES}/{savings['id']}", json={"name": None}).status_code == 400


def test_removing_a_source_in_use_is_refused_with_how_many_use_it(thomas):
    savings = made(thomas.post(SOURCES, json={"name": "Savings"}))
    payment = payment_on_new_item(thomas, spent=5000, sourceId=savings["id"])
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": savings["id"], "amount": 10000}))

    refused = thomas.delete(f"{SOURCES}/{savings['id']}")
    assert refused.status_code == 409, refused.text
    problem = refused.json()
    assert (problem["type"], problem["payments"], problem["contributions"]) == ("/problems/source-in-use", 1, 1)
    assert "Savings" in problem["title"]

    thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": None})
    for c in thomas.get(CONTRIBUTIONS).json():
        thomas.delete(f"{CONTRIBUTIONS}/{c['id']}")
    assert thomas.delete(f"{SOURCES}/{savings['id']}").status_code == 204


# ── Contributions and payments ───────────────────────────────────────────────

def test_a_contribution_names_a_source_and_its_amount_is_optional(thomas):
    bride = source(thomas, "Bride's family")
    unknown = made(thomas.post(CONTRIBUTIONS, json={"sourceId": bride["id"]}))
    assert (unknown["sourceId"], unknown["amount"], unknown["note"]) == (bride["id"], None, None)
    known = thomas.patch(f"{CONTRIBUTIONS}/{unknown['id']}", json={"amount": 250000, "note": "Gold"})
    assert known.status_code == 200 and known.json()["amount"] == 250000
    cleared = thomas.patch(f"{CONTRIBUTIONS}/{unknown['id']}", json={"amount": None})
    assert cleared.status_code == 200 and cleared.json()["amount"] is None

    assert thomas.post(CONTRIBUTIONS, json={"amount": 1}).status_code == 400
    assert thomas.post(CONTRIBUTIONS, json={"sourceId": "no-such-source", "amount": 1}).status_code == 400
    assert thomas.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": -1}).status_code == 400


def test_a_payment_names_one_of_the_workspaces_sources(api, google, thomas):
    groom = source(thomas, "Groom's family")
    payment = payment_on_new_item(thomas, spent=2000, sourceId=groom["id"])
    assert payment["sourceId"] == groom["id"]
    cleared = thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": None})
    assert cleared.status_code == 200 and cleared.json()["sourceId"] is None
    assert thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": "nope"}).status_code == 400

    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    theirs = source(stranger, "Couple")
    assert thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": theirs["id"]}).status_code == 400
    assert stranger.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 404
    assert stranger.delete(f"{SOURCES}/{groom['id']}").status_code == 404


def test_the_server_totals_what_each_source_pledged_and_paid(thomas):
    couple, bride = source(thomas, "Couple"), source(thomas, "Bride's family")
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": couple["id"], "amount": 600000}))
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 200000}))
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 50000}))
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": bride["id"]}))
    payment_on_new_item(thomas, spent=10000, sourceId=bride["id"])
    payment_on_new_item(thomas, spent=2500, sourceId=bride["id"])
    payment_on_new_item(thomas, spent=999)

    sheet = thomas.get(BUDGET).json()
    assert {s["name"]: s["totals"] for s in sheet["sources"]} == {
        "Couple": {"pledged": 600000, "paid": 0},
        "Bride's family": {"pledged": 250000, "paid": 12500},
        "Groom's family": {"pledged": 0, "paid": 0},
    }
    assert sheet["totals"]["contributed"] == 850000


# ── Who manages what ─────────────────────────────────────────────────────────

def test_a_brides_side_coordinator_manages_only_the_brides_family_source(thomas, amma):
    bride, groom, couple = (source(thomas, n) for n in ("Bride's family", "Groom's family", "Couple"))
    made(thomas.post(CONTRIBUTIONS, json={"sourceId": groom["id"], "amount": 1}))

    assert [s["id"] for s in sources(amma)] == [bride["id"]]
    assert amma.get(BUDGET).status_code == 403
    assert amma.patch(f"{SOURCES}/{bride['id']}", json={"name": "Amma's family"}).status_code == 200
    assert amma.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 404
    assert amma.post(SOURCES, json={"name": "Gold"}).status_code == 403
    assert amma.delete(f"{SOURCES}/{bride['id']}").status_code == 403

    pledged = made(amma.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 5000}))
    assert amma.post(CONTRIBUTIONS, json={"sourceId": couple["id"], "amount": 1}).status_code == 403
    assert amma.patch(f"{CONTRIBUTIONS}/{pledged['id']}", json={"sourceId": groom["id"]}).status_code == 403
    assert [c["id"] for c in amma.get(CONTRIBUTIONS).json()] == [pledged["id"]]


def test_the_coordinators_link_survives_a_rename(thomas, amma):
    bride = source(thomas, "Bride's family")
    renamed = thomas.patch(f"{SOURCES}/{bride['id']}", json={"name": "Joseph family"})
    assert renamed.status_code == 200 and renamed.json()["side"] == "bride"
    # Taking the old name for a new source doesn't move the link.
    made(thomas.post(SOURCES, json={"name": "Bride's family"}))
    assert [(s["name"], s["side"]) for s in sources(amma)] == [("Joseph family", "bride")]


def test_a_grooms_side_coordinator_gets_the_grooms_family_and_helpers_nothing(api, google, thomas, jerin):
    groom = source(thomas, "Groom's family")
    chachan = join(api, google, thomas, "chachan@example.com", "Chachan", "coordinator", scope={"sides": ["groom"]})
    assert [s["id"] for s in sources(chachan)] == [groom["id"]]
    friend = join(api, google, thomas, "friend@example.com", "Anu", "coordinator", scope={"sides": ["friends"]})
    assert sources(friend) == []
    assert jerin.get(SOURCES).status_code == 403
    assert jerin.post(SOURCES, json={"name": "x"}).status_code == 403
    assert jerin.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 403


# ── The migration ────────────────────────────────────────────────────────────

def test_the_migration_seeds_sources_and_moves_free_text_onto_them(fresh_database_url, tmp_path):
    """Existing free-text payment sources match a Source by name (ignoring case
    and spaces) or become new Sources; contributions keep their Source."""
    import asyncio
    import shutil

    import asyncpg

    from forever_api.migrate import DEFAULT_DIR, migrate

    for path in sorted(DEFAULT_DIR.glob("*.sql")):
        if path.name < "0017":
            shutil.copy(path, tmp_path)

    async def run():
        await migrate(fresh_database_url, tmp_path)
        conn = await asyncpg.connect(fresh_database_url)
        try:
            await conn.execute("""
                INSERT INTO workspaces (id) VALUES ('w1'), ('w2');
                INSERT INTO budget_categories (id, workspace_id, name) VALUES ('c1', 'w1', 'Fixation'), ('c2', 'w2', 'Venue');
                INSERT INTO budget_items (id, category_id, name) VALUES ('i1', 'c1', 'Hotel'), ('i2', 'c2', 'Hall');
                INSERT INTO payments (id, item_id, spent, source) VALUES
                  ('p1', 'i1', 2000, 'Salary'), ('p2', 'i1', 1000, ' bride''s FAMILY '), ('p3', 'i1', 500, 'salary'),
                  ('p4', 'i1', 100, NULL), ('p5', 'i1', 50, '  '), ('p6', 'i2', 700, 'Salary');
                INSERT INTO contributions (id, workspace_id, source, amount) VALUES
                  ('k1', 'w1', 'Groom''s family', 145000), ('k2', 'w1', 'Couple', 600000);
            """)
            await migrate(fresh_database_url)
            names = {w: [r["name"] for r in await conn.fetch(
                "SELECT name FROM sources WHERE workspace_id = $1 ORDER BY position", w)] for w in ("w1", "w2")}
            paid_by = dict(await conn.fetch(
                "SELECT p.id, s.name FROM payments p LEFT JOIN sources s ON s.id = p.source_id ORDER BY p.id"))
            pledged = dict(await conn.fetch(
                "SELECT k.id, s.name FROM contributions k JOIN sources s ON s.id = k.source_id"))
            sides = dict(await conn.fetch("SELECT name, side FROM sources WHERE workspace_id = 'w1'"))
            return names, paid_by, pledged, sides
        finally:
            await conn.close()

    names, paid_by, pledged, sides = asyncio.run(run())
    assert names == {"w1": [*SEEDED, "Salary"], "w2": [*SEEDED, "Salary"]}
    assert paid_by == {"p1": "Salary", "p2": "Bride's family", "p3": "Salary", "p4": None, "p5": None, "p6": "Salary"}
    assert pledged == {"k1": "Groom's family", "k2": "Couple"}
    assert sides == {"Couple": None, "Bride's family": "bride", "Groom's family": "groom", "Salary": None}


def test_a_source_refuses_fields_it_doesnt_have(thomas):
    assert thomas.post(SOURCES, json={"name": "Savings", "amount": 50000}).status_code == 400
    couple = source(thomas, "Couple")
    assert thomas.patch(f"{SOURCES}/{couple['id']}", json={"label": "Us"}).status_code == 400
    assert [s["name"] for s in sources(thomas)] == ["Couple", "Bride's family", "Groom's family"]
