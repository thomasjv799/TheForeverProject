"""Which side of the wedding a Partner is (#64): set by either Partner for
either Partner, read on the members list, and never anyone else's to set
(docs/access.md). It names the parts of the budget, whose totals add up to the
sheet's."""

import pytest

from conftest import sign_in

MEMBERS = "/api/v1/members"


def join(api, google, partner, email, name, role, **extra):
    created = partner.post("/api/v1/invites", json={"email": email, "role": role, **extra})
    assert created.status_code == 201, created.text
    browser = api()
    sign_in(browser, google, email, name)
    return browser


def member_id(browser):
    return browser.get("/api/v1/me").json()["member"]["id"]


def sides(browser):
    return {m["name"]: m["weddingSide"] for m in browser.get(MEMBERS).json()}


def set_side(browser, member, side):
    return browser.patch(f"{MEMBERS}/{member}", json={"weddingSide": side})


@pytest.fixture
def thomas(api, google):
    browser = api()
    sign_in(browser, google, "thomas@example.com", "Thomas")
    return browser


@pytest.fixture
def helena(api, google, thomas):
    return join(api, google, thomas, "helena@example.com", "Helena", "partner")


@pytest.fixture
def amma(api, google, thomas):
    return join(api, google, thomas, "amma@example.com", "Amma", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def jerin(api, google, thomas):
    return join(api, google, thomas, "jerin@example.com", "Jerin", "helper")


def test_a_wedding_side_is_unset_until_someone_says(thomas, helena, amma):
    assert sides(thomas) == {"Thomas": None, "Helena": None, "Amma": None}


def test_either_partner_sets_it_for_themselves_and_for_the_other(thomas, helena):
    mine = set_side(thomas, member_id(thomas), "groom")
    assert (mine.status_code, mine.json()["weddingSide"]) == (200, "groom")
    assert set_side(thomas, member_id(helena), "bride").status_code == 200
    assert sides(helena) == {"Thomas": "groom", "Helena": "bride"}

    assert set_side(helena, member_id(thomas), None).status_code == 200
    assert sides(thomas) == {"Thomas": None, "Helena": "bride"}


def test_both_partners_may_have_the_same_side(thomas, helena):
    for partner in (thomas, helena):
        assert set_side(thomas, member_id(partner), "bride").status_code == 200
    assert sides(thomas) == {"Thomas": "bride", "Helena": "bride"}


def test_other_changes_leave_it_alone(thomas):
    set_side(thomas, member_id(thomas), "groom")
    assert thomas.patch(f"{MEMBERS}/{member_id(thomas)}", json={"short": "Tom"}).json()["weddingSide"] == "groom"


@pytest.mark.parametrize("side", ["friends", "", "Bride", 1])
def test_only_bride_or_groom_is_taken(thomas, side):
    assert set_side(thomas, member_id(thomas), side).status_code == 400
    assert sides(thomas) == {"Thomas": None}


def test_coordinators_and_helpers_read_it_but_cannot_set_it(thomas, helena, amma, jerin):
    set_side(thomas, member_id(helena), "bride")
    for browser in (amma, jerin):
        assert sides(browser)["Helena"] == "bride"
        for who in (thomas, helena, browser):
            assert set_side(browser, member_id(who), "groom").status_code == 403
    assert sides(thomas) == {"Thomas": None, "Helena": "bride", "Amma": None, "Jerin": None}


def test_only_a_partner_has_one(thomas, amma, jerin):
    for browser in (amma, jerin):
        assert set_side(thomas, member_id(browser), "bride").status_code == 400
    assert sides(thomas) == {"Thomas": None, "Amma": None, "Jerin": None}


def test_a_partner_cannot_change_the_others_name_along_with_it(thomas, helena):
    both = thomas.patch(f"{MEMBERS}/{member_id(helena)}", json={"weddingSide": "bride", "name": "Lena"})
    assert both.status_code == 403
    assert sides(thomas) == {"Thomas": None, "Helena": None}


def test_stepping_down_as_a_partner_clears_it(thomas, helena):
    set_side(thomas, member_id(helena), "bride")
    assert thomas.patch(f"{MEMBERS}/{member_id(helena)}", json={"role": "helper"}).json()["weddingSide"] is None
    assert thomas.patch(f"{MEMBERS}/{member_id(helena)}", json={"role": "partner"}).json()["weddingSide"] is None


def test_partners_of_another_workspace_are_not_found(api, google, thomas):
    other = api()
    sign_in(other, google, "other@example.com", "Other")
    assert set_side(other, member_id(thomas), "groom").status_code == 404
    assert sides(thomas) == {"Thomas": None}


def test_the_parts_add_up_to_the_sheet(thomas, helena):
    """What the dashboard's Combined, groom's, bride's and Shared figures rest on."""
    lines = [(75000, None, 52000, 2000), (100000, member_id(thomas), 130000, 45621), (60000, member_id(helena), 60000, 0)]
    for budget, owner, amount, spent in lines:
        line = thomas.post("/api/v1/budget/categories", json={"name": f"Line {budget}", "budget": budget, "ownerId": owner}).json()
        item = thomas.post(f"/api/v1/budget/categories/{line['id']}/items", json={"name": "Item", "amount": amount}).json()
        thomas.post(f"/api/v1/budget/items/{item['id']}/payments", json={"spent": spent})

    sheet = helena.get("/api/v1/budget").json()
    parts: dict[str | None, dict[str, int]] = {}
    for c in sheet["categories"]:
        part = parts.setdefault(c["ownerId"], dict.fromkeys(("budget", "committed", "spent", "left"), 0))
        for figure in part:
            part[figure] += c["totals"][figure]
    assert parts[member_id(thomas)] == {"budget": 100000, "committed": 130000, "spent": 45621, "left": 54379}
    for figure in ("budget", "committed", "spent", "left"):
        assert sum(p[figure] for p in parts.values()) == sheet["totals"][figure]
