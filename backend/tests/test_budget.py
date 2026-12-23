"""The budget sheet on the Sheets template (#10): lines, items, payments,
template and custom columns, contributions, and server-computed totals; and
who may see them (docs/access.md: Budget sheet, Budget contributions).

Expected totals are worked by hand from docs/PLAN.md's Budget template."""

import pytest

from conftest import sign_in

BUDGET = "/api/v1/budget"
CATEGORIES = f"{BUDGET}/categories"
COLUMNS = f"{BUDGET}/columns"
CONTRIBUTIONS = f"{BUDGET}/contributions"
TEMPLATE = [("amount", "Amount"), ("spent", "Amount spent"), ("total", "Total"), ("note", "Notes"), ("source", "Source")]


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def made(response):
    assert response.status_code == 201, response.text
    return response.json()


def sheet(browser):
    response = browser.get(BUDGET)
    assert response.status_code == 200, response.text
    return response.json()


def add_line(browser, **fields):
    return made(browser.post(CATEGORIES, json={"name": "A line", **fields}))


def add_item(browser, line, **fields):
    return made(browser.post(f"{CATEGORIES}/{line['id']}/items", json={"name": "An item", **fields}))


def pay(browser, item, **fields):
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


@pytest.fixture
def engagement(joel):
    """A line as the template lays one out: items, a payment with its Source, and a rounded total."""
    line = add_line(joel, name="Engagement", budget=160000, total=150000, totalNote="Rounded")
    hall = add_item(joel, line, name="Hall advance", amount=3000)
    joint = made(joel.post(f"{BUDGET}/sources", json={"name": "Joint account"}))
    pay(joel, hall, spent=3000, note="Half day, with chairs", sourceId=joint["id"])
    for name, amount in [("Lunch for 150", 108000), ("Stage flowers", 16400), ("Programme cards", 3500), ("Candles", 1200)]:
        add_item(joel, line, name=name, amount=amount)
    return line


# ── The sheet ────────────────────────────────────────────────────────────────

def test_a_new_workspace_has_the_five_template_columns_and_nothing_else(joel):
    budget = sheet(joel)
    assert [(c["key"], c["label"], c["visible"], c["custom"]) for c in budget["columns"]] == [
        (key, label, True, False) for key, label in TEMPLATE
    ]
    assert budget["categories"] == [] and budget["contributions"] == []
    assert budget["totals"] == {"budget": 0, "committed": 0, "spent": 0, "left": 0, "contributed": 0}


def test_the_server_totals_a_line_and_the_sheet(joel, engagement):
    add_item(joel, add_line(joel, name="Catering", budget=540000), name="Caterer advance", amount=100000)
    budget = sheet(joel)

    line = budget["categories"][0]
    assert (line["name"], line["budget"], line["total"], line["totalNote"]) == ("Engagement", 160000, 150000, "Rounded")
    assert [i["name"] for i in line["items"]] == ["Hall advance", "Lunch for 150", "Stage flowers", "Programme cards", "Candles"]
    assert line["items"][0]["spent"] == 3000 and line["items"][1]["spent"] == 0
    assert line["totals"] == {"budget": 160000, "committed": 132100, "spent": 3000, "left": 157000}
    assert budget["categories"][1]["totals"] == {"budget": 540000, "committed": 100000, "spent": 0, "left": 540000}
    assert budget["totals"] == {"budget": 700000, "committed": 232100, "spent": 3000, "left": 697000, "contributed": 0}


def test_left_goes_negative_when_a_line_is_overspent(joel):
    line = add_line(joel, budget=1000)
    pay(joel, add_item(joel, line, amount=1500), spent=1500)
    assert sheet(joel)["categories"][0]["totals"]["left"] == -500
    assert sheet(joel)["totals"]["left"] == -500


# ── Lines, items and payments ────────────────────────────────────────────────

def test_lines_items_and_payments_are_edited_and_deleted(joel, engagement):
    edited = joel.patch(f"{CATEGORIES}/{engagement['id']}", json={"name": "Engagement day", "budget": 80000, "total": None})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["name"], edited.json()["budget"], edited.json()["total"]) == ("Engagement day", 80000, None)

    hall = sheet(joel)["categories"][0]["items"][0]
    payment = hall["payments"][0]
    joint = next(s["id"] for s in sheet(joel)["sources"] if s["name"] == "Joint account")
    assert (payment["spent"], payment["note"], payment["sourceId"], payment["custom"]) == (3000, "Half day, with chairs", joint, {})
    changed = joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"spent": 2500, "date": "2026-12-01"})
    assert changed.status_code == 200 and (changed.json()["spent"], changed.json()["date"]) == (2500, "2026-12-01")
    assert sheet(joel)["categories"][0]["totals"]["spent"] == 2500

    renamed = joel.patch(f"{BUDGET}/items/{hall['id']}", json={"name": "Hall", "amount": 4000})
    assert renamed.status_code == 200 and renamed.json()["amount"] == 4000 and renamed.json()["spent"] == 2500

    assert joel.delete(f"{BUDGET}/payments/{payment['id']}").status_code == 204
    assert joel.delete(f"{BUDGET}/payments/{payment['id']}").status_code == 404
    assert joel.delete(f"{BUDGET}/items/{hall['id']}").status_code == 204
    assert sheet(joel)["categories"][0]["totals"]["committed"] == 129100
    assert joel.delete(f"{CATEGORIES}/{engagement['id']}").status_code == 204
    assert sheet(joel)["categories"] == []
    assert joel.patch(f"{BUDGET}/items/{hall['id']}", json={"name": "x"}).status_code == 404


def test_an_item_moves_to_another_line(joel, engagement):
    other = add_line(joel, name="Catering", budget=540000)
    flowers = sheet(joel)["categories"][0]["items"][2]
    moved = joel.patch(f"{BUDGET}/items/{flowers['id']}", json={"categoryId": other["id"]})
    assert moved.status_code == 200 and moved.json()["categoryId"] == other["id"]
    lines = sheet(joel)["categories"]
    assert lines[0]["totals"]["committed"] == 115700 and lines[1]["totals"]["committed"] == 16400


def test_lines_and_items_keep_their_order(joel):
    first, second = add_line(joel, name="First"), add_line(joel, name="Second")
    joel.patch(f"{CATEGORIES}/{first['id']}", json={"position": 5})
    assert [c["name"] for c in sheet(joel)["categories"]] == ["Second", "First"]
    assert second["position"] < 5


def test_the_sheet_is_validated(api, google, joel, engagement):
    assert joel.post(CATEGORIES, json={"budget": 10}).status_code == 400
    assert joel.post(CATEGORIES, json={"name": "x", "budget": -1}).status_code == 400
    assert joel.patch(f"{CATEGORIES}/{engagement['id']}", json={"name": None}).status_code == 400
    item = sheet(joel)["categories"][0]["items"][0]
    assert joel.post(f"{CATEGORIES}/{engagement['id']}/items", json={"amount": 5}).status_code == 400
    assert joel.post(f"{BUDGET}/items/{item['id']}/payments", json={}).status_code == 400
    assert joel.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": -5}).status_code == 400
    assert joel.patch(f"{BUDGET}/items/{item['id']}", json={"categoryId": "no-such-line"}).status_code == 400
    assert joel.post(f"{CATEGORIES}/no-such-line/items", json={"name": "x"}).status_code == 404

    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    theirs = add_line(stranger)
    assert joel.patch(f"{BUDGET}/items/{item['id']}", json={"categoryId": theirs["id"]}).status_code == 400
    assert stranger.patch(f"{CATEGORIES}/{engagement['id']}", json={"name": "x"}).status_code == 404
    assert stranger.patch(f"{BUDGET}/items/{item['id']}", json={"name": "x"}).status_code == 404
    assert sheet(stranger)["categories"][0]["id"] == theirs["id"] and len(sheet(stranger)["categories"]) == 1


# ── Columns ──────────────────────────────────────────────────────────────────

def columns(browser):
    return {c["key"]: c for c in sheet(browser)["columns"]}


def test_a_custom_column_is_added_renamed_filled_and_removed_with_its_values(joel, engagement):
    paid_by = made(joel.post(COLUMNS, json={"label": "Paid by"}))
    assert paid_by["custom"] is True and paid_by["visible"] is True and paid_by["key"] not in dict(TEMPLATE)
    assert paid_by["position"] == 5
    key = paid_by["key"]

    payment = sheet(joel)["categories"][0]["items"][0]["payments"][0]
    filled = joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: "Joel"}})
    assert filled.status_code == 200 and filled.json()["custom"] == {key: "Joel"}

    renamed = joel.patch(f"{COLUMNS}/{paid_by['id']}", json={"label": "Who paid", "visible": False, "position": 1})
    assert renamed.status_code == 200
    assert (renamed.json()["key"], renamed.json()["label"], renamed.json()["visible"]) == (key, "Who paid", False)
    assert sheet(joel)["categories"][0]["items"][0]["payments"][0]["custom"] == {key: "Joel"}  # keyed by key, which a rename keeps

    assert joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: ""}}).json()["custom"] == {}
    joel.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: "Tara"}})
    assert joel.delete(f"{COLUMNS}/{paid_by['id']}").status_code == 204
    assert key not in columns(joel)
    assert sheet(joel)["categories"][0]["items"][0]["payments"][0]["custom"] == {}
    again = made(joel.post(COLUMNS, json={"label": "Who paid"}))
    assert again["key"] != key


def test_a_payment_takes_values_only_for_current_custom_columns(joel, engagement):
    item = sheet(joel)["categories"][0]["items"][0]
    assert joel.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 5, "custom": {"nope": "x"}}).status_code == 400
    assert joel.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 5, "custom": {"note": "x"}}).status_code == 400
    via = made(joel.post(COLUMNS, json={"label": "Via"}))
    paid = pay(joel, item, spent=5, custom={via["key"]: "UPI"})
    assert paid["custom"] == {via["key"]: "UPI"}


def test_a_template_column_is_removed_and_put_back_with_its_values(joel, engagement):
    spent = columns(joel)["spent"]
    assert joel.delete(f"{COLUMNS}/{spent['id']}").status_code == 204
    assert "spent" not in columns(joel)
    assert sheet(joel)["totals"]["spent"] == 3000  # values kept: totals depend on them

    back = made(joel.post(COLUMNS, json={"key": "spent", "label": "Paid so far"}))
    assert (back["key"], back["label"], back["custom"]) == ("spent", "Paid so far", False)
    assert sheet(joel)["categories"][0]["items"][0]["payments"][0]["spent"] == 3000
    assert joel.post(COLUMNS, json={"key": "spent", "label": "Twice"}).status_code == 409


def test_template_columns_are_renamed_and_hidden_but_keep_their_key(joel):
    note = columns(joel)["note"]
    changed = joel.patch(f"{COLUMNS}/{note['id']}", json={"label": "Remarks", "visible": False})
    assert (changed.json()["key"], changed.json()["label"], changed.json()["visible"]) == ("note", "Remarks", False)


def test_columns_are_validated(api, google, joel):
    assert joel.post(COLUMNS, json={}).status_code == 400
    assert joel.post(COLUMNS, json={"label": ""}).status_code == 400
    assert joel.post(COLUMNS, json={"label": "x", "key": "colour"}).status_code == 400
    note = columns(joel)["note"]
    assert joel.patch(f"{COLUMNS}/{note['id']}", json={"label": None}).status_code == 400
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    assert stranger.patch(f"{COLUMNS}/{note['id']}", json={"label": "x"}).status_code == 404
    assert stranger.delete(f"{COLUMNS}/{note['id']}").status_code == 404


# ── Contributions and who sees the budget ────────────────────────────────────

def source_id(browser, name):
    return next(s["id"] for s in browser.get(f"{BUDGET}/sources").json() if s["name"] == name)


def contribute(browser, source="Couple", **fields):
    return made(browser.post(CONTRIBUTIONS, json={"sourceId": source_id(browser, source), "amount": 0, **fields}))


def test_contributions_are_recorded_and_totalled(joel):
    couple = contribute(joel, amount=300000, note="Savings")
    contribute(joel, source="Bride's family", amount=200000)
    assert sheet(joel)["totals"]["contributed"] == 500000
    bride = source_id(joel, "Bride's family")
    assert [c["sourceId"] for c in sheet(joel)["contributions"]] == [source_id(joel, "Couple"), bride]
    edited = joel.patch(f"{CONTRIBUTIONS}/{couple['id']}", json={"amount": 250000})
    assert edited.status_code == 200 and edited.json()["amount"] == 250000
    assert joel.delete(f"{CONTRIBUTIONS}/{couple['id']}").status_code == 204
    assert sheet(joel)["totals"]["contributed"] == 200000
    assert joel.post(CONTRIBUTIONS, json={"sourceId": "Friends", "amount": 1}).status_code == 400
    assert joel.post(CONTRIBUTIONS, json={"amount": 1}).status_code == 400


def test_coordinators_and_helpers_get_403_for_the_whole_sheet(joel, susan, nevin, engagement):
    line = engagement["id"]
    item = sheet(joel)["categories"][0]["items"][0]
    column = columns(joel)["note"]
    for browser in (susan, nevin):
        assert browser.get(BUDGET).status_code == 403
        assert browser.post(CATEGORIES, json={"name": "x"}).status_code == 403
        assert browser.patch(f"{CATEGORIES}/{line}", json={"name": "x"}).status_code == 403
        assert browser.delete(f"{CATEGORIES}/{line}").status_code == 403
        assert browser.post(f"{CATEGORIES}/{line}/items", json={"name": "x"}).status_code == 403
        assert browser.patch(f"{BUDGET}/items/{item['id']}", json={"name": "x"}).status_code == 403
        assert browser.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 1}).status_code == 403
        assert browser.patch(f"{BUDGET}/payments/{item['payments'][0]['id']}", json={"spent": 1}).status_code == 403
        assert browser.post(COLUMNS, json={"label": "x"}).status_code == 403
        assert browser.patch(f"{COLUMNS}/{column['id']}", json={"label": "x"}).status_code == 403
        assert browser.delete(f"{COLUMNS}/{column['id']}").status_code == 403


def test_a_coordinator_sees_and_manages_only_their_sides_contribution(joel, susan):
    contribute(joel, source="Couple", amount=300000)
    theirs = contribute(joel, source="Bride's family", amount=200000)
    groom = contribute(joel, source="Groom's family", amount=150000)

    listed = susan.get(CONTRIBUTIONS)
    assert listed.status_code == 200 and [c["id"] for c in listed.json()] == [theirs["id"]]
    assert susan.patch(f"{CONTRIBUTIONS}/{theirs['id']}", json={"amount": 210000}).status_code == 200
    assert susan.patch(f"{CONTRIBUTIONS}/{groom['id']}", json={"amount": 1}).status_code == 404
    assert susan.delete(f"{CONTRIBUTIONS}/{groom['id']}").status_code == 404
    assert susan.patch(f"{CONTRIBUTIONS}/{theirs['id']}", json={"sourceId": source_id(joel, "Couple")}).status_code == 403
    assert susan.post(CONTRIBUTIONS, json={"sourceId": source_id(joel, "Groom's family"), "amount": 1}).status_code == 403
    added = susan.post(CONTRIBUTIONS, json={"sourceId": source_id(susan, "Bride's family"), "amount": 5000, "note": "Gold"})
    assert added.status_code == 201, added.text
    assert susan.delete(f"{CONTRIBUTIONS}/{added.json()['id']}").status_code == 204
    assert joel.get(f"{CONTRIBUTIONS}").json()[1]["amount"] == 210000


def test_a_friends_side_coordinator_has_no_contribution_and_helpers_none_at_all(api, google, joel, nevin):
    contribute(joel, source="Bride's family", amount=1)
    friend = join(api, google, joel, "friend@example.com", "Anu", "coordinator", scope={"sides": ["friends"]})
    assert friend.get(CONTRIBUTIONS).json() == []
    couple = source_id(joel, "Couple")
    assert friend.post(CONTRIBUTIONS, json={"sourceId": couple, "amount": 1}).status_code == 403
    assert nevin.get(CONTRIBUTIONS).status_code == 403
    assert nevin.post(CONTRIBUTIONS, json={"sourceId": couple, "amount": 1}).status_code == 403


def test_contributions_stay_in_their_workspace(api, google, joel):
    mine = contribute(joel, amount=10)
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    assert stranger.get(CONTRIBUTIONS).json() == []
    assert stranger.patch(f"{CONTRIBUTIONS}/{mine['id']}", json={"amount": 1}).status_code == 404
