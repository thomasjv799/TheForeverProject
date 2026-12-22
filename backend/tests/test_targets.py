"""Targets and personal budgets (#35): the combined Target, each Partner's
personal Target, budget lines a Partner owns, the server's planned-against-
Target totals, and who may see them (docs/access.md: Budget Targets).

Figures are worked by hand from docs/PLAN.md's Budget template: Fixation
₹75,000, Marriage Food ₹4,50,000, Body & Grooming ₹1,00,000."""

import pytest

from conftest import sign_in

BUDGET = "/api/v1/budget"
CATEGORIES = f"{BUDGET}/categories"
TARGETS = f"{BUDGET}/targets"


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def sheet(browser):
    response = browser.get(BUDGET)
    assert response.status_code == 200, response.text
    return response.json()


def add_line(browser, **fields):
    response = browser.post(CATEGORIES, json=fields)
    assert response.status_code == 201, response.text
    return response.json()


def me(browser):
    return browser.get("/api/v1/me").json()


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas Varghese")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Mary Joseph", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def member_id(browser):
    return me(browser)["member"]["id"]


# ── Owned lines and the totals ───────────────────────────────────────────────

def test_an_owned_line_counts_in_the_sheet_totals_and_the_combined_planned(thomas, helena):
    thomas_id = member_id(thomas)
    add_line(thomas, name="Fixation", budget=75000)
    add_line(thomas, name="Marriage Food", budget=450000)
    grooming = add_line(thomas, name="Body & Grooming", budget=100000, ownerId=thomas_id)

    assert grooming["ownerId"] == thomas_id
    budget = sheet(helena)
    assert budget["totals"]["budget"] == 625000
    assert budget["targets"]["combined"] == {"target": None, "planned": 625000}
    assert [c["ownerId"] for c in budget["categories"]] == [None, None, thomas_id]


def test_a_partners_planned_is_only_the_lines_they_own(thomas, helena):
    thomas_id, helena_id = member_id(thomas), member_id(helena)
    add_line(thomas, name="Fixation", budget=75000)
    add_line(thomas, name="Body & Grooming", budget=100000, ownerId=thomas_id)
    add_line(helena, name="Bridal attire", budget=250000, ownerId=helena_id)
    add_line(helena, name="Bridal makeup", budget=40000, ownerId=helena_id)

    assert sheet(thomas)["targets"]["partners"] == [
        {"memberId": thomas_id, "target": None, "planned": 100000},
        {"memberId": helena_id, "target": None, "planned": 290000},
    ]


def test_a_line_changes_owner_and_goes_back_to_shared(thomas, helena):
    thomas_id, helena_id = member_id(thomas), member_id(helena)
    line = add_line(thomas, name="Attire", budget=50000, ownerId=thomas_id)

    moved = thomas.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": helena_id})
    assert moved.status_code == 200, moved.text
    assert moved.json()["ownerId"] == helena_id
    assert [p["planned"] for p in sheet(thomas)["targets"]["partners"]] == [0, 50000]

    shared = thomas.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": None})
    assert shared.json()["ownerId"] is None
    assert [p["planned"] for p in sheet(thomas)["targets"]["partners"]] == [0, 0]


def test_an_owner_must_be_a_partner_in_this_workspace(api, google, thomas, amma):
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    for owner in (member_id(amma), member_id(other), "no-such-member"):
        refused = thomas.post(CATEGORIES, json={"name": "Attire", "budget": 1000, "ownerId": owner})
        assert refused.status_code == 400, (owner, refused.text)
    line = add_line(thomas, name="Attire", budget=1000)
    refused = thomas.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": member_id(amma)})
    assert refused.status_code == 400, refused.text
    assert sheet(thomas)["categories"][0]["ownerId"] is None


# ── Setting the Targets ──────────────────────────────────────────────────────

def test_partners_set_the_combined_target_and_their_own_personal_target(thomas, helena):
    thomas_id, helena_id = member_id(thomas), member_id(helena)
    add_line(thomas, name="Marriage Food", budget=450000)
    add_line(thomas, name="Body & Grooming", budget=100000, ownerId=thomas_id)

    set_by_thomas = thomas.patch(TARGETS, json={"combined": 2500000, "personal": 150000})
    assert set_by_thomas.status_code == 200, set_by_thomas.text
    set_by_helena = helena.patch(TARGETS, json={"personal": 300000})
    assert set_by_helena.status_code == 200, set_by_helena.text

    expected = {
        "combined": {"target": 2500000, "planned": 550000},
        "partners": [
            {"memberId": thomas_id, "target": 150000, "planned": 100000},
            {"memberId": helena_id, "target": 300000, "planned": 0},
        ],
    }
    assert set_by_helena.json() == expected
    assert sheet(thomas)["targets"] == expected
    assert sheet(helena)["targets"] == expected


def test_a_target_left_out_keeps_its_value_and_null_clears_it(thomas):
    thomas.patch(TARGETS, json={"combined": 2500000, "personal": 150000})

    kept = thomas.patch(TARGETS, json={"personal": None})
    assert kept.status_code == 200, kept.text
    assert kept.json()["combined"]["target"] == 2500000
    assert kept.json()["partners"][0]["target"] is None

    cleared = thomas.patch(TARGETS, json={"combined": None})
    assert cleared.json()["combined"]["target"] is None


def test_targets_are_validated(thomas):
    for body in ({"combined": -1}, {"personal": -5}, {"combined": "lots"}):
        refused = thomas.patch(TARGETS, json=body)
        assert refused.status_code == 400, (body, refused.text)


# ── Who sees them ────────────────────────────────────────────────────────────

def test_coordinators_and_helpers_neither_see_nor_set_targets(thomas, helena, amma, jerin):
    thomas.patch(TARGETS, json={"combined": 2500000, "personal": 150000})
    add_line(thomas, name="Body & Grooming", budget=100000, ownerId=member_id(thomas))

    for browser in (amma, jerin):
        assert browser.get(BUDGET).status_code == 403
        assert browser.patch(TARGETS, json={"combined": 1}).status_code == 403
        assert browser.patch(TARGETS, json={"personal": 1}).status_code == 403
        # Nothing of the budget rides on what they can read.
        for path in ("/api/v1/me", "/api/v1/workspace", "/api/v1/members"):
            response = browser.get(path)
            assert response.status_code == 200, (path, response.text)
            assert "2500000" not in response.text and "150000" not in response.text, (path, response.text)
            assert "target" not in response.text.lower(), (path, response.text)
    assert sheet(thomas)["targets"]["combined"]["target"] == 2500000


def test_a_partner_who_becomes_a_coordinator_leaves_their_lines_shared_and_no_personal_target(thomas, helena):
    helena_id = member_id(helena)
    line = add_line(helena, name="Bridal attire", budget=250000, ownerId=helena_id)
    helena.patch(TARGETS, json={"personal": 300000})

    demoted = thomas.patch(f"/api/v1/members/{helena_id}", json={"role": "coordinator", "scope": {"sides": ["bride"]}})
    assert demoted.status_code == 200, demoted.text

    budget = sheet(thomas)
    assert [c["ownerId"] for c in budget["categories"] if c["id"] == line["id"]] == [None]
    assert budget["totals"]["budget"] == 250000
    assert budget["targets"]["partners"] == [{"memberId": member_id(thomas), "target": None, "planned": 0}]
    promoted = thomas.patch(f"/api/v1/members/{helena_id}", json={"role": "partner"})
    assert promoted.status_code == 200, promoted.text
    assert sheet(thomas)["targets"]["partners"][1] == {"memberId": helena_id, "target": None, "planned": 0}


def test_targets_refuse_fields_they_dont_have(thomas):
    # A typo such as "personalTarget" must not pass as a change that did nothing.
    for body in [{"personalTarget": 100000}, {"combined": 1200000, "owner": "someone"}]:
        response = thomas.patch(TARGETS, json=body)
        assert response.status_code == 400, body
    assert sheet(thomas)["targets"]["combined"]["target"] is None
