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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


# ── The list ─────────────────────────────────────────────────────────────────

def test_a_new_workspace_starts_with_the_couple_and_both_families(joel):
    listed = sources(joel)
    assert [(s["name"], s["side"], s["totals"]) for s in listed] == [
        ("Couple", None, {"pledged": 0, "paid": 0}),
        ("Bride's family", "bride", {"pledged": 0, "paid": 0}),
        ("Groom's family", "groom", {"pledged": 0, "paid": 0}),
    ]
    assert [s["name"] for s in joel.get(BUDGET).json()["sources"]] == SEEDED


def test_partners_add_rename_reorder_and_remove_sources(joel):
    savings = made(joel.post(SOURCES, json={"name": "Savings"}))
    assert (savings["name"], savings["side"], savings["position"]) == ("Savings", None, 3)
    uncle = made(joel.post(SOURCES, json={"name": "Uncle Joy"}))

    renamed = joel.patch(f"{SOURCES}/{uncle['id']}", json={"name": "Joy Uncle"})
    assert renamed.status_code == 200 and renamed.json()["name"] == "Joy Uncle"
    assert joel.patch(f"{SOURCES}/{uncle['id']}", json={"position": 0}).status_code == 200
    assert [s["name"] for s in sources(joel)] == ["Joy Uncle", *SEEDED, "Savings"]

    assert joel.delete(f"{SOURCES}/{savings['id']}").status_code == 204
    assert joel.delete(f"{SOURCES}/{savings['id']}").status_code == 404
    assert [s["name"] for s in sources(joel)] == ["Joy Uncle", *SEEDED]


def test_source_names_are_unique_ignoring_case_and_validated(joel):
    clash = joel.post(SOURCES, json={"name": "couple"})
    assert clash.status_code == 409 and clash.json()["type"] == "/problems/source-exists"
    savings = made(joel.post(SOURCES, json={"name": "Savings"}))
    assert joel.patch(f"{SOURCES}/{savings['id']}", json={"name": "COUPLE"}).status_code == 409
    assert joel.post(SOURCES, json={}).status_code == 400
    assert joel.post(SOURCES, json={"name": ""}).status_code == 400
    assert joel.patch(f"{SOURCES}/{savings['id']}", json={"name": None}).status_code == 400


def test_removing_a_source_in_use_is_refused_with_how_many_use_it(joel):
    savings = made(joel.post(SOURCES, json={"name": "Savings"}))
    payment = payment_on_new_item(joel, spent=5000, sourceId=savings["id"])
    made(joel.post(CONTRIBUTIONS, json={"sourceId": savings["id"], "amount": 10000}))

    refused = joel.delete(f"{SOURCES}/{savings['id']}")
    assert refused.status_code == 409, refused.text
    problem = refused.json()
    assert (problem["type"], problem["payments"], problem["contributions"]) == ("/problems/source-in-use", 1, 1)
    assert "Savings" in problem["title"]

    joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": None})
    for c in joel.get(CONTRIBUTIONS).json():
        joel.delete(f"{CONTRIBUTIONS}/{c['id']}")
    assert joel.delete(f"{SOURCES}/{savings['id']}").status_code == 204


# ── Contributions and payments ───────────────────────────────────────────────

def test_a_contribution_names_a_source_and_its_amount_is_optional(joel):
    bride = source(joel, "Bride's family")
    unknown = made(joel.post(CONTRIBUTIONS, json={"sourceId": bride["id"]}))
    assert (unknown["sourceId"], unknown["amount"], unknown["note"]) == (bride["id"], None, None)
    known = joel.patch(f"{CONTRIBUTIONS}/{unknown['id']}", json={"amount": 180000, "note": "Gold"})
    assert known.status_code == 200 and known.json()["amount"] == 180000
    cleared = joel.patch(f"{CONTRIBUTIONS}/{unknown['id']}", json={"amount": None})
    assert cleared.status_code == 200 and cleared.json()["amount"] is None

    assert joel.post(CONTRIBUTIONS, json={"amount": 1}).status_code == 400
    assert joel.post(CONTRIBUTIONS, json={"sourceId": "no-such-source", "amount": 1}).status_code == 400
    assert joel.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": -1}).status_code == 400


def test_a_payment_names_one_of_the_workspaces_sources(api, google, joel):
    groom = source(joel, "Groom's family")
    payment = payment_on_new_item(joel, spent=2000, sourceId=groom["id"])
    assert payment["sourceId"] == groom["id"]
    cleared = joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": None})
    assert cleared.status_code == 200 and cleared.json()["sourceId"] is None
    assert joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": "nope"}).status_code == 400

    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    theirs = source(stranger, "Couple")
    assert joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"sourceId": theirs["id"]}).status_code == 400
    assert stranger.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 404
    assert stranger.delete(f"{SOURCES}/{groom['id']}").status_code == 404


def test_the_server_totals_what_each_source_pledged_and_paid(joel):
    couple, bride = source(joel, "Couple"), source(joel, "Bride's family")
    made(joel.post(CONTRIBUTIONS, json={"sourceId": couple["id"], "amount": 480000}))
    made(joel.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 130000}))
    made(joel.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 35000}))
    made(joel.post(CONTRIBUTIONS, json={"sourceId": bride["id"]}))
    payment_on_new_item(joel, spent=10000, sourceId=bride["id"])
    payment_on_new_item(joel, spent=2500, sourceId=bride["id"])
    payment_on_new_item(joel, spent=999)

    sheet = joel.get(BUDGET).json()
    assert {s["name"]: s["totals"] for s in sheet["sources"]} == {
        "Couple": {"pledged": 480000, "paid": 0},
        "Bride's family": {"pledged": 165000, "paid": 12500},
        "Groom's family": {"pledged": 0, "paid": 0},
    }
    assert sheet["totals"]["contributed"] == 645000


# ── Who manages what ─────────────────────────────────────────────────────────

def test_a_brides_side_coordinator_manages_only_the_brides_family_source(joel, susan):
    bride, groom, couple = (source(joel, n) for n in ("Bride's family", "Groom's family", "Couple"))
    made(joel.post(CONTRIBUTIONS, json={"sourceId": groom["id"], "amount": 1}))

    assert [s["id"] for s in sources(susan)] == [bride["id"]]
    assert susan.get(BUDGET).status_code == 403
    assert susan.patch(f"{SOURCES}/{bride['id']}", json={"name": "Susan's family"}).status_code == 200
    assert susan.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 404
    assert susan.post(SOURCES, json={"name": "Gold"}).status_code == 403
    assert susan.delete(f"{SOURCES}/{bride['id']}").status_code == 403

    pledged = made(susan.post(CONTRIBUTIONS, json={"sourceId": bride["id"], "amount": 5000}))
    assert susan.post(CONTRIBUTIONS, json={"sourceId": couple["id"], "amount": 1}).status_code == 403
    assert susan.patch(f"{CONTRIBUTIONS}/{pledged['id']}", json={"sourceId": groom["id"]}).status_code == 403
    assert [c["id"] for c in susan.get(CONTRIBUTIONS).json()] == [pledged["id"]]


def test_the_coordinators_link_survives_a_rename(joel, susan):
    bride = source(joel, "Bride's family")
    renamed = joel.patch(f"{SOURCES}/{bride['id']}", json={"name": "Karott family"})
    assert renamed.status_code == 200 and renamed.json()["side"] == "bride"
    # Taking the old name for a new source doesn't move the link.
    made(joel.post(SOURCES, json={"name": "Bride's family"}))
    assert [(s["name"], s["side"]) for s in sources(susan)] == [("Karott family", "bride")]


def test_a_grooms_side_coordinator_gets_the_grooms_family_and_helpers_nothing(api, google, joel, nevin):
    groom = source(joel, "Groom's family")
    uncle = join(api, google, joel, "uncle@example.com", "Uncle", "coordinator", scope={"sides": ["groom"]})
    assert [s["id"] for s in sources(uncle)] == [groom["id"]]
    friend = join(api, google, joel, "friend@example.com", "Anu", "coordinator", scope={"sides": ["friends"]})
    assert sources(friend) == []
    assert nevin.get(SOURCES).status_code == 403
    assert nevin.post(SOURCES, json={"name": "x"}).status_code == 403
    assert nevin.patch(f"{SOURCES}/{groom['id']}", json={"name": "x"}).status_code == 403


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
                INSERT INTO budget_categories (id, workspace_id, name) VALUES ('c1', 'w1', 'Engagement'), ('c2', 'w2', 'Venue');
                INSERT INTO budget_items (id, category_id, name) VALUES ('i1', 'c1', 'Stage'), ('i2', 'c2', 'Hall');
                INSERT INTO payments (id, item_id, spent, source) VALUES
                  ('p1', 'i1', 3200, 'Joint account'), ('p2', 'i1', 1000, ' bride''s FAMILY '), ('p3', 'i1', 500, 'joint account'),
                  ('p4', 'i1', 100, NULL), ('p5', 'i1', 50, '  '), ('p6', 'i2', 700, 'Joint account');
                INSERT INTO contributions (id, workspace_id, source, amount) VALUES
                  ('k1', 'w1', 'Groom''s family', 90000), ('k2', 'w1', 'Couple', 480000);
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
    assert names == {"w1": [*SEEDED, "Joint account"], "w2": [*SEEDED, "Joint account"]}
    assert paid_by == {"p1": "Joint account", "p2": "Bride's family", "p3": "Joint account", "p4": None, "p5": None, "p6": "Joint account"}
    assert pledged == {"k1": "Groom's family", "k2": "Couple"}
    assert sides == {"Couple": None, "Bride's family": "bride", "Groom's family": "groom", "Joint account": None}


def test_a_source_refuses_fields_it_doesnt_have(joel):
    assert joel.post(SOURCES, json={"name": "Savings", "amount": 50000}).status_code == 400
    couple = source(joel, "Couple")
    assert joel.patch(f"{SOURCES}/{couple['id']}", json={"label": "Us"}).status_code == 400
    assert [s["name"] for s in sources(joel)] == ["Couple", "Bride's family", "Groom's family"]
