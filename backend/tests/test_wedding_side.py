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
def joel(api, google):
    browser = api()
    sign_in(browser, google, "joel@example.com", "Joel")
    return browser


@pytest.fixture
def tara(api, google, joel):
    return join(api, google, joel, "tara@example.com", "Tara", "partner")


@pytest.fixture
def susan(api, google, joel):
    return join(api, google, joel, "susan@example.com", "Susan", "coordinator", scope={"sides": ["bride"]})


@pytest.fixture
def nevin(api, google, joel):
    return join(api, google, joel, "nevin@example.com", "Nevin", "helper")


def test_a_wedding_side_is_unset_until_someone_says(joel, tara, susan):
    assert sides(joel) == {"Joel": None, "Tara": None, "Susan": None}


def test_either_partner_sets_it_for_themselves_and_for_the_other(joel, tara):
    mine = set_side(joel, member_id(joel), "groom")
    assert (mine.status_code, mine.json()["weddingSide"]) == (200, "groom")
    assert set_side(joel, member_id(tara), "bride").status_code == 200
    assert sides(tara) == {"Joel": "groom", "Tara": "bride"}

    assert set_side(tara, member_id(joel), None).status_code == 200
    assert sides(joel) == {"Joel": None, "Tara": "bride"}


def test_both_partners_may_have_the_same_side(joel, tara):
    for partner in (joel, tara):
        assert set_side(joel, member_id(partner), "bride").status_code == 200
    assert sides(joel) == {"Joel": "bride", "Tara": "bride"}


def test_other_changes_leave_it_alone(joel):
    set_side(joel, member_id(joel), "groom")
    assert joel.patch(f"{MEMBERS}/{member_id(joel)}", json={"short": "Tom"}).json()["weddingSide"] == "groom"


@pytest.mark.parametrize("side", ["friends", "", "Bride", 1])
def test_only_bride_or_groom_is_taken(joel, side):
    assert set_side(joel, member_id(joel), side).status_code == 400
    assert sides(joel) == {"Joel": None}


def test_coordinators_and_helpers_read_it_but_cannot_set_it(joel, tara, susan, nevin):
    set_side(joel, member_id(tara), "bride")
    for browser in (susan, nevin):
        assert sides(browser)["Tara"] == "bride"
        for who in (joel, tara, browser):
            assert set_side(browser, member_id(who), "groom").status_code == 403
    assert sides(joel) == {"Joel": None, "Tara": "bride", "Susan": None, "Nevin": None}


def test_only_a_partner_has_one(joel, susan, nevin):
    for browser in (susan, nevin):
        assert set_side(joel, member_id(browser), "bride").status_code == 400
    assert sides(joel) == {"Joel": None, "Susan": None, "Nevin": None}


def test_a_partner_cannot_change_the_others_name_along_with_it(joel, tara):
    both = joel.patch(f"{MEMBERS}/{member_id(tara)}", json={"weddingSide": "bride", "name": "Lena"})
    assert both.status_code == 403
    assert sides(joel) == {"Joel": None, "Tara": None}


def test_stepping_down_as_a_partner_clears_it(joel, tara):
    set_side(joel, member_id(tara), "bride")
    assert joel.patch(f"{MEMBERS}/{member_id(tara)}", json={"role": "helper"}).json()["weddingSide"] is None
    assert joel.patch(f"{MEMBERS}/{member_id(tara)}", json={"role": "partner"}).json()["weddingSide"] is None


def test_partners_of_another_workspace_are_not_found(api, google, joel):
    other = api()
    sign_in(other, google, "other@example.com", "Other")
    assert set_side(other, member_id(joel), "groom").status_code == 404
    assert sides(joel) == {"Joel": None}


def test_the_parts_add_up_to_the_sheet(joel, tara):
    """What the dashboard's Combined, groom's, bride's and Shared figures rest on."""
    lines = [(70000, None, 48000, 3000), (100000, member_id(joel), 130000, 41150), (60000, member_id(tara), 60000, 0)]
    for budget, owner, amount, spent in lines:
        line = joel.post("/api/v1/budget/categories", json={"name": f"Line {budget}", "budget": budget, "ownerId": owner}).json()
        item = joel.post(f"/api/v1/budget/categories/{line['id']}/items", json={"name": "Item", "amount": amount}).json()
        joel.post(f"/api/v1/budget/items/{item['id']}/payments", json={"spent": spent})

    sheet = tara.get("/api/v1/budget").json()
    parts: dict[str | None, dict[str, int]] = {}
    for c in sheet["categories"]:
        part = parts.setdefault(c["ownerId"], dict.fromkeys(("budget", "committed", "spent", "left"), 0))
        for figure in part:
            part[figure] += c["totals"][figure]
    assert parts[member_id(joel)] == {"budget": 100000, "committed": 130000, "spent": 41150, "left": 58850}
    for figure in ("budget", "committed", "spent", "left"):
        assert sum(p[figure] for p in parts.values()) == sheet["totals"][figure]
