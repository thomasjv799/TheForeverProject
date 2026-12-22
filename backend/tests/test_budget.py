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


@pytest.fixture
def fixation(thomas):
    """The template's first line, as in the Sheet."""
    line = add_line(thomas, name="Fixation", budget=75000, total=63000, totalNote="Rounded")
    hotel = add_item(thomas, line, name="Hotel advance", amount=2000)
    salary = made(thomas.post(f"{BUDGET}/sources", json={"name": "Salary"}))
    pay(thomas, hotel, spent=2000, note="Per plate ₹750 agreed", sourceId=salary["id"])
    for name, amount in [("Approx food total", 52000), ("Dress", 4498), ("Family visit food", 2000), ("Grooming", 2300)]:
        add_item(thomas, line, name=name, amount=amount)
    return line


# ── The sheet ────────────────────────────────────────────────────────────────

def test_a_new_workspace_has_the_five_template_columns_and_nothing_else(thomas):
    budget = sheet(thomas)
    assert [(c["key"], c["label"], c["visible"], c["custom"]) for c in budget["columns"]] == [
        (key, label, True, False) for key, label in TEMPLATE
    ]
    assert budget["categories"] == [] and budget["contributions"] == []
    assert budget["totals"] == {"budget": 0, "committed": 0, "spent": 0, "left": 0, "contributed": 0}


def test_the_server_totals_a_line_and_the_sheet(thomas, fixation):
    add_item(thomas, add_line(thomas, name="Marriage Food", budget=450000), name="Caterer advance", amount=100000)
    budget = sheet(thomas)

    line = budget["categories"][0]
    assert (line["name"], line["budget"], line["total"], line["totalNote"]) == ("Fixation", 75000, 63000, "Rounded")
    assert [i["name"] for i in line["items"]] == ["Hotel advance", "Approx food total", "Dress", "Family visit food", "Grooming"]
    assert line["items"][0]["spent"] == 2000 and line["items"][1]["spent"] == 0
    assert line["totals"] == {"budget": 75000, "committed": 62798, "spent": 2000, "left": 73000}
    assert budget["categories"][1]["totals"] == {"budget": 450000, "committed": 100000, "spent": 0, "left": 450000}
    assert budget["totals"] == {"budget": 525000, "committed": 162798, "spent": 2000, "left": 523000, "contributed": 0}


def test_left_goes_negative_when_a_line_is_overspent(thomas):
    line = add_line(thomas, budget=1000)
    pay(thomas, add_item(thomas, line, amount=1500), spent=1500)
    assert sheet(thomas)["categories"][0]["totals"]["left"] == -500
    assert sheet(thomas)["totals"]["left"] == -500


# ── Lines, items and payments ────────────────────────────────────────────────

def test_lines_items_and_payments_are_edited_and_deleted(thomas, fixation):
    edited = thomas.patch(f"{CATEGORIES}/{fixation['id']}", json={"name": "Fixation day", "budget": 80000, "total": None})
    assert edited.status_code == 200, edited.text
    assert (edited.json()["name"], edited.json()["budget"], edited.json()["total"]) == ("Fixation day", 80000, None)

    hotel = sheet(thomas)["categories"][0]["items"][0]
    payment = hotel["payments"][0]
    salary = next(s["id"] for s in sheet(thomas)["sources"] if s["name"] == "Salary")
    assert (payment["spent"], payment["note"], payment["sourceId"], payment["custom"]) == (2000, "Per plate ₹750 agreed", salary, {})
    changed = thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"spent": 2500, "date": "2026-12-01"})
    assert changed.status_code == 200 and (changed.json()["spent"], changed.json()["date"]) == (2500, "2026-12-01")
    assert sheet(thomas)["categories"][0]["totals"]["spent"] == 2500

    renamed = thomas.patch(f"{BUDGET}/items/{hotel['id']}", json={"name": "Hotel", "amount": 3000})
    assert renamed.status_code == 200 and renamed.json()["amount"] == 3000 and renamed.json()["spent"] == 2500

    assert thomas.delete(f"{BUDGET}/payments/{payment['id']}").status_code == 204
    assert thomas.delete(f"{BUDGET}/payments/{payment['id']}").status_code == 404
    assert thomas.delete(f"{BUDGET}/items/{hotel['id']}").status_code == 204
    assert sheet(thomas)["categories"][0]["totals"]["committed"] == 60798
    assert thomas.delete(f"{CATEGORIES}/{fixation['id']}").status_code == 204
    assert sheet(thomas)["categories"] == []
    assert thomas.patch(f"{BUDGET}/items/{hotel['id']}", json={"name": "x"}).status_code == 404


def test_an_item_moves_to_another_line(thomas, fixation):
    other = add_line(thomas, name="Marriage Food", budget=450000)
    dress = sheet(thomas)["categories"][0]["items"][2]
    moved = thomas.patch(f"{BUDGET}/items/{dress['id']}", json={"categoryId": other["id"]})
    assert moved.status_code == 200 and moved.json()["categoryId"] == other["id"]
    lines = sheet(thomas)["categories"]
    assert lines[0]["totals"]["committed"] == 58300 and lines[1]["totals"]["committed"] == 4498


def test_lines_and_items_keep_their_order(thomas):
    first, second = add_line(thomas, name="First"), add_line(thomas, name="Second")
    thomas.patch(f"{CATEGORIES}/{first['id']}", json={"position": 5})
    assert [c["name"] for c in sheet(thomas)["categories"]] == ["Second", "First"]
    assert second["position"] < 5


def test_the_sheet_is_validated(api, google, thomas, fixation):
    assert thomas.post(CATEGORIES, json={"budget": 10}).status_code == 400
    assert thomas.post(CATEGORIES, json={"name": "x", "budget": -1}).status_code == 400
    assert thomas.patch(f"{CATEGORIES}/{fixation['id']}", json={"name": None}).status_code == 400
    item = sheet(thomas)["categories"][0]["items"][0]
    assert thomas.post(f"{CATEGORIES}/{fixation['id']}/items", json={"amount": 5}).status_code == 400
    assert thomas.post(f"{BUDGET}/items/{item['id']}/payments", json={}).status_code == 400
    assert thomas.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": -5}).status_code == 400
    assert thomas.patch(f"{BUDGET}/items/{item['id']}", json={"categoryId": "no-such-line"}).status_code == 400
    assert thomas.post(f"{CATEGORIES}/no-such-line/items", json={"name": "x"}).status_code == 404

    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    theirs = add_line(stranger)
    assert thomas.patch(f"{BUDGET}/items/{item['id']}", json={"categoryId": theirs["id"]}).status_code == 400
    assert stranger.patch(f"{CATEGORIES}/{fixation['id']}", json={"name": "x"}).status_code == 404
    assert stranger.patch(f"{BUDGET}/items/{item['id']}", json={"name": "x"}).status_code == 404
    assert sheet(stranger)["categories"][0]["id"] == theirs["id"] and len(sheet(stranger)["categories"]) == 1


# ── Columns ──────────────────────────────────────────────────────────────────

def columns(browser):
    return {c["key"]: c for c in sheet(browser)["columns"]}


def test_a_custom_column_is_added_renamed_filled_and_removed_with_its_values(thomas, fixation):
    paid_by = made(thomas.post(COLUMNS, json={"label": "Paid by"}))
    assert paid_by["custom"] is True and paid_by["visible"] is True and paid_by["key"] not in dict(TEMPLATE)
    assert paid_by["position"] == 5
    key = paid_by["key"]

    payment = sheet(thomas)["categories"][0]["items"][0]["payments"][0]
    filled = thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: "Thomas"}})
    assert filled.status_code == 200 and filled.json()["custom"] == {key: "Thomas"}

    renamed = thomas.patch(f"{COLUMNS}/{paid_by['id']}", json={"label": "Who paid", "visible": False, "position": 1})
    assert renamed.status_code == 200
    assert (renamed.json()["key"], renamed.json()["label"], renamed.json()["visible"]) == (key, "Who paid", False)
    assert sheet(thomas)["categories"][0]["items"][0]["payments"][0]["custom"] == {key: "Thomas"}  # keyed by key, which a rename keeps

    assert thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: ""}}).json()["custom"] == {}
    thomas.patch(f"{BUDGET}/payments/{payment['id']}", json={"custom": {key: "Helena"}})
    assert thomas.delete(f"{COLUMNS}/{paid_by['id']}").status_code == 204
    assert key not in columns(thomas)
    assert sheet(thomas)["categories"][0]["items"][0]["payments"][0]["custom"] == {}
    again = made(thomas.post(COLUMNS, json={"label": "Who paid"}))
    assert again["key"] != key


def test_a_payment_takes_values_only_for_current_custom_columns(thomas, fixation):
    item = sheet(thomas)["categories"][0]["items"][0]
    assert thomas.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 5, "custom": {"nope": "x"}}).status_code == 400
    assert thomas.post(f"{BUDGET}/items/{item['id']}/payments", json={"spent": 5, "custom": {"note": "x"}}).status_code == 400
    via = made(thomas.post(COLUMNS, json={"label": "Via"}))
    paid = pay(thomas, item, spent=5, custom={via["key"]: "UPI"})
    assert paid["custom"] == {via["key"]: "UPI"}


def test_a_template_column_is_removed_and_put_back_with_its_values(thomas, fixation):
    spent = columns(thomas)["spent"]
    assert thomas.delete(f"{COLUMNS}/{spent['id']}").status_code == 204
    assert "spent" not in columns(thomas)
    assert sheet(thomas)["totals"]["spent"] == 2000  # values kept: totals depend on them

    back = made(thomas.post(COLUMNS, json={"key": "spent", "label": "Paid so far"}))
    assert (back["key"], back["label"], back["custom"]) == ("spent", "Paid so far", False)
    assert sheet(thomas)["categories"][0]["items"][0]["payments"][0]["spent"] == 2000
    assert thomas.post(COLUMNS, json={"key": "spent", "label": "Twice"}).status_code == 409


def test_template_columns_are_renamed_and_hidden_but_keep_their_key(thomas):
    note = columns(thomas)["note"]
    changed = thomas.patch(f"{COLUMNS}/{note['id']}", json={"label": "Remarks", "visible": False})
    assert (changed.json()["key"], changed.json()["label"], changed.json()["visible"]) == ("note", "Remarks", False)


def test_columns_are_validated(api, google, thomas):
    assert thomas.post(COLUMNS, json={}).status_code == 400
    assert thomas.post(COLUMNS, json={"label": ""}).status_code == 400
    assert thomas.post(COLUMNS, json={"label": "x", "key": "colour"}).status_code == 400
    note = columns(thomas)["note"]
    assert thomas.patch(f"{COLUMNS}/{note['id']}", json={"label": None}).status_code == 400
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    assert stranger.patch(f"{COLUMNS}/{note['id']}", json={"label": "x"}).status_code == 404
    assert stranger.delete(f"{COLUMNS}/{note['id']}").status_code == 404


# ── Contributions and who sees the budget ────────────────────────────────────

def source_id(browser, name):
    return next(s["id"] for s in browser.get(f"{BUDGET}/sources").json() if s["name"] == name)


def contribute(browser, source="Couple", **fields):
    return made(browser.post(CONTRIBUTIONS, json={"sourceId": source_id(browser, source), "amount": 0, **fields}))


def test_contributions_are_recorded_and_totalled(thomas):
    couple = contribute(thomas, amount=300000, note="Savings")
    contribute(thomas, source="Bride's family", amount=200000)
    assert sheet(thomas)["totals"]["contributed"] == 500000
    bride = source_id(thomas, "Bride's family")
    assert [c["sourceId"] for c in sheet(thomas)["contributions"]] == [source_id(thomas, "Couple"), bride]
    edited = thomas.patch(f"{CONTRIBUTIONS}/{couple['id']}", json={"amount": 250000})
    assert edited.status_code == 200 and edited.json()["amount"] == 250000
    assert thomas.delete(f"{CONTRIBUTIONS}/{couple['id']}").status_code == 204
    assert sheet(thomas)["totals"]["contributed"] == 200000
    assert thomas.post(CONTRIBUTIONS, json={"sourceId": "Friends", "amount": 1}).status_code == 400
    assert thomas.post(CONTRIBUTIONS, json={"amount": 1}).status_code == 400


def test_coordinators_and_helpers_get_403_for_the_whole_sheet(thomas, amma, jerin, fixation):
    line = fixation["id"]
    item = sheet(thomas)["categories"][0]["items"][0]
    column = columns(thomas)["note"]
    for browser in (amma, jerin):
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


def test_a_coordinator_sees_and_manages_only_their_sides_contribution(thomas, amma):
    contribute(thomas, source="Couple", amount=300000)
    theirs = contribute(thomas, source="Bride's family", amount=200000)
    groom = contribute(thomas, source="Groom's family", amount=150000)

    listed = amma.get(CONTRIBUTIONS)
    assert listed.status_code == 200 and [c["id"] for c in listed.json()] == [theirs["id"]]
    assert amma.patch(f"{CONTRIBUTIONS}/{theirs['id']}", json={"amount": 210000}).status_code == 200
    assert amma.patch(f"{CONTRIBUTIONS}/{groom['id']}", json={"amount": 1}).status_code == 404
    assert amma.delete(f"{CONTRIBUTIONS}/{groom['id']}").status_code == 404
    assert amma.patch(f"{CONTRIBUTIONS}/{theirs['id']}", json={"sourceId": source_id(thomas, "Couple")}).status_code == 403
    assert amma.post(CONTRIBUTIONS, json={"sourceId": source_id(thomas, "Groom's family"), "amount": 1}).status_code == 403
    added = amma.post(CONTRIBUTIONS, json={"sourceId": source_id(amma, "Bride's family"), "amount": 5000, "note": "Gold"})
    assert added.status_code == 201, added.text
    assert amma.delete(f"{CONTRIBUTIONS}/{added.json()['id']}").status_code == 204
    assert thomas.get(f"{CONTRIBUTIONS}").json()[1]["amount"] == 210000


def test_a_friends_side_coordinator_has_no_contribution_and_helpers_none_at_all(api, google, thomas, jerin):
    contribute(thomas, source="Bride's family", amount=1)
    friend = join(api, google, thomas, "friend@example.com", "Anu", "coordinator", scope={"sides": ["friends"]})
    assert friend.get(CONTRIBUTIONS).json() == []
    couple = source_id(thomas, "Couple")
    assert friend.post(CONTRIBUTIONS, json={"sourceId": couple, "amount": 1}).status_code == 403
    assert jerin.get(CONTRIBUTIONS).status_code == 403
    assert jerin.post(CONTRIBUTIONS, json={"sourceId": couple, "amount": 1}).status_code == 403


def test_contributions_stay_in_their_workspace(api, google, thomas):
    mine = contribute(thomas, amount=10)
    stranger = api()
    sign_in(stranger, google, "other@example.com", "Someone Else")
    assert stranger.get(CONTRIBUTIONS).json() == []
    assert stranger.patch(f"{CONTRIBUTIONS}/{mine['id']}", json={"amount": 1}).status_code == 404
