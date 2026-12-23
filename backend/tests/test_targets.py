"""Targets and personal budgets (#35): the combined Target, each Partner's
personal Target, budget lines a Partner owns, the server's planned-against-
Target totals, and who may see them (docs/access.md: Budget Targets).

Figures are worked by hand from docs/PLAN.md's Budget template: Engagement
₹1,60,000, Catering ₹5,40,000, Outfits and grooming ₹90,000."""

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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel Maruthodi")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara", "partner")


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Mary Karott", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


def member_id(browser):
    return me(browser)["member"]["id"]


# ── Owned lines and the totals ───────────────────────────────────────────────

def test_an_owned_line_counts_in_the_sheet_totals_and_the_combined_planned(joel, tara):
    joel_id = member_id(joel)
    add_line(joel, name="Engagement", budget=160000)
    add_line(joel, name="Catering", budget=540000)
    grooming = add_line(joel, name="Outfits and grooming", budget=90000, ownerId=joel_id)

    assert grooming["ownerId"] == joel_id
    budget = sheet(tara)
    assert budget["totals"]["budget"] == 790000
    assert budget["targets"]["combined"] == {"target": None, "planned": 790000}
    assert [c["ownerId"] for c in budget["categories"]] == [None, None, joel_id]


def test_a_partners_planned_is_only_the_lines_they_own(joel, tara):
    joel_id, tara_id = member_id(joel), member_id(tara)
    add_line(joel, name="Engagement", budget=160000)
    add_line(joel, name="Outfits and grooming", budget=90000, ownerId=joel_id)
    add_line(tara, name="Bridal attire", budget=125000, ownerId=tara_id)
    add_line(tara, name="Bridal makeup", budget=40000, ownerId=tara_id)

    assert sheet(joel)["targets"]["partners"] == [
        {"memberId": joel_id, "target": None, "planned": 90000},
        {"memberId": tara_id, "target": None, "planned": 165000},
    ]


def test_a_line_changes_owner_and_goes_back_to_shared(joel, tara):
    joel_id, tara_id = member_id(joel), member_id(tara)
    line = add_line(joel, name="Attire", budget=50000, ownerId=joel_id)

    moved = joel.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": tara_id})
    assert moved.status_code == 200, moved.text
    assert moved.json()["ownerId"] == tara_id
    assert [p["planned"] for p in sheet(joel)["targets"]["partners"]] == [0, 50000]

    shared = joel.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": None})
    assert shared.json()["ownerId"] is None
    assert [p["planned"] for p in sheet(joel)["targets"]["partners"]] == [0, 0]


def test_an_owner_must_be_a_partner_in_this_workspace(api, google, joel, susan):
    other = api()
    sign_in(other, google, "someone@example.com", "Someone Else")
    for owner in (member_id(susan), member_id(other), "no-such-member"):
        refused = joel.post(CATEGORIES, json={"name": "Attire", "budget": 1000, "ownerId": owner})
        assert refused.status_code == 400, (owner, refused.text)
    line = add_line(joel, name="Attire", budget=1000)
    refused = joel.patch(f"{CATEGORIES}/{line['id']}", json={"ownerId": member_id(susan)})
    assert refused.status_code == 400, refused.text
    assert sheet(joel)["categories"][0]["ownerId"] is None


# ── Setting the Targets ──────────────────────────────────────────────────────

def test_partners_set_the_combined_target_and_their_own_personal_target(joel, tara):
    joel_id, tara_id = member_id(joel), member_id(tara)
    add_line(joel, name="Catering", budget=540000)
    add_line(joel, name="Outfits and grooming", budget=90000, ownerId=joel_id)

    set_by_joel = joel.patch(TARGETS, json={"combined": 2500000, "personal": 150000})
    assert set_by_joel.status_code == 200, set_by_joel.text
    set_by_tara = tara.patch(TARGETS, json={"personal": 300000})
    assert set_by_tara.status_code == 200, set_by_tara.text

    expected = {
        "combined": {"target": 2500000, "planned": 630000},
        "partners": [
            {"memberId": joel_id, "target": 150000, "planned": 90000},
            {"memberId": tara_id, "target": 300000, "planned": 0},
        ],
    }
    assert set_by_tara.json() == expected
    assert sheet(joel)["targets"] == expected
    assert sheet(tara)["targets"] == expected


def test_a_target_left_out_keeps_its_value_and_null_clears_it(joel):
    joel.patch(TARGETS, json={"combined": 2500000, "personal": 150000})

    kept = joel.patch(TARGETS, json={"personal": None})
    assert kept.status_code == 200, kept.text
    assert kept.json()["combined"]["target"] == 2500000
    assert kept.json()["partners"][0]["target"] is None

    cleared = joel.patch(TARGETS, json={"combined": None})
    assert cleared.json()["combined"]["target"] is None


def test_targets_are_validated(joel):
    for body in ({"combined": -1}, {"personal": -5}, {"combined": "lots"}):
        refused = joel.patch(TARGETS, json=body)
        assert refused.status_code == 400, (body, refused.text)


# ── Who sees them ────────────────────────────────────────────────────────────

def test_coordinators_and_helpers_neither_see_nor_set_targets(joel, tara, susan, nevin):
    joel.patch(TARGETS, json={"combined": 2500000, "personal": 150000})
    add_line(joel, name="Outfits and grooming", budget=90000, ownerId=member_id(joel))

    for browser in (susan, nevin):
        assert browser.get(BUDGET).status_code == 403
        assert browser.patch(TARGETS, json={"combined": 1}).status_code == 403
        assert browser.patch(TARGETS, json={"personal": 1}).status_code == 403
        # Nothing of the budget rides on what they can read.
        for path in ("/api/v1/me", "/api/v1/workspace", "/api/v1/members"):
            response = browser.get(path)
            assert response.status_code == 200, (path, response.text)
            assert "2500000" not in response.text and "150000" not in response.text, (path, response.text)
            assert "target" not in response.text.lower(), (path, response.text)
    assert sheet(joel)["targets"]["combined"]["target"] == 2500000


def test_a_partner_who_becomes_a_coordinator_leaves_their_lines_shared_and_no_personal_target(joel, tara):
    tara_id = member_id(tara)
    line = add_line(tara, name="Bridal attire", budget=125000, ownerId=tara_id)
    tara.patch(TARGETS, json={"personal": 300000})

    demoted = joel.patch(f"/api/v1/members/{tara_id}", json={"role": "coordinator", "scope": {"sides": ["bride"]}})
    assert demoted.status_code == 200, demoted.text

    budget = sheet(joel)
    assert [c["ownerId"] for c in budget["categories"] if c["id"] == line["id"]] == [None]
    assert budget["totals"]["budget"] == 125000
    assert budget["targets"]["partners"] == [{"memberId": member_id(joel), "target": None, "planned": 0}]
    promoted = joel.patch(f"/api/v1/members/{tara_id}", json={"role": "partner"})
    assert promoted.status_code == 200, promoted.text
    assert sheet(joel)["targets"]["partners"][1] == {"memberId": tara_id, "target": None, "planned": 0}


def test_targets_refuse_fields_they_dont_have(joel):
    # A typo such as "personalTarget" must not pass as a change that did nothing.
    for body in [{"personalTarget": 100000}, {"combined": 1450000, "owner": "someone"}]:
        response = joel.patch(TARGETS, json=body)
        assert response.status_code == 400, body
    assert sheet(joel)["targets"]["combined"]["target"] is None
